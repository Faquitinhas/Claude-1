'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GAME, RULES } from '@/config';
import type { PracticeAnswerPayload, PracticeDay, PracticeSetPayload, ResultItem } from '@/lib/api-types';
import { api } from '@/lib/client/api';
import { resultSound, sfx } from '@/lib/client/sound';
import { pointsToMeters } from '@/lib/levels';
import { formatDayLong, formatDayShort } from '@/lib/time';
import { CountUp } from './bits';
import { MineScene } from './MineScene';
import { FeedbackCard, QuestionView, type AttemptOutcome } from './play';
import { ResultsView } from './ResultsView';
import { SiteHeader } from './SiteHeader';

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'intro' }
  | { kind: 'question'; index: number; deadline: number }
  | { kind: 'feedback'; result: ResultItem }
  | { kind: 'results' };

const LIMIT_MS = RULES.secondsPerQuestion * 1000;

/** Modo práctica: mismas preguntas de un día anterior, sin guardar nada. */
export function PracticeGame({ day }: { day: string }) {
  const [set, setSet] = useState<PracticeSetPayload | null>(null);
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [items, setItems] = useState<ResultItem[]>([]);
  const [digging, setDigging] = useState(false);
  const digTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    api<PracticeSetPayload>(`/api/practice/${encodeURIComponent(day)}`)
      .then((s) => {
        setSet(s);
        setView({ kind: 'intro' });
      })
      .catch((err: Error) => setView({ kind: 'error', message: err.message }));
    return () => {
      if (digTimer.current) clearTimeout(digTimer.current);
    };
  }, [day]);

  const ask = useCallback((index: number) => {
    setView({ kind: 'question', index, deadline: performance.now() + LIMIT_MS });
  }, []);

  const attempt = useCallback(
    async (index: number, text: string, opts: { final?: boolean; pass?: boolean } = {}): Promise<AttemptOutcome> => {
      try {
        const r = await api<PracticeAnswerPayload>(`/api/practice/${encodeURIComponent(day)}`, {
          method: 'POST',
          body: { index, answer: text, ...opts },
        });
        if (r.type === 'retry') return r;
        const { result } = r;
        setItems((prev) => [...prev.filter((p) => p.index !== index), result].sort((a, b) => a.index - b.index));
        if (result.points > 0) {
          setDigging(true);
          if (digTimer.current) clearTimeout(digTimer.current);
          digTimer.current = setTimeout(() => setDigging(false), 1700);
        }
        resultSound(result);
        setView({ kind: 'feedback', result });
      } catch (err) {
        setView({ kind: 'error', message: (err as Error).message });
      }
      return { type: 'closed' };
    },
    [day],
  );

  const score = items.reduce((acc, i) => acc + i.points, 0);
  const depth = pointsToMeters(score);
  const total = set?.questions.length ?? RULES.questionsPerDay;
  const levels = Array.from({ length: total }, (_, i) => items.find((it) => it.index === i)?.level ?? null);
  const inGame = view.kind === 'question' || view.kind === 'feedback';

  return (
    <>
      <MineScene depth={depth} digging={digging} />
      <SiteHeader
        compact={inGame}
        right={
          inGame ? (
            <div className="panel flex items-baseline gap-1.5 rounded-xl px-3 py-1.5">
              <span className="chip mr-1 bg-cuarzo/15 text-cuarzo">práctica</span>
              <CountUp value={depth} className="font-display text-xl text-lamp tabular" />
              <span className="font-display text-sm text-dust">m</span>
            </div>
          ) : undefined
        }
      />
      <main className="mx-auto w-full max-w-xl px-4 pb-10">
        <div className="h-[calc(27vh-3.5rem)]" />

        {view.kind === 'loading' && (
          <section className="panel rounded-3xl p-8 text-center">
            <p className="font-display text-lg text-dust">Buscando ese día en el archivo…</p>
          </section>
        )}

        {view.kind === 'error' && (
          <section className="panel rounded-3xl p-6 text-center" role="alert">
            <p className="font-display text-xl text-bone">No se pudo</p>
            <p className="mt-2 text-dust">{view.message}</p>
            <Link href="/practica" className="btn-lamp mt-5">
              Elegir otro día
            </Link>
          </section>
        )}

        {view.kind === 'intro' && set && (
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
            <button type="button" className="btn-lamp mt-6 w-full" onClick={() => ask(0)}>
              Arrancar práctica ⛏️
            </button>
          </section>
        )}

        {view.kind === 'question' && set && (
          <QuestionView
            key={view.index}
            index={view.index}
            total={total}
            category={set.questions[view.index].category}
            prompt={set.questions[view.index].prompt}
            deadline={view.deadline}
            limitMs={LIMIT_MS}
            levels={levels}
            onAttempt={(text, opts) => attempt(view.index, text, opts)}
          />
        )}

        {view.kind === 'feedback' && (
          <FeedbackCard
            key={view.result.index}
            result={view.result}
            nextLabel={view.result.index + 1 >= total ? 'Ver el resultado' : 'Siguiente pregunta ⛏️'}
            onNext={() => {
              if (view.result.index + 1 >= total) {
                setView({ kind: 'results' });
                sfx.fanfare(score);
                window.scrollTo({ top: 0 });
              } else ask(view.result.index + 1);
            }}
            note="Práctica: la rareza sale de las respuestas de ese día."
          />
        )}

        {view.kind === 'results' && set && (
          <>
            <ResultsView day={set.day} dayNumber={set.dayNumber} score={score} items={items} practice />
            <div className="flex justify-center pb-6">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setItems([]);
                  setView({ kind: 'intro' });
                }}
              >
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
