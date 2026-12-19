import type { NextRequest } from 'next/server';
import { RATE_LIMITS } from '@/config';
import { readJson } from '@/server/http';
import { captureOrder, paypalReady } from '@/server/paypal';
import { accessPayload } from '@/server/pro';
import { enforceRateLimit } from '@/server/ratelimit';
import { proRoute } from '@/server/route-helpers';

/** Vuelta de PayPal: cobra la orden aprobada y desbloquea. */
export async function POST(req: NextRequest) {
  return proRoute(req, 'pro', async ({ store, access }) => {
    const body = await readJson<{ orderId?: unknown }>(req, 1_000);
    const { tx } = await captureOrder(String(body.orderId ?? ''));
    if (access.pass.tx === tx) return { body: accessPayload(access.pass, { paypal: paypalReady(), gift: access.gift }) };
    // Un mismo pago desbloquea unos pocos navegadores, no infinitos.
    await enforceRateLimit(store, `long:unlock:${tx}`, RATE_LIMITS.unlockPerPayment);
    const pass = { ...access.pass, tx, pa: Date.now() };
    return { body: accessPayload(pass, { paypal: paypalReady(), gift: access.gift }), pass };
  });
}
