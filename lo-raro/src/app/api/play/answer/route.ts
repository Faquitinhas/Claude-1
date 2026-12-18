import type { NextRequest } from 'next/server';
import { submitAnswer } from '@/server/game';
import { readJson } from '@/server/http';
import { playerRoute } from '@/server/route-helpers';

/**
 * Un intento de respuesta. Todo se calcula acá, nunca en el cliente: si no está en
 * la lista o se parece a una válida («¿Quisiste decir…?»), la pregunta sigue abierta.
 */
export async function POST(req: NextRequest) {
  return playerRoute(req, 'answer', async ({ store, player }) => {
    const body = await readJson<{ index?: unknown; answer?: unknown; final?: unknown; pass?: unknown }>(req, 2_000);
    return submitAnswer(store, player.id, Number(body.index), body.answer, new Date(), {
      final: body.final === true,
      pass: body.pass === true,
    });
  });
}
