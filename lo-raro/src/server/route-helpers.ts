import 'server-only';
import { connection, type NextRequest, type NextResponse } from 'next/server';
import { RATE_LIMITS } from '@/config';
import { requireAdmin } from './admin';
import { clientIp, errorResponse, json } from './http';
import { PlayCookieSync } from './play-cookie';
import { attachPlayer, resolvePlayer, type Player } from './player';
import { attachPass, resolveAccess, signPass, type Access, type Pass } from './pro';
import { enforceRateLimit } from './ratelimit';
import { hashIp } from './secret';
import { getStore, storeMode, type Store } from './store';
import { MemoryStore } from './store/memory';

type Bucket = keyof typeof RATE_LIMITS;

export interface PlayerCtx {
  store: Store;
  player: Player;
  ipHash: string;
}

/** Ruta pública del juego: resuelve el jugador, aplica rate limit y devuelve JSON. */
export async function playerRoute<T extends object>(
  req: NextRequest,
  bucket: Bucket,
  fn: (ctx: PlayerCtx) => Promise<T>,
): Promise<NextResponse> {
  // Fuera del try: durante el build, Next interrumpe acá y no hay que atrapar esa señal.
  await connection();
  try {
    const store = getStore();
    const player = resolvePlayer(req);
    const ipHash = hashIp(clientIp(req));
    const rule = RATE_LIMITS[bucket];
    await enforceRateLimit(store, `${bucket}:p:${player.id}`, rule);
    // Por IP somos más generosos (casas, oficinas y liceos comparten IP).
    await enforceRateLimit(store, `${bucket}:ip:${ipHash}`, { limit: rule.limit * 5, windowSec: rule.windowSec });
    // Sin base: la partida del jugador viene y vuelve en una cookie cifrada.
    const sync =
      storeMode() === 'cookie' && store instanceof MemoryStore ? new PlayCookieSync(store, player.id) : null;
    sync?.restore(req);
    const data = await fn({ store, player, ipHash });
    const res = attachPlayer(json({ ...data, player: player.token }), player);
    sync?.save(res);
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}

export interface ProCtx extends PlayerCtx {
  access: Access;
}

/**
 * Ruta del modo ilimitado: jugador + pase de acceso. Si `fn` devuelve un pase nuevo
 * (empezó la prueba, pagó, recuperó la compra), se firma y se guarda en la cookie;
 * el pase también va en el JSON para que el cliente lo guarde en localStorage.
 */
export async function proRoute<T extends object>(
  req: NextRequest,
  bucket: Bucket,
  fn: (ctx: ProCtx) => Promise<{ body: T; pass?: Pass }>,
): Promise<NextResponse> {
  await connection();
  try {
    const store = getStore();
    const player = resolvePlayer(req);
    const ipHash = hashIp(clientIp(req));
    const rule = RATE_LIMITS[bucket];
    await enforceRateLimit(store, `${bucket}:p:${player.id}`, rule);
    await enforceRateLimit(store, `${bucket}:ip:${ipHash}`, { limit: rule.limit * 5, windowSec: rule.windowSec });
    const access = resolveAccess(req);
    const out = await fn({ store, player, ipHash, access });
    const token = out.pass ? signPass(out.pass) : access.token;
    const res = attachPlayer(json({ ...out.body, player: player.token, proPass: token }), player);
    if (out.pass || access.setCookie) attachPass(res, token);
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}

/** Ruta sin jugador (modo práctica): rate limit por IP. */
export async function ipRoute<T extends object>(
  req: NextRequest,
  bucket: Bucket,
  fn: (ctx: { store: Store; ipHash: string }) => Promise<T>,
): Promise<NextResponse> {
  // Fuera del try: durante el build, Next interrumpe acá y no hay que atrapar esa señal.
  await connection();
  try {
    const store = getStore();
    const ipHash = hashIp(clientIp(req));
    await enforceRateLimit(store, `${bucket}:ip:${ipHash}`, RATE_LIMITS[bucket]);
    return json(await fn({ store, ipHash }));
  } catch (err) {
    return errorResponse(err);
  }
}

/** Ruta del panel admin: exige sesión. */
export async function adminRoute<T extends object>(
  req: NextRequest,
  fn: (ctx: { store: Store }) => Promise<T>,
): Promise<NextResponse> {
  // Fuera del try: durante el build, Next interrumpe acá y no hay que atrapar esa señal.
  await connection();
  try {
    const store = getStore();
    await enforceRateLimit(store, `admin:ip:${hashIp(clientIp(req))}`, RATE_LIMITS.admin);
    requireAdmin(req);
    return json(await fn({ store }));
  } catch (err) {
    return errorResponse(err);
  }
}
