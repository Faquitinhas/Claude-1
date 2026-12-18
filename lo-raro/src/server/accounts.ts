import 'server-only';
import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { RECOVERY_ALPHABET, cleanRecoveryCode, formatRecoveryCode } from '@/lib/account-rules';
import type { AccountInfo } from '@/lib/api-types';
import { HttpError } from './http';
import { hmac, safeEqual } from './secret';
import { storeMode, type Store } from './store';
import type { AccountRow } from './store/types';

/**
 * Cuentas con usuario y contraseña.
 *
 * - La contraseña y el código de recuperación se guardan con scrypt (nunca en claro).
 * - La sesión es una cookie httpOnly firmada con HMAC: `s1.<id>.<versión>.<vence>.<firma>`.
 *   Se valida contra la base en cada pedido: si la cuenta subió su `session_version`
 *   (cambió la contraseña o la recuperó), las sesiones viejas dejan de valer.
 * - El id de la cuenta es el id de jugador de sus partidas. Nunca viaja en el token
 *   anónimo del navegador (`lr_pid`), así que cerrar la sesión corta el acceso.
 * - Sin base de datos (modo cookie) no hay cuentas: no hay dónde guardarlas.
 */
export const SESSION_COOKIE = 'lr_sess';
const SESSION_DAYS = 180;
const DAY_MS = 86_400_000;
/** Si a la sesión le quedan menos de estos días, se renueva sola. */
const RENEW_DAYS = 150;

export function accountsEnabled(): boolean {
  return storeMode() !== 'cookie';
}

export function requireAccounts(): void {
  if (!accountsEnabled()) {
    throw new HttpError(
      503,
      'accounts_off',
      'Las cuentas y los rankings se habilitan muy pronto. Mientras tanto, seguí cavando.',
    );
  }
}

/* ───────────── contraseñas ───────────── */

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LEN = 32;

function scryptAsync(secret: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(secret.normalize('NFC'), salt, KEY_LEN, SCRYPT, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** `s1$<sal>$<hash>` (base64url). */
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(secret, salt);
  return `s1$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [v, salt, hash] = stored.split('$');
  if (v !== 's1' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const key = await scryptAsync(secret, Buffer.from(salt, 'base64url'));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Hash de mentira para gastar el mismo tiempo cuando el usuario no existe. */
let dummyHash: Promise<string> | null = null;
export async function burnTime(secret: string): Promise<void> {
  dummyHash ??= hashSecret('nadie-tiene-esta-contraseña');
  await verifySecret(secret, await dummyHash);
}

/** Código de recuperación nuevo, en claro (para mostrarlo una sola vez) y su hash. */
export async function newRecoveryCode(): Promise<{ code: string; hash: string }> {
  let raw = '';
  for (let i = 0; i < 12; i++) raw += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
  return { code: formatRecoveryCode(raw), hash: await hashSecret(raw) };
}

export async function verifyRecoveryCode(input: unknown, stored: string): Promise<boolean> {
  const code = cleanRecoveryCode(input);
  if (code.length !== 12) {
    await burnTime('x');
    return false;
  }
  return verifySecret(code, stored);
}

/* ───────────── sesión ───────────── */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface SessionToken {
  id: string;
  version: number;
  expires: number;
}

export function signSession(id: string, version: number, now = Date.now()): string {
  const expires = now + SESSION_DAYS * DAY_MS;
  const body = `${id}.${version}.${expires}`;
  return `s1.${body}.${hmac(`session:${body}`).slice(0, 43)}`;
}

export function readSession(token: string | null | undefined, now = Date.now()): SessionToken | null {
  if (!token || token.length > 200) return null;
  const parts = token.split('.');
  if (parts.length !== 5 || parts[0] !== 's1') return null;
  const [, id, ver, exp, sig] = parts;
  const version = Number(ver);
  const expires = Number(exp);
  if (!UUID_RE.test(id) || !Number.isInteger(version) || !Number.isFinite(expires)) return null;
  if (!safeEqual(hmac(`session:${id}.${ver}.${exp}`).slice(0, 43), sig)) return null;
  if (expires < now) return null;
  return { id, version, expires };
}

export interface SessionState {
  account: AccountRow | null;
  /** Qué hacer con la cookie: dejarla, escribir una nueva o borrarla. */
  cookie: { set: string } | 'clear' | null;
}

/** Lee la sesión de la cookie y la valida contra la base. */
export async function resolveSession(req: NextRequest, store: Store, now = Date.now()): Promise<SessionState> {
  const raw = req.cookies.get(SESSION_COOKIE)?.value;
  if (!raw) return { account: null, cookie: null };
  if (!accountsEnabled()) return { account: null, cookie: null };
  const token = readSession(raw, now);
  if (!token) return { account: null, cookie: 'clear' };
  const account = await store.getAccount(token.id);
  if (!account || account.sessionVersion !== token.version) return { account: null, cookie: 'clear' };
  const renew = token.expires - now < RENEW_DAYS * DAY_MS;
  return { account, cookie: renew ? { set: signSession(account.id, account.sessionVersion, now) } : null };
}

export function applySessionCookie(res: NextResponse, cookie: SessionState['cookie']): NextResponse {
  if (!cookie) return res;
  const secure = process.env.NODE_ENV === 'production';
  if (cookie === 'clear') {
    res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 0 });
  } else {
    res.cookies.set(SESSION_COOKIE, cookie.set, {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: SESSION_DAYS * 86_400,
    });
  }
  return res;
}

export function accountInfo(a: AccountRow): AccountInfo {
  return { username: a.username, hidden: a.hidden, createdAt: a.createdAt.getTime() };
}
