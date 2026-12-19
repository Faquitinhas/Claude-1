'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GAME, RULES } from '@/config';
import type { PracticeAnswerPayload, PracticeDay, PracticeSetPayload } from '@/lib/api-types';
import { api } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { diveMsForMeters } from '@/lib/dive';
import { formatDayLong, formatDayShort } from '@/lib/time';
import { CountUp } from './bits';
import { MineScene } from './MineScene';
import { ResultsView } from './ResultsView';
import { RoundStage, serveFromList, useRound, type SendAttempt } from './round';
import { SiteHeader } from './SiteHeader';

type Phase =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'intro' }
  | { kind: 'playing' }
  | { kind: 'results' };

/** Modo práctica: mismas preguntas de un día anterior, sin guardar nada. */
export function PracticeGame({ day }: { day: string }) {
  const [set, setSet] = useState<PracticeSetPayload | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });

  useEffect(() => {
    api<PracticeSetPayload>(`/api/practice/${encodeURIComponent(day)}`)
      .then((s) => {
        setSet(s);
        setPhase({ kind: 'intro' });
      })
      .catch((err: Error) => setPhase({ kind: 'error', message: err.message }));
  }, [day]);

  const send = useCallback<SendAttempt>(
    (index, text, opts) =>
      api<PracticeAnswerPayload>(`/api/practice/${encodeURIComponent(day)}`, {
        method: 'POST',
        body: { index, answer: text, ...opts },
      }),
    [day],
  );
  const onError = useCallback((err: Error) => setPhase({ kind: 'error', message: err.message }), []);
  const serve = useMemo(() => serveFromList(set?.questions ?? []), [set]);
  const round = useRound(send, onError, serve);
  const inGame = phase.kind === 'playing';

  return (
    <>
      <MineScene levels={round.levels} digging={round.digging} />
      <SiteHeader
        compact={inGame}
        right={
          inGame ? (
            <div className="panel flex items-baseline gap-1.5 rounded-xl px-3 py-1.5">
              <span className="chip mr-1 bg-cuarzo/15 text-cuarzo">práctica</span>
              <CountUp value={round.depth} duration={diveMsForMeters} className="font-display text-xl text-lamp tabular" />
              <span className="font-display text-sm text-dust">m</span>
            </div>
          ) : undefined
        }
      />
      <main className="mx-auto w-full max-w-xl px-4 pb-10">
        <div className="h-[calc(27vh-3.5rem)]" />

        {phase.kind === 'loading' && (
          <section className="panel rounded-3xl p-8 text-center">
            <p className="font-display text-lg text-dust">Buscando ese día en el archivo…</p>
          </section>
        )}

        {phase.kind === 'error' && (
          <section className="panel rounded-3xl p-6 text-center" role="alert">
            <p className="font-display text-xl text-bone">No se pudo</p>
            <p className="mt-2 text-dust">{phase.message}</p>
            <Link href="/practica" className="btn-lamp mt-5">
              Elegir otro día
            </Link>
          </section>
        )}

        {phase.kind === 'intro' && set && (
          <section className="panel animate-rise rounded-3xl p-6 text-center">
            <p className="chip bg-cuarzo/15 text-cuarzo">Modo práctica</p>
            <h1 className="mt-3 font-display text-3xl text-bone">
              {GAME.roundLabel} #{set.dayNumber}
            </h1>
            <p className="mt-1 text-dust">{formatDayLong(set.day)}</p>
            <p className="mx-auto mt-4 max-w-sm text-balance text-dust">
              Las mismas {set.questions.length} preguntas de ese día, con la misma mecha de {RULES.secondsPerQuestion}{' '}
              segundos. La rareza se calcula con lo que respondió la gente ese día. No se guarda nada.
            </p>
            <button
              type="button"
              className="btn-lamp mt-6 w-full"
              onClick={() => {
                round.start();
                setPhase({ kind: 'playing' });
              }}
            >
              Arrancar práctica ⛏️
            </button>
          </section>
        )}

        {phase.kind === 'playing' && set && (
          <RoundStage
            round={round}
            total={set.questions.length}
            note="Práctica: la rareza sale de las respuestas de ese día."
            onFinish={() => {
              setPhase({ kind: 'results' });
              sfx.fanfare(round.score);
              window.scrollTo({ top: 0 });
            }}
          />
        )}

        {phase.kind === 'results' && set && (
          <>
            <ResultsView day={set.day} dayNumber={set.dayNumber} score={round.score} items={round.items} practice />
            <div className="flex justify-center pb-6">
              <button type="button" className="btn-ghost" onClick={() => setPhase({ kind: 'intro' })}>
                🔁 Repetir este día
              </button>
            </div>
          </>
        )}
      </main>
    </>
  );
}

/** Lista de días anteriores para practicar. */
export function PracticeList() {
  const [days, setDays] = useState<PracticeDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ days: PracticeDay[] }>('/api/practice')
      .then((r) => setDays(r.days))
      .catch((err: Error) => setError(err.message));
  }, []);

  if (error) return <p className="text-center text-dust">{error}</p>;
  if (!days) return <p className="text-center text-dust">Cargando el archivo de excavaciones…</p>;
  if (days.length === 0) {
    return (
      <div className="rounded-2xl border border-seam bg-black/30 p-6 text-center">
        <p className="font-display text-lg text-bone">Todavía no hay días anteriores</p>
        <p className="mt-2 text-dust">
          Hoy es la primera excavación. Mañana vas a poder practicar con la de hoy.{' '}
          <Link href="/" className="text-lamp underline underline-offset-2">
            Ir a jugar
          </Link>
        </p>
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {days.map((d) => (
        <li key={d.day}>
          <Link
            href={`/practica/${d.day}`}
            className="block rounded-2xl border border-seam bg-black/35 p-4 transition hover:border-lamp/60 hover:bg-black/50"
          >
            <span className="block font-display text-2xl text-lamp">#{d.dayNumber}</span>
            <span className="block text-sm text-dust">{formatDayShort(d.day)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
