import 'server-only';
import type { Store } from './store';
import { HttpError } from './http';

/**
 * Rate limiting con ventana fija, guardado en la base (así funciona entre
 * instancias serverless). Tira 429 si se pasa del límite.
 */
export async function enforceRateLimit(
  store: Store,
  key: string,
  { limit, windowSec }: { limit: number; windowSec: number },
  now = new Date(),
): Promise<void> {
  let count: number;
  try {
    count = await store.hitRateLimit(key, windowSec, now);
  } catch (err) {
    // Si falla el contador no bloqueamos el juego.
    console.warn('[ratelimit] no se pudo contar', err);
    return;
  }
  if (count > limit) {
    const windowEnd = (Math.floor(now.getTime() / 1000 / windowSec) + 1) * windowSec;
    const retryAfter = Math.max(1, windowEnd - Math.floor(now.getTime() / 1000));
    throw new HttpError(429, 'rate_limited', 'Pará la mano, minero. Esperá un poquito y probá de nuevo.', {
      'Retry-After': String(retryAfter),
    });
  }
}
