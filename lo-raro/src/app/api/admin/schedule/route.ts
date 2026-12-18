import type { NextRequest } from 'next/server';
import { getSchedule } from '@/server/admin';
import { adminRoute } from '@/server/route-helpers';

/** Calendario: últimos 7 días y próximos 30, con origen de las preguntas y partidas. */
export async function GET(req: NextRequest) {
  return adminRoute(req, ({ store }) => getSchedule(store));
}
