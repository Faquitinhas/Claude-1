'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { RankingPayload } from '@/lib/api-types';
import { useAccount } from '@/lib/client/account';
import { api } from '@/lib/client/api';
import { formatInt } from '@/lib/format';
import { TrophyIcon } from './NavMenu';

/** Debajo del resultado del día: tu puesto en el ranking de hoy, o la invitación a crear cuenta. */
export function RankTeaser() {
  const { status, account } = useAccount();
  const [rank, setRank] = useState<{ position: number; total: number } | null>(null);

  useEffect(() => {
    if (status !== 'in') return;
    let alive = true;
    api<RankingPayload>('/api/ranking?tipo=dia')
      .then((r) => {
        if (alive && r.me) setRank({ position: r.me.rank, total: r.total });
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, [status, account?.username]);

  if (status === 'unknown' || status === 'disabled') return null;

  const box =
    'mt-3 flex items-center gap-3 rounded-2xl border border-lamp/50 bg-lamp/10 p-3 text-left transition hover:border-lamp';

  if (status === 'out') {
    return (
      <Link href="/cuenta?crear" className={box}>
        <TrophyIcon className="h-7 w-7 shrink-0 text-lamp" />
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-bold text-bone">Entrá al ranking de hoy</span>
          <span className="block text-dust">Creá tu cuenta (nombre y contraseña) y esta partida cuenta.</span>
        </span>
        <span aria-hidden="true" className="font-bold text-lamp">
          →
        </span>
      </Link>
    );
  }

  return (
    <Link href="/ranking" className={box}>
      <TrophyIcon className="h-7 w-7 shrink-0 text-lamp" />
      <span className="min-w-0 flex-1 text-sm">
        {rank ? (
          <>
            <span className="block font-bold text-bone">
              Puesto #{formatInt(rank.position)} de {formatInt(rank.total)} hoy
            </span>
            <span className="block text-dust">Mirá el ranking del día, la semana y las rachas.</span>
          </>
        ) : (
          <span className="block font-bold text-bone">Ver el ranking</span>
        )}
      </span>
      <span aria-hidden="true" className="font-bold text-lamp">
        →
      </span>
    </Link>
  );
}
