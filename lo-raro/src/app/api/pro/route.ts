import type { NextRequest } from 'next/server';
import { paypalReady } from '@/server/paypal';
import { accessPayload } from '@/server/pro';
import { proRoute } from '@/server/route-helpers';

/** Estado del acceso al modo ilimitado (prueba, pago, precio). */
export async function GET(req: NextRequest) {
  return proRoute(req, 'pro', async ({ access }) => ({
    body: accessPayload(access.pass, { paypal: paypalReady(), gift: access.gift }),
  }));
}
