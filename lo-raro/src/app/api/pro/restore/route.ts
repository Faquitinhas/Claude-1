import type { NextRequest } from 'next/server';
import { RATE_LIMITS } from '@/config';
import { HttpError, readJson } from '@/server/http';
import { cleanCode, getPaidCapture, paypalReady } from '@/server/paypal';
import { accessPayload } from '@/server/pro';
import { enforceRateLimit } from '@/server/ratelimit';
import { proRoute } from '@/server/route-helpers';

/** Recupera la compra en otro navegador con el número de transacción de PayPal. */
export async function POST(req: NextRequest) {
  return proRoute(req, 'pro', async ({ store, access }) => {
    const body = await readJson<{ code?: unknown }>(req, 1_000);
    const code = cleanCode(body.code);
    if (!code) throw new HttpError(400, 'bad_code', 'Ese número no tiene la forma de una transacción de PayPal.');
    if (access.pass.tx === code) return { body: accessPayload(access.pass, { paypal: paypalReady(), gift: access.gift }) };
    const { tx } = await getPaidCapture(code);
    await enforceRateLimit(store, `long:unlock:${tx}`, RATE_LIMITS.unlockPerPayment);
    const pass = { ...access.pass, tx, pa: Date.now() };
    return { body: accessPayload(pass, { paypal: paypalReady(), gift: access.gift }), pass };
  });
}
