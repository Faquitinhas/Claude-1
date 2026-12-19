'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RULES } from '@/config';
import type { PracticeAnswerPayload, ResultItem } from '@/lib/api-types';
import { resultSound } from '@/lib/client/sound';
import { levelDiveMs } from '@/lib/dive';
import { pointsToMeters } from '@/lib/levels';
import { FeedbackCard, QuestionView, type AttemptOutcome } from './play';

/**
 * Una ronda de 7 preguntas (práctica y modo ilimitado). El servidor corrige cada
 * intento; acá solo se lleva la cuenta de lo que va saliendo.
 *
 * Cada pregunta se pide con `serve`: en el modo ilimitado la sirve el servidor
 * (que lleva el reloj de verdad y dice cuánta mecha queda); en la práctica sale
 * de la lista del día, con la mecha entera.
 */
export interface RoundQuestion {
  index: number;
  prompt: string;
  category: string;
}

/** Lo que devuelve `serve`: la pregunta, o que se le pasó el tiempo, o que ya terminó. */
export type Served =
  | { type: 'question'; index: number; prompt: string; category: string; remainingMs: number }
  | { type: 'expired'; result: ResultItem }
  | { type: 'finished' };

export type ServeQuestion = (index: number) => Promise<Served>;

type Step =
  | { kind: 'question'; index: number; prompt: string; category: string; deadline: number }
  | { kind: 'feedback'; result: ResultItem };

export type SendAttempt = (
  index: number,
  text: string,
  opts: { final?: boolean; pass?: boolean },
) => Promise<PracticeAnswerPayload>;

const LIMIT_MS = RULES.secondsPerQuestion * 1000;

/** `serve` para una lista conocida de antemano (práctica): mecha entera, reloj del cliente. */
export function serveFromList(questions: RoundQuestion[]): ServeQuestion {
  return async (index) => {
    const q = questions[index];
    if (!q) return { type: 'finished' };
    return { type: 'question', index, prompt: q.prompt, category: q.category, remainingMs: LIMIT_MS };
  };
}

export function useRound(send: SendAttempt, onError: (err: Error) => void, serve: ServeQuestion) {
  const [step, setStep] = useState<Step | null>(null);
  const [items, setItems] = useState<ResultItem[]>([]);
  const [digging, setDigging] = useState(false);
  const [serving, setServing] = useState(false);
  const digTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (digTimer.current) clearTimeout(digTimer.current);
    },
    [],
  );

  const closeWith = useCallback((result: ResultItem) => {
    setItems((prev) => [...prev.filter((p) => p.index !== result.index), result].sort((a, b) => a.index - b.index));
    if (result.points > 0) {
      setDigging(true);
      if (digTimer.current) clearTimeout(digTimer.current);
      digTimer.current = setTimeout(() => setDigging(false), levelDiveMs(result.level) + 100);
    }
    resultSound(result);
    setStep({ kind: 'feedback', result });
  }, []);

  const show = useCallback(
    (s: Served) => {
      if (s.type === 'question') {
        setStep({
          kind: 'question',
          index: s.index,
          prompt: s.prompt,
          category: s.category,
          deadline: performance.now() + s.remainingMs,
        });
      } else if (s.type === 'expired') {
        closeWith(s.result);
      } else {
        setStep(null);
        onError(new Error('Esta partida ya terminó. Empezá otra.'));
      }
    },
    [closeWith, onError],
  );

  const ask = useCallback(
    async (index: number) => {
      setServing(true);
      try {
        show(await serve(index));
      } catch (err) {
        setStep(null);
        onError(err as Error);
      } finally {
        setServing(false);
      }
    },
    [serve, show, onError],
  );

  /** Arranca la ronda. Si la primera pregunta ya vino servida (modo ilimitado), se muestra esa. */
  const start = useCallback(
    (first?: Served) => {
      setItems([]);
      if (first) show(first);
      else void ask(0);
    },
    [ask, show],
  );

  const stop = useCallback(() => setStep(null), []);

  const attempt = useCallback(
    async (index: number, text: string, opts: { final?: boolean; pass?: boolean } = {}): Promise<AttemptOutcome> => {
      try {
        const r = await send(index, text, opts);
        if (r.type === 'retry') return r;
        closeWith(r.result);
      } catch (err) {
        setStep(null);
        onError(err as Error);
      }
      return { type: 'closed' };
    },
    [send, onError, closeWith],
  );

  const score = items.reduce((acc, i) => acc + i.points, 0);
  const levels = items.map((i) => i.level);
  return { step, items, levels, score, depth: pointsToMeters(score), digging, serving, start, ask, stop, attempt };
}

export type Round = ReturnType<typeof useRound>;

/** Pregunta o devolución de la ronda en curso. */
export function RoundStage({
  round,
  total,
  note,
  estimateNote,
  onFinish,
}: {
  round: Round;
  total: number;
  note?: string;
  estimateNote?: string;
  onFinish: () => void;
}) {
  const { step } = round;
  if (!step) return null;
  if (step.kind === 'question') {
    const levels = Array.from({ length: total }, (_, i) => round.items.find((it) => it.index === i)?.level ?? null);
    return (
      <QuestionView
        key={step.index}
        index={step.index}
        total={total}
        category={step.category}
        prompt={step.prompt}
        deadline={step.deadline}
        limitMs={LIMIT_MS}
        levels={levels}
        onAttempt={(text, opts) => round.attempt(step.index, text, opts)}
      />
    );
  }
  const last = step.result.index + 1 >= total;
  return (
    <FeedbackCard
      key={step.result.index}
      result={step.result}
      nextLabel={last ? 'Ver el resultado' : 'Siguiente pregunta ⛏️'}
      busy={round.serving}
      onNext={() => {
        if (last) {
          round.stop();
          onFinish();
        } else void round.ask(step.result.index + 1);
      }}
      note={note}
      estimateNote={estimateNote}
    />
  );
}
