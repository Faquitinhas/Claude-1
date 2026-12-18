import type { NextRequest } from 'next/server';
import { deleteCustomDay, getDayForAdmin, saveCustomDay } from '@/server/admin';
import { readJson } from '@/server/http';
import { adminRoute } from '@/server/route-helpers';

export async function GET(req: NextRequest, ctx: RouteContext<'/api/admin/days/[day]'>) {
  const { day } = await ctx.params;
  return adminRoute(req, ({ store }) => getDayForAdmin(store, day));
}

/** Guarda (o reemplaza) las preguntas personalizadas de un día. */
export async function PUT(req: NextRequest, ctx: RouteContext<'/api/admin/days/[day]'>) {
  const { day } = await ctx.params;
  return adminRoute(req, async ({ store }) => {
    const body = await readJson(req, 2_000_000);
    const set = await saveCustomDay(store, day, body);
    return { ok: true, set };
  });
}

/** Borra el día personalizado: vuelve a usar el banco. */
export async function DELETE(req: NextRequest, ctx: RouteContext<'/api/admin/days/[day]'>) {
  const { day } = await ctx.params;
  return adminRoute(req, async ({ store }) => {
    await deleteCustomDay(store, day);
    return { ok: true };
  });
}
