import type { NextRequest } from 'next/server';
import { readJson } from '@/server/http';
import { requirePlay } from '@/server/pro';
import { proRoute } from '@/server/route-helpers';
import { startRound } from '@/server/unlimited';

/** Partida nueva del modo ilimitado (exige prueba vigente o pago). Devuelve la primera pregunta. */
export async function POST(req: NextRequest) {
  return proRoute(req, 'unlimited', async ({ store, player, access }) => {
    requirePlay(access.pass, Date.now(), access.gift);
    const body = await readJson<{ recent?: unknown }>(req, 16_000);
    return { body: await startRound(store, player.id, body.recent) };
  });
}
