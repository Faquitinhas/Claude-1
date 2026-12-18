import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const DEV_SECRET = 'solo-para-desarrollo-cambiame';

/** Secreto para firmar cookies y hashear IPs. Obligatorio en producción. */
export function appSecret(): string {
  const s = process.env.APP_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_MEMORY_STORE !== '1') {
    throw new Error('Falta APP_SECRET (mínimo 16 caracteres).');
  }
  return DEV_SECRET;
}

export function hmac(value: string): string {
  return createHmac('sha256', appSecret()).update(value).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Hash de la IP (no guardamos IPs en claro). */
export function hashIp(ip: string): string {
  return hmac(`ip:${ip}`).slice(0, 22);
}
