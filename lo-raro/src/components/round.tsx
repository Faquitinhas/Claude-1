'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RULES } from '@/config';
import type { PracticeAnswerPayload, ResultItem } from '@/lib/api-types';
import { resultSound } from '@/lib/client/sound';
import { pointsToMeters } from '@/lib/levels';
import { digMs } from './MineScene';
import { FeedbackCard, QuestionView, type AttemptOutcome } from './play';

/**
 * Una ronda de 7 preguntas con el reloj en el cliente (práctica y modo ilimitado).
 * El servidor corrige cada intento; acá solo se lleva la cuenta de lo que va saliendo.
 */
export interface RoundQuestion {
  index: number;
  prompt: string;
  category: string;
}

type Step = { kind: 'question'; index: number; deadline: number } | { kind: 'feedback'; result: ResultItem };

export type SendAttempt = (
  index: number,
  text: string,
  opts: { final?: boolean; pass?: boolean },
) => Promise<PracticeAnswerPayload>;

const LIMIT_MS = RULES.secondsPerQuestion * 1000;

export function useRound(send: SendAttempt, onError: (err: Error) => void) {
  const [step, setStep] = useState<Step | null>(null);
  const [items, setItems] = useState<ResultItem[]>([]);
  const [digging, setDigging] = useState(false);
  const digTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (digTimer.current) clearTimeout(digTimer.current);
    },
    [],
  );

  const ask = useCallback((index: number) => {
    setStep({ kind: 'question', index, deadline: performance.now() + LIMIT_MS });
  }, []);

  const start = useCallback(() => {
    setItems([]);
    ask(0);
  }, [ask]);

  const stop = useCallback(() => setStep(null), []);

  const attempt = useCallback(
    async (index: number, text: string, opts: { final?: boolean; pass?: boolean } = {}): Promise<AttemptOutcome> => {
      try {
        const r = await send(index, text, opts);
        if (r.type === 'retry') return r;
        const { result } = r;
        setItems((prev) => [...prev.filter((p) => p.index !== index), result].sort((a, b) => a.index - b.index));
        if (result.points > 0) {
          setDigging(true);
          if (digTimer.current) clearTimeout(digTimer.current);
          digTimer.current = setTimeout(() => setDigging(false), digMs(pointsToMeters(result.points)) + 100);
        }
        resultSound(result);
        setStep({ kind: 'feedback', result });
      } catch (err) {
        setStep(null);
        onError(err as Error);
      }
      return { type: 'closed' };
    },
    [send, onError],
  );

  const score = items.reduce((acc, i) => acc + i.points, 0);
  return { step, items, score, depth: pointsToMeters(score), digging, start, ask, stop, attempt };
}

export type Round = ReturnType<typeof useRound>;

/** Pregunta o devolución de la ronda en curso. */
export function RoundStage({
  round,
  questions,
  note,
  estimateNote,
  onFinish,
}: {
  round: Round;
  questions: RoundQuestion[];
  note?: string;
  estimateNote?: string;
  onFinish: () => void;
}) {
  const { step } = round;
  const total = questions.length;
  if (!step) return null;
  if (step.kind === 'question') {
    const q = questions[step.index];
    const levels = Array.from({ length: total }, (_, i) => round.items.find((it) => it.index === i)?.level ?? null);
    return (
      <QuestionView
        key={step.index}
        index={step.index}
        total={total}
        category={q.category}
        prompt={q.prompt}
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
      onNext={() => {
        if (last) {
          round.stop();
          onFinish();
        } else round.ask(step.result.index + 1);
      }}
      note={note}
      estimateNote={estimateNote}
    />
  );
}
