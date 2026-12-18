import 'server-only';
import { randomUUID } from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { hmac, safeEqual } from './secret';

/**
 * Identidad anónima del jugador.
 *
 * El servidor genera un UUID y lo firma con HMAC: `uuid.firma`. Ese token se guarda
 * en una cookie httpOnly y además en localStorage (lo manda el cliente en el header
 * `x-lr-player`), así sobrevive si el navegador borra la cookie. Como está firmado,
 * nadie puede inventarse el id de otro jugador.
 */
export const PLAYER_COOKIE = 'lr_pid';
export const PLAYER_HEADER = 'x-lr-player';

export interface Player {
  id: string;
  token: string;
  /** Hay que (re)escribir la cookie. */
  setCookie: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function signPlayer(id: string): string {
  return `${id}.${hmac(`player:${id}`).slice(0, 32)}`;
}

export function verifyPlayer(token: string | null | undefined): string | null {
  if (!token || token.length > 100) return null;
  const [id, sig] = token.split('.');
  if (!id || !sig || !UUID_RE.test(id)) return null;
  return safeEqual(signPlayer(id), token) ? id : null;
}

export function resolvePlayer(req: NextRequest): Player {
  const cookie = req.cookies.get(PLAYER_COOKIE)?.value;
  const fromCookie = verifyPlayer(cookie);
  if (fromCookie) return { id: fromCookie, token: cookie!, setCookie: false };
  const header = req.headers.get(PLAYER_HEADER);
  const fromHeader = verifyPlayer(header);
  if (fromHeader) return { id: fromHeader, token: header!, setCookie: true };
  const id = randomUUID();
  return { id, token: signPlayer(id), setCookie: true };
}

export function attachPlayer(res: NextResponse, player: Player): NextResponse {
  if (player.setCookie) {
    res.cookies.set(PLAYER_COOKIE, player.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 400,
    });
  }
  return res;
}
