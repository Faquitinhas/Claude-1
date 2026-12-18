import type { NextRequest } from 'next/server';
import { getRanking } from '@/server/ranking';
import { playerRoute } from '@/server/route-helpers';

/** Rankings: ?tipo=dia|semana|historico|rachas (y &dia=AAAA-MM-DD para un día anterior). */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return playerRoute(req, 'ranking', ({ store, account }) =>
    getRanking(store, { kind: q.get('tipo'), day: q.get('dia'), account }),
  );
}
