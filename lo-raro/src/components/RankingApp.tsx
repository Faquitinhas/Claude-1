'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GAME, RULES } from '@/config';
import type { RankingKind, RankingPayload, RankingRow } from '@/lib/api-types';
import { refreshAccount } from '@/lib/client/account';
import { api } from '@/lib/client/api';
import { formatInt, formatMeters } from '@/lib/format';
import { addDays, formatDayLong, todayKey } from '@/lib/time';
import { TrophyIcon } from './NavMenu';

const TABS: { kind: RankingKind; label: string }[] = [
  { kind: 'dia', label: 'Hoy' },
  { kind: 'semana', label: 'Semana' },
  { kind: 'historico', label: 'Histórico' },
  { kind: 'rachas', label: 'Rachas' },
  { kind: 'ilimitado', label: 'Ilimitado' },
];

const meters = (points: number) => formatMeters(points * RULES.metersPerPoint);

function isKind(v: string | null): v is RankingKind {
  return v === 'dia' || v === 'semana' || v === 'historico' || v === 'rachas' || v === 'ilimitado';
}

/** Página /ranking: del día (o de ayer), de la semana, histórico, rachas e ilimitado. */
export function RankingApp() {
  const [kind, setKind] = useState<RankingKind | null>(null);
  const [yesterday, setYesterday] = useState(false);
  const [data, setData] = useState<RankingPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  // El tipo de ranking viene en la URL (?tipo=semana); se lee después de montar.
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams(window.location.search);
      const tipo = p.get('tipo');
      setKind(isKind(tipo) ? tipo : 'dia');
      setYesterday(p.get('dia') === 'ayer');
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!kind) return;
    let alive = true;
    let path = `/api/ranking?tipo=${kind}`;
    if (kind === 'dia' && yesterday) path += `&dia=${addDays(todayKey(), -1)}`;
    api<RankingPayload>(path)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((err: Error) => alive && setError(err.message));
    const url = new URL(window.location.href);
    url.searchParams.set('tipo', kind);
    if (kind === 'dia' && yesterday) url.searchParams.set('dia', 'ayer');
    else url.searchParams.delete('dia');
    window.history.replaceState(null, '', url);
    return () => {
      alive = false;
    };
  }, [kind, yesterday]);

  // La cuenta del menú se pone al día con lo que dice el ranking.
  useEffect(() => {
    if (data?.enabled) void refreshAccount();
  }, [data?.enabled]);

  const shown = data && data.kind === kind ? data : null;

  return (
    <div>
      <div className="flex items-center gap-3">
        <TrophyIcon className="h-8 w-8 shrink-0 text-lamp" />
        <h1 className="font-display text-3xl text-bone">Ranking</h1>
      </div>

      <div role="tablist" aria-label="Tipo de ranking" className="mt-5 grid grid-cols-5 gap-1 rounded-xl bg-black/30 p-1">
        {TABS.map((t) => (
          <button
            key={t.kind}
            type="button"
            role="tab"
            aria-selected={kind === t.kind}
            onClick={() => {
              setKind(t.kind);
              setYesterday(false);
            }}
            className={`rounded-lg px-0.5 py-2 text-[13px] font-bold sm:text-sm ${kind === t.kind ? 'bg-lamp text-night' : 'text-dust hover:text-bone'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-5 text-fuse">{error}</p>}
      {!error && !shown && <p className="mt-5 text-dust">Contando metros…</p>}
      {shown && (
        <Board
          data={shown}
          yesterday={yesterday}
          onYesterday={(v) => setYesterday(v)}
        />
      )}
    </div>
  );
}

function rangeLabel(d: RankingPayload, yesterday: boolean): string {
  switch (d.kind) {
    case 'dia':
      return `${GAME.roundLabel} #${d.dayNumber} · ${yesterday ? 'ayer, ' : ''}${formatDayLong(d.from!)}`;
    case 'semana':
      return `Semana del lunes ${formatDayLong(d.from!).replace(/^\S+ /, '')} al domingo ${formatDayLong(addDays(d.from!, 6)).replace(/^\S+ /, '')}`;
    case 'historico':
      return 'Todos los metros cavados desde el primer día, en la excavación del día y en el modo ilimitado';
    case 'rachas':
      return 'Días seguidos terminando la excavación. La racha sigue viva si jugaste hoy o ayer.';
    case 'ilimitado':
      return 'La partida más honda de cada minero en el modo ilimitado';
  }
}

function Board({
  data,
  yesterday,
  onYesterday,
}: {
  data: RankingPayload;
  yesterday: boolean;
  onYesterday: (v: boolean) => void;
}) {
  if (!data.enabled) {
    return (
      <div className="mt-6">
        <p className="text-dust">
          Los rankings se habilitan muy pronto (junto con las cuentas). Mientras tanto, la excavación de hoy se juega igual.
        </p>
        <Link href="/" className="btn-lamp mt-5 inline-flex">
          Ir a la excavación de hoy
        </Link>
      </div>
    );
  }

  const hasYesterday = addDays(data.today, -1) >= RULES.launchDate;
  const meInRows = data.rows.some((r) => r.me);

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-dust">{rangeLabel(data, yesterday)}</p>
        {data.kind === 'dia' && hasYesterday && (
          <button
            type="button"
            className="text-sm font-semibold text-lamp underline underline-offset-2 hover:text-bone"
            onClick={() => onYesterday(!yesterday)}
          >
            {yesterday ? 'Ver hoy' : 'Ver ayer'}
          </button>
        )}
      </div>

      {!data.account && <JoinCard />}
      {data.account?.hidden && (
        <p className="mt-4 rounded-xl border border-fuse/50 bg-fuse/10 p-3 text-sm text-bone">
          Tu cuenta está oculta del ranking.
        </p>
      )}
      {data.account && !data.account.hidden && !data.me && <NotRankedYet kind={data.kind} yesterday={yesterday} />}

      {data.rows.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-seam bg-black/25 p-5 text-center text-dust">
          {data.kind === 'dia'
            ? yesterday
              ? 'Ayer nadie con cuenta terminó la excavación.'
              : 'Todavía nadie con cuenta terminó la excavación de hoy. ¡Estrenalo vos!'
            : data.kind === 'rachas'
              ? 'Nadie tiene una racha viva todavía.'
              : data.kind === 'ilimitado'
                ? 'Todavía nadie con cuenta jugó el modo ilimitado.'
                : 'Todavía no hay metros cavados acá.'}
        </p>
      ) : (
        <ol className="mt-4 space-y-1.5" aria-label="Posiciones">
          {data.rows.map((r) => (
            <Row key={`${r.rank}-${r.username}`} row={r} kind={data.kind} />
          ))}
          {data.me && !meInRows && (
            <>
              <li aria-hidden="true" className="py-1 text-center text-dust">
                ⋮
              </li>
              <Row row={data.me} kind={data.kind} />
            </>
          )}
        </ol>
      )}
      {data.total > data.rows.length && (
        <p className="mt-3 text-center text-xs text-ash">
          {formatInt(data.total)} mineros en este ranking · se muestran los primeros {data.rows.length}
        </p>
      )}
    </div>
  );
}

const MEDAL = ['text-lamp', 'text-pedregullo', 'text-cobre'];

const plural = (n: number, one: string, many: string) => `${formatInt(n)} ${n === 1 ? one : many}`;

/** Lo que va debajo del nombre en cada fila. */
function subLine(row: RankingRow, kind: RankingKind): string {
  switch (kind) {
    case 'dia':
      return `${formatInt(row.value)} pts`;
    case 'rachas':
      return `mejor: ${plural(row.best, 'día', 'días')}`;
    case 'ilimitado':
      return `${plural(row.rounds, 'partida', 'partidas')} · en total ${meters(row.best)}`;
    default: {
      const parts: string[] = [];
      if (row.days) parts.push(plural(row.days, 'día', 'días'));
      if (row.rounds) parts.push(`${plural(row.rounds, 'partida', 'partidas')} ∞`);
      parts.push(`mejor ${meters(row.best)}`);
      return parts.join(' · ');
    }
  }
}

function Row({ row, kind }: { row: RankingRow; kind: RankingKind }) {
  const main = kind === 'rachas' ? plural(row.value, 'día', 'días') : meters(row.value);
  const sub = subLine(row, kind);
  return (
    <li
      aria-current={row.me ? 'true' : undefined}
      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
        row.me ? 'border-lamp/70 bg-lamp/10' : 'border-seam/70 bg-black/25'
      }`}
    >
      <span
        className={`w-9 shrink-0 text-center font-display text-lg tabular ${row.rank <= 3 ? MEDAL[row.rank - 1] : 'text-dust'}`}
      >
        {row.rank}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold text-bone">
          {row.username}
          {row.me && <span className="ml-1.5 text-xs font-semibold text-lamp">(vos)</span>}
        </span>
        <span className="block text-xs text-dust">{sub}</span>
      </span>
      <span className="shrink-0 text-right font-display text-lg text-bone tabular">{main}</span>
    </li>
  );
}

function JoinCard() {
  return (
    <div className="mt-4 rounded-2xl border border-lamp/50 bg-lamp/10 p-4">
      <p className="font-bold text-bone">¿Querés aparecer acá?</p>
      <p className="mt-1 text-sm text-dust">
        Creá tu cuenta de minero: solo nombre y contraseña. Si ya jugaste hoy, esa partida cuenta.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/cuenta?crear" className="btn-lamp px-4 py-2 text-sm">
          Crear cuenta
        </Link>
        <Link href="/cuenta" className="btn-ghost px-4 py-2 text-sm">
          Ya tengo cuenta
        </Link>
      </div>
    </div>
  );
}

function NotRankedYet({ kind, yesterday }: { kind: RankingKind; yesterday: boolean }) {
  if (kind === 'dia' && yesterday) return null;
  if (kind === 'ilimitado') {
    return (
      <p className="mt-4 rounded-xl border border-seam bg-black/30 p-3 text-sm text-dust">
        Todavía no apareces: jugá una partida del modo ilimitado y entrás.{' '}
        <Link href="/ilimitado" className="font-semibold text-lamp underline underline-offset-2">
          Ir al modo ilimitado
        </Link>
      </p>
    );
  }
  return (
    <p className="mt-4 rounded-xl border border-seam bg-black/30 p-3 text-sm text-dust">
      {kind === 'rachas'
        ? 'Terminá la excavación de hoy para arrancar tu racha.'
        : kind === 'dia'
          ? 'Todavía no apareces: terminá la excavación de hoy y entrás.'
          : 'Todavía no apareces: terminá la excavación de hoy (o una partida ilimitada) y entrás.'}{' '}
      <Link href="/" className="font-semibold text-lamp underline underline-offset-2">
        Ir a cavar
      </Link>
    </p>
  );
}
