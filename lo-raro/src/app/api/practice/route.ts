import type { NextRequest } from 'next/server';
import { practiceDays } from '@/server/game';
import { ipRoute } from '@/server/route-helpers';

/** Días anteriores disponibles para practicar. */
export async function GET(req: NextRequest) {
  return ipRoute(req, 'practice', async () => ({ days: practiceDays() }));
}
