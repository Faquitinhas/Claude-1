'use client';

import Link from 'next/link';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { GAME, RULES } from '@/config';
import type {
  AnswerPayload,
  AnswerResult,
  NextPayload,
  QuestionPayload,
  ResultsPayload,
  TodayPayload,
} from '@/lib/api-types';
import { api, ApiError } from '@/lib/client/api';
import { resultSound, sfx } from '@/lib/client/sound';
import { diveMsForMeters, levelDiveMs } from '@/lib/dive';
import { formatInt } from '@/lib/format';
import { pointsToMeters } from '@/lib/levels';
import { liveStreak, loadStreak, recordPlayed, saveStreak } from '@/lib/streak';
import { formatDayLong } from '@/lib/time';
import { CountUp } from './bits';
import { LevelLegend } from './LevelLegend';
import { MineScene } from './MineScene';
import { FeedbackCard, QuestionView, type AttemptOutcome } from './play';
import { ResultsView } from './ResultsView';
import { SiteHeader } from './SiteHeader';

type AttemptOpts = { final?: boolean; pass?: boolean };
type Retry =
  | { kind: 'today' }
  | { kind: 'next' }
  | { kind: 'answer'; index: number; text: string; opts: AttemptOpts }
  | { kind: 'results' };

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: string; retry: Retry }
  | { kind: 'intro' }
  | { kind: 'resume' }
  | { kind: 'question'; q: QuestionPayload; deadline: number }
  | { kind: 'feedback'; result: AnswerResult; finished: boolean }
  | { kind: 'results'; results: ResultsPayload };

type Streak = { current: number; best: number };

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Algo se trancó. Probá de nuevo.';
}

/** ¿Vale la pena reintentar lo mismo? (sin conexión, servidor caído o rate limit) */
function transient(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 0 || err.status >= 500 || err.status === 429);
}

function levelsFrom(answered: AnswerResult[], total: number): (number | null)[] {
  const out: (number | null)[] = Array.from({ length: total }, () => null);
  for (const a of answered) out[a.index] = a.level;
  return out;
}

export function GameApp() {
  const [today, setToday] = useState<TodayPayload | null>(null);
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [score, setScore] = useState(0);
  const [levels, setLevels] = useState<(number | null)[]>([]);
  const [busy, setBusy] = useState(false);
  const [digging, setDigging] = useState(false);
  const [streak, setStreak] = useState<Streak | null>(null);
  const digTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function dig(level: number) {
    if (level <= 0) return;
    setDigging(true);
    if (digTimer.current) clearTimeout(digTimer.current);
    digTimer.current = setTimeout(() => setDigging(false), levelDiveMs(level) + 100);
  }

  function fail(err: unknown, retry: Retry) {
    // Si no es un problema pasajero, lo más seguro es recargar el estado desde el servidor.
    setView({ kind: 'error', message: errorText(err), retry: transient(err) ? retry : { kind: 'today' } });
  }

  function showResults(res: ResultsPayload) {
    const updated = recordPlayed(loadStreak(), res.day, res.score);
    saveStreak(updated);
    setStreak({ current: liveStreak(updated, res.day), best: updated.best });
    setScore(res.score);
    setLevels(res.items.map((i) => i.level));
    setView({ kind: 'results', results: res });
    window.scrollTo({ top: 0 });
  }

  function applyToday(t: TodayPayload) {
    setToday(t);
    setScore(t.score);
    setLevels(levelsFrom(t.answered, t.totalQuestions));
    const s = loadStreak();
    setStreak({ current: liveStreak(s, t.day), best: s.best });
    if (t.status === 'finished' && t.results) showResults(t.results);
    else setView({ kind: t.status === 'playing' ? 'resume' : 'intro' });
  }

  function todayFailed(err: unknown) {
    setView({ kind: 'error', message: errorText(err), retry: { kind: 'today' } });
  }

  function loadToday() {
    return api<TodayPayload>('/api/today').then(applyToday, todayFailed);
  }

  async function finish() {
    setBusy(true);
    try {
      const res = await api<ResultsPayload>('/api/play/results');
      showResults(res);
      sfx.fanfare(res.score);
    } catch (err) {
      fail(err, { kind: 'results' });
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    setBusy(true);
    try {
      const r = await api<NextPayload>('/api/play/next', { method: 'POST' });
      setScore(r.score);
      if (r.type === 'question') {
        setView({ kind: 'question', q: r.question, deadline: performance.now() + r.question.remainingMs });
      } else if (r.type === 'expired') {
        setLevels((l) => l.map((v, i) => (i === r.result.index ? 0 : v)));
        sfx.boom();
        setView({ kind: 'feedback', result: r.result, finished: r.finished });
      } else {
        await finish();
      }
    } catch (err) {
      fail(err, { kind: 'next' });
    } finally {
      setBusy(false);
    }
  }

  /** Un intento: si no se acepta, la pregunta sigue (lo maneja QuestionView). */
  async function attempt(index: number, text: string, opts: AttemptOpts = {}): Promise<AttemptOutcome> {
    try {
      const r = await api<AnswerPayload>('/api/play/answer', { method: 'POST', body: { index, answer: text, ...opts } });
      setScore(r.score);
      if (r.type === 'retry') return r;
      setLevels((l) => l.map((v, i) => (i === index ? r.result.level : v)));
      dig(r.result.level);
      resultSound(r.result);
      setView({ kind: 'feedback', result: r.result, finished: r.finished });
    } catch (err) {
      fail(err, { kind: 'answer', index, text, opts });
    }
    return { type: 'closed' };
  }

  function retry(r: Retry) {
    setView({ kind: 'loading' });
    if (r.kind === 'today') void loadToday();
    else if (r.kind === 'next') void next();
    else if (r.kind === 'results') void finish();
    // Si el intento no cerraba la pregunta, se vuelve a ella con el tiempo que le quede.
    else void attempt(r.index, r.text, r.opts).then((o) => (o.type === 'retry' ? next() : undefined));
  }

  const onToday = useEffectEvent((t: TodayPayload) => applyToday(t));
  const onTodayError = useEffectEvent((err: unknown) => todayFailed(err));
  useEffect(() => {
    api<TodayPayload>('/api/today').then(
      (t) => onToday(t),
      (err) => onTodayError(err),
    );
    return () => {
      if (digTimer.current) clearTimeout(digTimer.current);
    };
  }, []);

  const inGame = view.kind === 'question' || view.kind === 'feedback';
  const depth = pointsToMeters(score);
  const total = today?.totalQuestions ?? RULES.questionsPerDay;
  const answeredCount = levels.filter((l) => l !== null).length;

  return (
    <>
      <MineScene levels={levels} digging={digging} />
      <SiteHeader
        compact={inGame}
        right={
          inGame ? (
            <div className="panel flex items-baseline gap-1.5 rounded-xl px-3 py-1.5" aria-label="Profundidad">
              <span aria-hidden="true">⛏️</span>
              <CountUp value={depth} duration={diveMsForMeters} className="font-display text-xl text-lamp tabular" />
              <span className="font-display text-sm text-dust">m</span>
            </div>
          ) : undefined
        }
      />
      <main className="mx-auto w-full max-w-xl px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <div className={view.kind === 'results' ? 'h-[calc(30vh-3.5rem)]' : 'h-[calc(27vh-3.5rem)]'} />

        {view.kind === 'loading' && (
          <section className="panel rounded-3xl p-8 text-center">
            <p className="inline-block animate-shake text-3xl" aria-hidden="true">
              ⛏️
            </p>
            <p className="mt-2 font-display text-lg text-dust">Bajando el ascensor…</p>
          </section>
        )}

        {view.kind === 'error' && (
          <section className="panel rounded-3xl p-6 text-center" role="alert">
            <p className="text-3xl" aria-hidden="true">
              🪨
            </p>
            <p className="mt-2 font-display text-xl text-bone">Derrumbe en el túnel</p>
            <p className="mt-2 text-dust">{view.message}</p>
            <button type="button" className="btn-lamp mt-5" onClick={() => retry(view.retry)}>
              Reintentar
            </button>
          </section>
        )}

        {view.kind === 'intro' && today && (
          <section className="panel animate-rise rounded-3xl p-6 text-center sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-dust">
              {GAME.roundLabel} #{today.dayNumber} · {formatDayLong(today.day)}
            </p>
            <h1 className="mt-3 text-balance font-display text-4xl leading-[1.05] text-bone emboss sm:text-5xl">
              ¿Hasta dónde bajás hoy?
            </h1>
            <p className="mx-auto mt-4 max-w-md text-balance text-[17px] leading-snug text-dust">
              {today.totalQuestions} preguntas abiertas, {today.secondsPerQuestion} segundos cada una, y cada error te
              quema {RULES.missPenaltySec}. Lo obvio casi no suma: <b className="text-bone">cuanto menos gente la diga, más
              hondo cavás</b>, y lo rarísimo te manda en caída libre.
            </p>
            <div className="mt-5">
              <LevelLegend compact />
            </div>
            <button type="button" className="btn-lamp mt-6 w-full text-lg" onClick={() => void next()} disabled={busy}>
              {busy ? 'Prendiendo la lámpara…' : 'Bajar a la mina ⛏️'}
            </button>
            {streak && streak.current > 0 && (
              <p className="mt-4 text-sm font-semibold text-lamp">🔥 Venís con una racha de {streak.current} {streak.current === 1 ? 'día' : 'días'}. ¡No la cortes!</p>
            )}
            <p className="mt-4 text-xs leading-relaxed text-ash">
              Una excavación por día, las mismas preguntas para todos. Se renueva a las 00:00 de Montevideo.{' '}
              <Link href="/como-se-juega" className="underline underline-offset-2 hover:text-bone">
                Reglas completas
              </Link>
            </p>
          </section>
        )}

        {view.kind === 'resume' && today && (
          <section className="panel animate-rise rounded-3xl p-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-dust">
              {GAME.roundLabel} #{today.dayNumber}
            </p>
            <h1 className="mt-2 font-display text-3xl text-bone">Dejaste la excavación a medias</h1>
            <p className="mt-3 text-dust">
              Vas {answeredCount} de {total}, a <b className="text-lamp">{formatInt(depth)} m</b>. Ojo: si tenías una
              pregunta abierta, su mecha siguió corriendo.
            </p>
            <button type="button" className="btn-lamp mt-5 w-full" onClick={() => void next()} disabled={busy}>
              {busy ? 'Un segundo…' : 'Seguir cavando'}
            </button>
          </section>
        )}

        {view.kind === 'question' && (
          <QuestionView
            key={view.q.index}
            index={view.q.index}
            total={view.q.total}
            category={view.q.category}
            prompt={view.q.prompt}
            deadline={view.deadline}
            limitMs={view.q.timeLimitMs}
            levels={levels}
            onAttempt={(text, opts) => attempt(view.q.index, text, opts)}
          />
        )}

        {view.kind === 'feedback' && (
          <FeedbackCard
            key={view.result.index}
            result={view.result}
            busy={busy}
            nextLabel={view.finished ? 'Ver hasta dónde llegué' : 'Siguiente pregunta ⛏️'}
            onNext={() => void (view.finished ? finish() : next())}
          />
        )}

        {view.kind === 'results' && (
          <ResultsView
            day={view.results.day}
            dayNumber={view.results.dayNumber}
            score={view.results.score}
            items={view.results.items}
            summary={view.results.summary}
            nextDayAt={today?.nextDayAt}
            streak={streak}
          />
        )}
      </main>
    </>
  );
}
