import type { NextRequest } from 'next/server';
import { getDayStatsForAdmin } from '@/server/admin';
import { adminRoute } from '@/server/route-helpers';

/** Respuestas más dadas y rechazadas más comunes (para agregar alias). */
export async function GET(req: NextRequest, ctx: RouteContext<'/api/admin/stats/[day]'>) {
  const { day } = await ctx.params;
  return adminRoute(req, ({ store }) => getDayStatsForAdmin(store, day));
}
