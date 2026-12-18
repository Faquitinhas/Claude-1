import type { NextRequest } from 'next/server';
import { practiceAnswer, practiceSet } from '@/server/game';
import { readJson } from '@/server/http';
import { ipRoute } from '@/server/route-helpers';

/** Enunciados de un día pasado (sin respuestas). */
export async function GET(req: NextRequest, ctx: RouteContext<'/api/practice/[day]'>) {
  const { day } = await ctx.params;
  return ipRoute(req, 'practice', ({ store }) => practiceSet(store, day));
}

/** Corrige un intento de práctica contra los datos finales de ese día (no guarda nada). */
export async function POST(req: NextRequest, ctx: RouteContext<'/api/practice/[day]'>) {
  const { day } = await ctx.params;
  return ipRoute(req, 'practice', async ({ store }) => {
    const body = await readJson<{ index?: unknown; answer?: unknown; final?: unknown; pass?: unknown }>(req, 2_000);
    return practiceAnswer(store, day, Number(body.index), body.answer, new Date(), {
      final: body.final === true,
      pass: body.pass === true,
    });
  });
}
