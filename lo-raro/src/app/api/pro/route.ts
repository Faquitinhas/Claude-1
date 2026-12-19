import type { NextRequest } from 'next/server';
import { paypalReady } from '@/server/paypal';
import { accessPayload } from '@/server/pro';
import { proRoute } from '@/server/route-helpers';
import { unlimitedRecord } from '@/server/unlimited';

/** Estado del acceso al modo ilimitado (prueba, pago, precio) y tus partidas guardadas. */
export async function GET(req: NextRequest) {
  return proRoute(req, 'pro', async ({ store, player, access }) => ({
    body: {
      ...accessPayload(access.pass, { paypal: paypalReady(), gift: access.gift }),
      record: await unlimitedRecord(store, player.id),
    },
  }));
}
