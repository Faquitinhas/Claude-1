import type { NextRequest } from 'next/server';
import { RATE_LIMITS } from '@/config';
import { nextQuestion } from '@/server/game';
import { enforceRateLimit } from '@/server/ratelimit';
import { playerRoute } from '@/server/route-helpers';

/**
 * Sirve la pregunta actual y arranca su reloj en el servidor.
 * Si la pregunta ya estaba servida, devuelve el tiempo que le queda.
 */
export async function POST(req: NextRequest) {
  return playerRoute(req, 'play', ({ store, player, ipHash }) =>
    nextQuestion(store, player.id, {
      ipHash,
      beforeCreate: () => enforceRateLimit(store, `newplay:ip:${ipHash}`, RATE_LIMITS.newPlayPerIp),
    }),
  );
}
