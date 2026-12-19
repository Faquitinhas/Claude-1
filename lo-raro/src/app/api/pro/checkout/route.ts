import type { NextRequest } from 'next/server';
import type { CheckoutPayload } from '@/lib/api-types';
import { HttpError } from '@/server/http';
import { createOrder } from '@/server/paypal';
import { proRoute } from '@/server/route-helpers';

/** Crea la orden de PayPal y devuelve el link para pagar. */
export async function POST(req: NextRequest) {
  return proRoute(req, 'pro', async ({ player, access }) => {
    if (access.pass.tx || access.gift) throw new HttpError(409, 'already_paid', 'Ya tenés el modo ilimitado desbloqueado.');
    const { approveUrl } = await createOrder({ origin: req.nextUrl.origin, playerId: player.id });
    return { body: { approveUrl } satisfies CheckoutPayload };
  });
}
