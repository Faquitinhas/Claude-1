import type { NextRequest } from 'next/server';
import { readJson } from '@/server/http';
import { proRoute } from '@/server/route-helpers';
import { unlimitedAnswer } from '@/server/unlimited';

/** Corrige un intento de la pregunta actual de una partida ilimitada. */
export async function POST(req: NextRequest) {
  return proRoute(req, 'unlimited', async ({ store, player }) => {
    const body = await readJson<{ round?: unknown; index?: unknown; answer?: unknown; final?: unknown; pass?: unknown }>(
      req,
      4_000,
    );
    return {
      body: await unlimitedAnswer(store, player.id, body.round, Number(body.index), body.answer, {
        final: body.final === true,
        pass: body.pass === true,
      }),
    };
  });
}
