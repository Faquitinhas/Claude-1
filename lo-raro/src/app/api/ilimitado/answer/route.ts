import type { NextRequest } from 'next/server';
import { readJson } from '@/server/http';
import { proRoute } from '@/server/route-helpers';
import { unlimitedAnswer } from '@/server/unlimited';

/** Corrige un intento de una partida ilimitada (la partida viene firmada en `round`). */
export async function POST(req: NextRequest) {
  return proRoute(req, 'unlimited', async () => {
    const body = await readJson<{ round?: unknown; index?: unknown; answer?: unknown; final?: unknown; pass?: unknown }>(
      req,
      4_000,
    );
    return {
      body: await unlimitedAnswer(body.round, Number(body.index), body.answer, {
        final: body.final === true,
        pass: body.pass === true,
      }),
    };
  });
}
