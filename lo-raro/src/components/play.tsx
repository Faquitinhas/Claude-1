'use client';

import { useEffect, useRef, useState } from 'react';
import { RULES } from '@/config';
import type { AnswerResult } from '@/lib/api-types';
import { categoryEmoji } from '@/lib/categories';
import { formatInt, formatShare } from '@/lib/format';
import { levelById, pointsToMeters } from '@/lib/levels';
import { normalize } from '@/lib/normalize';
import { CoreStrip } from './bits';
import { FuseTimer } from './FuseTimer';
import { LevelIcon } from './LevelIcon';

export function QuestionHeading({
  index,
  total,
  category,
  prompt,
}: {
  index: number;
  total: number;
  category: string;
  prompt: string;
}) {
  return (
    <div>
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-dust">
        <span className="font-display text-sm tracking-normal text-lamp">
          {index + 1}/{total}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <span aria-hidden="true">{categoryEmoji(category)}</span> {category}
        </span>
      </p>
      <h2 className="mt-2 text-balance text-[1.7rem] leading-[1.15] font-extrabold text-bone sm:text-3xl">{prompt}</h2>
    </div>
  );
}

/** Pregunta en juego: enunciado, mecha y campo de respuesta. */
export function QuestionView({
  index,
  total,
  category,
  prompt,
  deadline,
  limitMs,
  levels,
  busy,
  onSubmit,
}: {
  index: number;
  total: number;
  category: string;
  prompt: string;
  deadline: number;
  limitMs: number;
  levels: (number | null)[];
  busy: boolean;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  function send(value: string) {
    if (sent) return;
    setSent(true);
    onSubmit(value);
  }

  return (
    <section className="panel animate-rise rounded-3xl p-5 sm:p-6" aria-labelledby="pregunta">
      <div className="mb-4 flex items-center justify-between">
        <CoreStrip levels={levels} current={index} total={total} />
      </div>
      <div id="pregunta">
        <QuestionHeading index={index} total={total} category={category} prompt={prompt} />
      </div>

      <div className="mt-5">
        <FuseTimer deadline={deadline} limitMs={limitMs} stopped={sent} onExpire={() => send(text)} />
      </div>

      <form
        className="mt-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send(text);
        }}
      >
        <label htmlFor="respuesta" className="sr-only">
          Tu respuesta
        </label>
        <input
          ref={inputRef}
          id="respuesta"
          name="respuesta"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={sent}
          maxLength={RULES.maxAnswerLength}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          placeholder="Escribí algo raro…"
          className="min-w-0 flex-1 rounded-2xl border-2 border-seam bg-black/45 px-4 py-3.5 text-xl font-semibold text-bone placeholder:text-ash focus:border-lamp focus:outline-none disabled:opacity-60"
        />
        <button type="submit" className="btn-lamp shrink-0 px-4" disabled={sent || busy || !text.trim()} aria-label="Cavar">
          {sent ? (
            <span className="inline-block animate-shake" aria-hidden="true">
              ⛏️
            </span>
          ) : (
            <>
              <span aria-hidden="true">⛏️</span>
              <span className="hidden sm:inline">Cavar</span>
            </>
          )}
        </button>
      </form>
      <p className="mt-3 text-center text-xs text-ash">
        {sent ? 'Cavando…' : 'Cuanto menos gente la diga, más hondo bajás.'}
      </p>
    </section>
  );
}

function sameWords(a: string, b: string) {
  return normalize(a) === normalize(b);
}

/** Lo que pasó con tu respuesta, pintado del color del nivel. */
/** "16 %" → "~16 %"; "< 0,1 %" queda igual. */
const approx = (pct: string) => (pct.startsWith('<') ? pct : `~${pct}`);

export function FeedbackCard({
  result,
  nextLabel,
  onNext,
  busy = false,
  note,
}: {
  result: AnswerResult;
  nextLabel: string;
  onNext: () => void;
  busy?: boolean;
  note?: string;
}) {
  const info = levelById(result.level);
  const btnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btnRef.current?.focus({ preventScroll: true });
  }, []);

  let headline: string;
  let detail: string | null = null;
  if (result.valid && result.answerText) {
    headline = result.answerText;
    if (!sameWords(result.raw, result.answerText)) detail = `Escribiste «${result.raw}» y te la tomamos.`;
  } else if (result.timedOut && !result.raw) {
    headline = '¡Pum! Se apagó la mecha';
    detail = 'No llegaste a mandar nada.';
  } else if (result.timedOut) {
    headline = 'Llegó tarde';
    detail = `«${result.raw}» llegó cuando la mecha ya había explotado.`;
  } else {
    headline = `«${result.raw}»`;
    detail = 'Esa no está en la lista de respuestas válidas.';
  }

  return (
    <section
      className="panel animate-rise rounded-3xl p-5 sm:p-6"
      style={{
        borderColor: `color-mix(in oklab, ${info.color} 65%, transparent)`,
        boxShadow: `0 0 0 1px color-mix(in oklab, ${info.color} 30%, transparent) inset, 0 20px 60px -20px color-mix(in oklab, ${info.color} 55%, transparent)`,
      }}
      aria-live="polite"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-dust">
        {result.index + 1}. {result.prompt}
      </p>
      <div className="mt-4 flex items-center gap-4">
        <div
          className="animate-pop grid h-20 w-20 shrink-0 place-items-center rounded-2xl"
          style={{ background: `radial-gradient(circle at 50% 40%, color-mix(in oklab, ${info.color} 40%, transparent), transparent 70%)` }}
        >
          <LevelIcon level={info.id} size={64} />
        </div>
        <div className="min-w-0">
          <p
            className={`font-display leading-[0.95] ${info.name.length > 9 ? 'text-[26px]' : 'text-3xl'}`}
            style={{ color: info.id ? info.color : '#a49a90' }}
          >
            {info.name}
          </p>
          <p className="mt-1.5 font-display text-lg text-bone tabular">
            +{result.points} pts <span className="text-dust">· +{formatInt(pointsToMeters(result.points))} m</span>
          </p>
        </div>
      </div>

      <p className="mt-4 break-words text-xl font-bold text-bone">{headline}</p>
      {detail && <p className="mt-1 text-sm text-dust">{detail}</p>}
      <p className="mt-2 text-sm text-dust">
        {result.valid && result.share !== null && result.estimated ? (
          <>
            Rareza estimada: <b className="text-bone">{approx(formatShare(result.share))}</b> (todavía jugó poca gente
            hoy). {info.blurb}
          </>
        ) : result.valid && result.share !== null ? (
          <>
            Rareza: la dio el <b className="text-bone">{formatShare(result.share)}</b> de los mineros. {info.blurb}
          </>
        ) : (
          info.blurb
        )}
      </p>
      {note && <p className="mt-2 text-xs text-ash">{note}</p>}

      <button ref={btnRef} type="button" className="btn-lamp mt-5 w-full" onClick={onNext} disabled={busy}>
        {busy ? 'Un segundo…' : nextLabel}
      </button>
    </section>
  );
}
