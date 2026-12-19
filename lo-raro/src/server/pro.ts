import 'server-only';
import type { NextRequest, NextResponse } from 'next/server';
import { UNLIMITED } from '@/config';
import { usernameKey } from '@/lib/account-rules';
import type { AccessPayload } from '@/lib/api-types';
import { HttpError } from './http';
import { hmac, safeEqual } from './secret';

/**
 * Acceso al modo ilimitado, sin cuentas ni base de datos.
 *
 * El servidor firma con HMAC un «pase» con dos datos:
 * - `ts`: cuándo empezó la prueba gratis (una sola por pase);
 * - `tx`: el número de transacción de PayPal, una vez confirmado el pago.
 *
 * El pase viaja en una cookie httpOnly y además en localStorage (header `x-lr-pro`),
 * igual que el id del jugador: si se borra una, queda la otra. Como está firmado,
 * nadie puede fabricarse un pase pago ni correr la fecha de la prueba.
 *
 * Lo que no se puede sin login: quien borre cookies Y localStorage puede volver a
 * pedir la prueba. Para frenarlo hay un límite de pruebas por IP (RATE_LIMITS.trialPerIp).
 * La compra no se pierde nunca: con el número de transacción se recupera en cualquier
 * navegador (ver paypal.ts).
 */
export const PRO_COOKIE = 'lr_pro';
export const PRO_HEADER = 'x-lr-pro';

export interface Pass {
  /** Inicio de la prueba (ms). */
  ts?: number;
  /** Id de la captura de PayPal (el «número de transacción» del mail). */
  tx?: string;
  /** Cuándo se confirmó el pago (ms). */
  pa?: number;
}

const TRIAL_MS = UNLIMITED.trialHours * 60 * 60 * 1000;
const TX_RE = /^[A-Z0-9-]{6,40}$/;
const MAX_TOKEN = 400;

export function signPass(pass: Pass): string {
  const clean: Pass = {};
  if (Number.isFinite(pass.ts)) clean.ts = pass.ts;
  if (pass.tx) clean.tx = pass.tx;
  if (Number.isFinite(pass.pa)) clean.pa = pass.pa;
  const body = Buffer.from(JSON.stringify(clean)).toString('base64url');
  return `v1.${body}.${hmac(`pass:${body}`).slice(0, 32)}`;
}

export function verifyPass(token: string | null | undefined): Pass | null {
  if (!token || token.length > MAX_TOKEN) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const [, body, sig] = parts;
  if (!safeEqual(hmac(`pass:${body}`).slice(0, 32), sig)) return null;
  try {
    const raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    const pass: Pass = {};
    if (typeof raw.ts === 'number' && Number.isFinite(raw.ts)) pass.ts = raw.ts;
    if (typeof raw.tx === 'string' && TX_RE.test(raw.tx)) pass.tx = raw.tx;
    if (typeof raw.pa === 'number' && Number.isFinite(raw.pa)) pass.pa = raw.pa;
    return pass;
  } catch {
    return null;
  }
}

/** Junta dos pases (cookie y localStorage): gana el pago y la prueba más vieja. */
export function mergePasses(a: Pass | null, b: Pass | null): Pass {
  const out: Pass = {};
  const starts = [a?.ts, b?.ts].filter((n): n is number => typeof n === 'number');
  if (starts.length) out.ts = Math.min(...starts);
  const paid = a?.tx ? a : b?.tx ? b : null;
  if (paid) {
    out.tx = paid.tx;
    if (paid.pa !== undefined) out.pa = paid.pa;
  }
  return out;
}

export interface Access {
  pass: Pass;
  token: string | null;
  /** Hay que (re)escribir la cookie con `token`. */
  setCookie: boolean;
  /** La cuenta con la sesión abierta tiene el modo ilimitado de regalo. */
  gift: boolean;
}

/**
 * Cuentas con el modo ilimitado de regalo: la variable CUENTAS_ILIMITADAS tiene
 * los nombres separados por coma («faquitinhas, otro»). El regalo no se guarda en
 * ningún pase: vale mientras la sesión esté abierta en esa cuenta y el nombre
 * siga en la lista.
 */
export function giftedAccount(account: { usernameKey: string } | null | undefined): boolean {
  if (!account) return false;
  const list = (process.env.CUENTAS_ILIMITADAS ?? '')
    .split(/[,;\s]+/)
    .map((n) => usernameKey(n))
    .filter(Boolean);
  return list.includes(account.usernameKey);
}

/**
 * Pase de este navegador (cookie + localStorage). Con sesión iniciada se le suma
 * el pase guardado en la cuenta (`stored`), así la compra sigue a la cuenta.
 */
export function resolveAccess(req: NextRequest, stored?: Pass | null, gift = false): Access {
  const cookie = req.cookies.get(PRO_COOKIE)?.value ?? null;
  const header = req.headers.get(PRO_HEADER);
  const fromCookie = verifyPass(cookie);
  const fromHeader = verifyPass(header);
  const fromAccount = stored && !isEmptyPass(stored) ? stored : null;
  if (!fromCookie && !fromHeader && !fromAccount) return { pass: {}, token: null, setCookie: false, gift };
  const pass = mergePasses(mergePasses(fromCookie, fromHeader), fromAccount);
  const token = signPass(pass);
  return { pass, token, setCookie: token !== cookie, gift };
}

export function isEmptyPass(p: Pass): boolean {
  return p.ts === undefined && p.tx === undefined && p.pa === undefined;
}

export function samePass(a: Pass, b: Pass): boolean {
  return a.ts === b.ts && a.tx === b.tx && a.pa === b.pa;
}

export type AccessState = AccessPayload['state'];

export function accessState(pass: Pass, now = Date.now(), gift = false): AccessState {
  if (gift || pass.tx) return 'paid';
  if (pass.ts === undefined) return 'none';
  return now < pass.ts + TRIAL_MS ? 'trial' : 'trial_over';
}

export function canPlay(pass: Pass, now = Date.now(), gift = false): boolean {
  const s = accessState(pass, now, gift);
  return s === 'paid' || s === 'trial';
}

/** Corta con 402 si no hay prueba vigente, pago ni regalo. */
export function requirePlay(pass: Pass, now = Date.now(), gift = false): void {
  if (canPlay(pass, now, gift)) return;
  const over = accessState(pass, now) === 'trial_over';
  throw new HttpError(
    402,
    'locked',
    over
      ? 'Se terminó tu prueba gratis. Desbloqueá el modo ilimitado para seguir cavando.'
      : 'El modo ilimitado está bloqueado. Probalo gratis o desbloquealo.',
  );
}

export function accessPayload(pass: Pass, opts: { paypal: boolean; now?: number; gift?: boolean }): AccessPayload {
  const now = opts.now ?? Date.now();
  const gift = Boolean(opts.gift);
  const state = accessState(pass, now, gift);
  return {
    state,
    gift,
    trialEndsAt: pass.ts !== undefined && !pass.tx && !gift ? pass.ts + TRIAL_MS : null,
    code: pass.tx ?? null,
    priceUsd: UNLIMITED.priceUsd,
    trialHours: UNLIMITED.trialHours,
    paypal: opts.paypal,
  };
}

/** Saca el pase de este navegador (al cerrar la sesión: la compra queda en la cuenta). */
export function clearPass(res: NextResponse): NextResponse {
  res.cookies.set(PRO_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
}

export function attachPass(res: NextResponse, token: string | null): NextResponse {
  if (!token) return res;
  res.cookies.set(PRO_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 400,
  });
  return res;
}
