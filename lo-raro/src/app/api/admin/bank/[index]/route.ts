import type { NextRequest } from 'next/server';
import { getBankSetForAdmin } from '@/server/admin';
import { adminRoute } from '@/server/route-helpers';

/** Un set del banco del repo (para usarlo de plantilla). */
export async function GET(req: NextRequest, ctx: RouteContext<'/api/admin/bank/[index]'>) {
  const { index } = await ctx.params;
  return adminRoute(req, async () => ({ set: getBankSetForAdmin(Number(index)) }));
}
