'use client';

import { useEffect, useRef, useState } from 'react';
import { RULES } from '@/config';
import type { AnswerResult } from '@/lib/api-types';
import { categoryEmoji } from '@/lib/categories';
import { formatInt, formatShare } from '@/lib/format';
import { levelById, pointsToMeters } from '@/lib/levels';
import { sfx } from '@/lib/client/sound';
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

/** Qué devuelve un intento: seguir probando (con o sin sugerencia) o pregunta cerrada. */
export type AttemptOutcome =
  | { type: 'retry'; raw: string; suggestion: string | null; penaltyMs: number }
  | { type: 'closed' };
export type AttemptFn = (text: string, opts?: { final?: boolean; pass?: boolean }) => Promise<AttemptOutcome>;

/**
 * Pregunta en juego: enunciado, mecha y campo de respuesta.
 *
 * Se puede probar varias veces mientras dure la mecha: si lo escrito no está en
 * la lista, se avisa y se queman unos segundos de mecha; si se parece a una
 * válida, se pregunta «¿Quisiste decir…?» (sin castigo).
 * Al apagarse la mecha se manda lo que haya escrito como último intento.
 */
export function QuestionView({
  index,
  total,
  category,
  prompt,
  deadline,
  limitMs,
  levels,
  onAttempt,
}: {
  index: number;
  total: number;
  category: string;
  prompt: string;
  deadline: number;
  limitMs: number;
  levels: (number | null)[];
  onAttempt: AttemptFn;
}) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [closing, setClosing] = useState(false);
  const [suggestion, setSuggestion] = useState<{ raw: string; text: string } | null>(null);
  const [tries, setTries] = useState<string[]>([]);
  const [lastMiss, setLastMiss] = useState<{ raw: string; n: number; penaltyMs: number } | null>(null);
  // La mecha se acorta con cada error (el servidor lleva la cuenta de verdad).
  const [fuseEnd, setFuseEnd] = useState(deadline);
  const inputRef = useRef<HTMLInputElement>(null);
  // Refs para que el fin de la mecha vea el estado de ahora (no el del render).
  const live = useRef({ text: '', pending: false, closing: false, expired: false });

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    sfx.question();
  }, []);

  function focusInput(select: boolean) {
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (select) el.select();
  }

  function close(value: string, opts: { final?: boolean; pass?: boolean }) {
    if (live.current.closing) return;
    live.current.closing = true;
    setClosing(true);
    setSuggestion(null);
    void onAttempt(value, opts);
  }

  async function attempt(value: string) {
    const v = value.trim();
    if (!v || live.current.pending || live.current.closing) return;
    live.current.pending = true;
    setPending(true);
    setSuggestion(null);
    const r = await onAttempt(v);
    live.current.pending = false;
    setPending(false);
    if (r.type === 'closed') {
      live.current.closing = true;
      setClosing(true);
      return;
    }
    // Se apagó la mecha mientras esperábamos: va lo que haya como último intento.
    if (live.current.expired) return close(live.current.text, { final: true });
    if (r.suggestion) {
      setSuggestion({ raw: r.raw, text: r.suggestion });
      sfx.suggest();
    } else {
      setTries((t) => [...t.filter((x) => x.toLowerCase() !== r.raw.toLowerCase()), r.raw].slice(-8));
      setLastMiss((m) => ({ raw: r.raw, n: (m?.n ?? 0) + 1, penaltyMs: r.penaltyMs }));
      if (r.penaltyMs > 0) setFuseEnd((end) => Math.max(performance.now(), end - r.penaltyMs));
      sfx.miss();
      focusInput(true);
      // Sacudón de «no» (sin volver a montar el campo, así no se cierra el teclado).
      inputRef.current?.animate(
        [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
        { duration: 380, easing: 'cubic-bezier(0.36, 0.07, 0.19, 0.97)' },
      );
    }
  }

  function rejectSuggestion() {
    if (!suggestion) return;
    setTries((t) => [...t.filter((x) => x !== suggestion.raw), suggestion.raw].slice(-8));
    setSuggestion(null);
    focusInput(true);
  }

  function onExpire() {
    live.current.expired = true;
    if (!live.current.pending) close(live.current.text, { final: true });
  }

  return (
    <section className="panel animate-rise rounded-3xl p-5 sm:p-6" aria-labelledby="pregunta">
      <div className="mb-4 flex items-center justify-between">
        <CoreStrip levels={levels} current={index} total={total} />
      </div>
      <div id="pregunta">
        <QuestionHeading index={index} total={total} category={category} prompt={prompt} />
      </div>

      <div className="relative mt-5">
        <FuseTimer deadline={fuseEnd} limitMs={limitMs} stopped={closing} onExpire={onExpire} />
        {lastMiss && lastMiss.penaltyMs > 0 && (
          <span
            key={lastMiss.n}
            className="animate-burn pointer-events-none absolute -top-5 right-0 font-display text-lg text-fuse"
            aria-hidden="true"
          >
            −{Math.round(lastMiss.penaltyMs / 1000)} s
          </span>
        )}
      </div>

      <form
        className="mt-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void attempt(text);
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
          onChange={(e) => {
            setText(e.target.value);
            live.current.text = e.target.value;
          }}
          disabled={closing}
          maxLength={RULES.maxAnswerLength}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          placeholder="Escribí algo raro…"
          aria-invalid={Boolean(lastMiss && lastMiss.raw === text.trim())}
          aria-describedby="intento"
          className={`min-w-0 flex-1 rounded-2xl border-2 bg-black/45 px-4 py-3.5 text-xl font-semibold text-bone placeholder:text-ash focus:outline-none disabled:opacity-60 ${
            lastMiss && lastMiss.raw === text.trim() ? 'border-fuse/80 focus:border-fuse' : 'border-seam focus:border-lamp'
          }`}
        />
        <button
          type="submit"
          className="btn-lamp shrink-0 px-4"
          disabled={closing || pending || !text.trim()}
          aria-label="Cavar"
        >
          {pending || closing ? (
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

      <div id="intento" className="mt-3 min-h-[1.5rem]" aria-live="polite">
        {suggestion ? (
          <div className="animate-pop rounded-2xl border border-lamp/50 bg-lamp/10 p-3">
            <p className="text-bone">
              ¿Quisiste decir <b className="text-lamp">«{suggestion.text}»</b>?
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                className="btn-lamp flex-1 px-3 py-2 text-base"
                onClick={() => void attempt(suggestion.text)}
                disabled={pending || closing}
              >
                Sí, esa
              </button>
              <button type="button" className="btn-ghost flex-1 px-3 py-2" onClick={rejectSuggestion} disabled={closing}>
                No, otra
              </button>
            </div>
          </div>
        ) : lastMiss ? (
          <p className="text-sm font-semibold text-ember">
            «{lastMiss.raw}» no está en la lista
            {lastMiss.penaltyMs > 0 ? `: te quemó ${Math.round(lastMiss.penaltyMs / 1000)} segundos de mecha` : ''}.
            Probá con otra.
          </p>
        ) : (
          <p className="text-center text-xs text-ash">
            {closing
              ? 'Cavando…'
              : `Podés probar hasta que se apague la mecha, pero cada respuesta que no está en la lista quema ${RULES.missPenaltySec} segundos.`}
          </p>
        )}
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <p className="min-w-0 text-xs text-ash">
          {tries.length > 0 && (
            <>
              <span className="mr-1">Ya probaste:</span>
              {tries.map((t) => (
                <span key={t} className="mr-1 inline-block rounded-md bg-black/40 px-1.5 py-0.5 text-dust line-through decoration-fuse/70">
                  {t}
                </span>
              ))}
            </>
          )}
        </p>
        <button
          type="button"
          className="btn-ghost shrink-0 px-3 py-1.5 text-sm"
          onClick={() => close('', { pass: true })}
          disabled={closing || pending}
        >
          Pasar ⏭
        </button>
      </div>
    </section>
  );
}

function sameWords(a: string, b: string) {
  return normalize(a) === normalize(b);
}

/** "16 %" → "~16 %"; "< 0,1 %" queda igual. */
const approx = (pct: string) => (pct.startsWith('<') ? pct : `~${pct}`);

const BIG_LEVEL = 4;

/** Lo que grita el capataz cuando la bajada es grande. */
function bigLine(level: number): string {
  if (level >= 6) return '¡el taladro se fue para abajo!';
  if (level === 5) return '¡qué bajada!';
  return '¡buen tramo!';
}

/** Lo que pasó con tu respuesta, pintado del color del nivel. */
export function FeedbackCard({
  result,
  nextLabel,
  onNext,
  busy = false,
  note,
  estimateNote = '(todavía jugó poca gente hoy)',
}: {
  result: AnswerResult;
  nextLabel: string;
  onNext: () => void;
  busy?: boolean;
  note?: string;
  /** Por qué la rareza es estimada (va entre paréntesis después del porcentaje). */
  estimateNote?: string;
}) {
  const info = levelById(result.level);
  // De ¡Cristal! para arriba, la bajada se festeja en grande.
  const big = info.id >= BIG_LEVEL;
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
    detail = 'No llegaste a cavar nada en esta.';
  } else if (result.timedOut) {
    headline = '¡Pum! Se apagó la mecha';
    detail = `Lo último que escribiste, «${result.raw}», no sumó.`;
  } else if (!result.raw) {
    headline = 'Pasaste de largo';
    detail = 'En esta no cavaste nada. A la próxima.';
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
          {!big && (
            <p className="mt-1.5 font-display text-lg text-bone tabular">
              +{formatInt(result.points)} pts{' '}
              <span className="text-dust">· +{formatInt(pointsToMeters(result.points))} m</span>
            </p>
          )}
        </div>
      </div>
      {big && (
        <div className="mt-4 text-center">
          <p
            className="animate-slam font-display text-5xl leading-none tabular emboss sm:text-6xl"
            style={{ color: info.color, textShadow: `0 0 28px color-mix(in oklab, ${info.color} 55%, transparent)` }}
          >
            +{formatInt(pointsToMeters(result.points))} m
          </p>
          <p className="mt-1.5 text-sm font-semibold text-dust tabular">
            +{formatInt(result.points)} pts · {bigLine(info.id)}
          </p>
        </div>
      )}

      <p className="mt-4 break-words text-xl font-bold text-bone">{headline}</p>
      {detail && <p className="mt-1 text-sm text-dust">{detail}</p>}
      {/* Sin respuesta válida, el detalle de arriba ya explica qué pasó. */}
      {result.valid && (
        <p className="mt-2 text-sm text-dust">
          {result.share !== null && result.estimated ? (
            <>
              Rareza estimada: <b className="text-bone">{approx(formatShare(result.share))}</b> {estimateNote}.{' '}
              {info.blurb}
            </>
          ) : result.share !== null ? (
            <>
              Rareza: la dio el <b className="text-bone">{formatShare(result.share)}</b> de los mineros. {info.blurb}
            </>
          ) : (
            info.blurb
          )}
        </p>
      )}
      {note && <p className="mt-2 text-xs text-ash">{note}</p>}

      <button ref={btnRef} type="button" className="btn-lamp mt-5 w-full" onClick={onNext} disabled={busy}>
        {busy ? 'Un segundo…' : nextLabel}
      </button>
    </section>
  );
}
