import type { NextRequest } from 'next/server';
import { submitAnswer } from '@/server/game';
import { readJson } from '@/server/http';
import { playerRoute } from '@/server/route-helpers';

/** Valida y puntúa la respuesta. Todo se calcula acá, nunca en el cliente. */
export async function POST(req: NextRequest) {
  return playerRoute(req, 'answer', async ({ store, player }) => {
    const body = await readJson<{ index?: unknown; answer?: unknown }>(req, 2_000);
    return submitAnswer(store, player.id, Number(body.index), body.answer);
  });
}
