import type { NextRequest } from 'next/server';
import { getResults } from '@/server/game';
import { playerRoute } from '@/server/route-helpers';

export async function GET(req: NextRequest) {
  return playerRoute(req, 'play', ({ store, player }) => getResults(store, player.id));
}
