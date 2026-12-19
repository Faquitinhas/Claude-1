import 'server-only';
import { connection, type NextRequest, type NextResponse } from 'next/server';
import { RATE_LIMITS } from '@/config';
import { applySessionCookie, requireAccounts, resolveSession, signSession, type SessionState } from './accounts';
import { requireAdmin } from './admin';
import { clientIp, errorResponse, json } from './http';
import { PlayCookieSync, RoundCookieSync } from './play-cookie';
import { attachPlayer, resolvePlayer, type Player } from './player';
import {
  attachPass,
  clearPass,
  isEmptyPass,
  mergePasses,
  giftedAccount,
  resolveAccess,
  samePass,
  signPass,
  type Access,
  type Pass,
} from './pro';
import { enforceRateLimit } from './ratelimit';
import { hashIp } from './secret';
import { getStore, storeMode, type Store } from './store';
import { MemoryStore } from './store/memory';
import type { AccountRow } from './store/types';

type Bucket = keyof typeof RATE_LIMITS;

export interface PlayerCtx {
  store: Store;
  /**
   * Quién juega: con sesión iniciada, `id` es el de la cuenta; si no, el anónimo.
   * `token` es siempre el del navegador (el id de la cuenta nunca viaja en un token).
   */
  player: Player;
  /** Jugador anónimo de este navegador. */
  anon: Player;
  account: AccountRow | null;
  ipHash: string;
}

interface Identity {
  anon: Player;
  player: Player;
  session: SessionState;
}

async function resolveIdentity(req: NextRequest, store: Store): Promise<Identity> {
  const anon = resolvePlayer(req);
  const session = await resolveSession(req, store);
  const player = session.account ? { ...anon, id: session.account.id } : anon;
  return { anon, player, session };
}

async function limitPlayer(store: Store, bucket: Bucket, playerId: string, ipHash: string) {
  const rule = RATE_LIMITS[bucket];
  await enforceRateLimit(store, `${bucket}:p:${playerId}`, rule);
  // Por IP somos más generosos (casas, oficinas y liceos comparten IP).
  await enforceRateLimit(store, `${bucket}:ip:${ipHash}`, { limit: rule.limit * 5, windowSec: rule.windowSec });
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
    const ipHash = hashIp(clientIp(req));
    const id = await resolveIdentity(req, store);
    await limitPlayer(store, bucket, id.player.id, ipHash);
    // Sin base: la partida del jugador viene y vuelve en una cookie cifrada.
    const sync =
      storeMode() === 'cookie' && store instanceof MemoryStore ? new PlayCookieSync(store, id.player.id) : null;
    sync?.restore(req);
    const data = await fn({ store, player: id.player, anon: id.anon, account: id.session.account, ipHash });
    const res = attachPlayer(json({ ...data, player: id.anon.token }), id.anon);
    applySessionCookie(res, id.session.cookie);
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
 * Con sesión iniciada, el pase además se guarda en la cuenta.
 */
export async function proRoute<T extends object>(
  req: NextRequest,
  bucket: Bucket,
  fn: (ctx: ProCtx) => Promise<{ body: T; pass?: Pass }>,
): Promise<NextResponse> {
  await connection();
  try {
    const store = getStore();
    const ipHash = hashIp(clientIp(req));
    const id = await resolveIdentity(req, store);
    await limitPlayer(store, bucket, id.player.id, ipHash);
    const account = id.session.account;
    const access = resolveAccess(req, account?.pass, giftedAccount(account));
    // Sin base: la partida ilimitada en curso viene y vuelve en una cookie cifrada.
    const sync =
      storeMode() === 'cookie' && store instanceof MemoryStore ? new RoundCookieSync(store, id.player.id) : null;
    sync?.restore(req);
    const out = await fn({ store, player: id.player, anon: id.anon, account, ipHash, access });
    const finalPass = out.pass ?? access.pass;
    if (account && !samePass(finalPass, account.pass)) await store.updateAccount(account.id, { pass: finalPass });
    const token = out.pass ? signPass(out.pass) : access.token;
    const res = attachPlayer(json({ ...out.body, player: id.anon.token, proPass: token }), id.anon);
    if (out.pass || access.setCookie) attachPass(res, token);
    applySessionCookie(res, id.session.cookie);
    sync?.save(res);
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}

export interface AuthCtx extends PlayerCtx {
  /** Pase del modo ilimitado de este navegador (sin el de la cuenta). */
  devicePass: Pass;
}

export interface AuthResult<T> {
  body: T;
  /** Entró (o creó la cuenta, o la recuperó): se abre la sesión y se junta el pase. */
  login?: AccountRow;
  /** Cambió la contraseña: sesión nueva en este navegador (las otras quedan cerradas). */
  renew?: AccountRow;
  /** Salió: se cierra la sesión y el modo ilimitado queda en la cuenta. */
  logout?: boolean;
  /** Borró la cuenta: se cierra la sesión (el pase de este navegador queda). */
  deleted?: boolean;
}

/**
 * Rutas de cuenta. Exigen base de datos (sin base no hay cuentas) y tienen su
 * propio rate limit por IP (`bucket`); los límites por nombre de usuario los
 * aplica cada ruta.
 */
export async function authRoute<T extends object>(
  req: NextRequest,
  bucket: Bucket,
  fn: (ctx: AuthCtx) => Promise<AuthResult<T>>,
): Promise<NextResponse> {
  await connection();
  try {
    requireAccounts();
    const store = getStore();
    const ipHash = hashIp(clientIp(req));
    await enforceRateLimit(store, `${bucket}:ip:${ipHash}`, RATE_LIMITS[bucket]);
    const id = await resolveIdentity(req, store);
    const devicePass = resolveAccess(req).pass;
    const out = await fn({
      store,
      player: id.player,
      anon: id.anon,
      account: id.session.account,
      ipHash,
      devicePass,
    });

    let session = id.session.cookie;
    let passToken: string | null | undefined; // undefined: no se toca
    if (out.login) {
      session = { set: signSession(out.login.id, out.login.sessionVersion) };
      // La compra o la prueba de este navegador pasan a la cuenta, y viceversa.
      const merged = mergePasses(devicePass, out.login.pass);
      if (!samePass(merged, out.login.pass)) await store.updateAccount(out.login.id, { pass: merged });
      passToken = isEmptyPass(merged) ? null : signPass(merged);
    } else if (out.renew) {
      session = { set: signSession(out.renew.id, out.renew.sessionVersion) };
    } else if (out.logout || out.deleted) {
      session = 'clear';
      if (out.logout) passToken = '';
    }

    const body: Record<string, unknown> = { ...out.body, player: id.anon.token };
    if (passToken !== undefined) body.proPass = passToken;
    const res = attachPlayer(json(body), id.anon);
    applySessionCookie(res, session);
    if (passToken === '') clearPass(res);
    else if (passToken) attachPass(res, passToken);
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
