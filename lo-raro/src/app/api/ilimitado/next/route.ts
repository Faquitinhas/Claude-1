import type { NextRequest } from 'next/server';
import { readJson } from '@/server/http';
import { proRoute } from '@/server/route-helpers';
import { nextRoundQuestion } from '@/server/unlimited';

/** Sirve la pregunta siguiente de una partida ilimitada (arranca su mecha en el servidor). */
export async function POST(req: NextRequest) {
  return proRoute(req, 'unlimited', async ({ store, player }) => {
    const body = await readJson<{ round?: unknown }>(req, 1_000);
    return { body: await nextRoundQuestion(store, player.id, body.round) };
  });
}
