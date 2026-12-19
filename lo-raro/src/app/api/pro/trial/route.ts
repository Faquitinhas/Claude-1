import type { NextRequest } from 'next/server';
import { RATE_LIMITS } from '@/config';
import { paypalReady } from '@/server/paypal';
import { accessPayload } from '@/server/pro';
import { enforceRateLimit } from '@/server/ratelimit';
import { proRoute } from '@/server/route-helpers';

/** Empieza la prueba gratis (una por pase; si ya la usó o pagó, no cambia nada). */
export async function POST(req: NextRequest) {
  return proRoute(req, 'pro', async ({ store, ipHash, access }) => {
    const paypal = paypalReady();
    if (access.gift || access.pass.tx || access.pass.ts !== undefined) {
      return { body: accessPayload(access.pass, { paypal, gift: access.gift }) };
    }
    await enforceRateLimit(store, `long:trial:ip:${ipHash}`, RATE_LIMITS.trialPerIp);
    const pass = { ...access.pass, ts: Date.now() };
    return { body: accessPayload(pass, { paypal }), pass };
  });
}
