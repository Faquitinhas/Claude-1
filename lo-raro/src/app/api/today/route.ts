import type { NextRequest } from 'next/server';
import { getToday } from '@/server/game';
import { playerRoute } from '@/server/route-helpers';

/** Estado de la excavación de hoy para este jugador. */
export async function GET(req: NextRequest) {
  return playerRoute(req, 'play', ({ store, player }) => getToday(store, player.id));
}
