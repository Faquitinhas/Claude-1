'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { GAME, MAX_DEPTH, MAX_SCORE, RARITY, UNLIMITED } from '@/config';
import type { DaySummary, ResultItem } from '@/lib/api-types';
import { categoryEmoji } from '@/lib/categories';
import { diveMsForMeters } from '@/lib/dive';
import { formatInt, formatShare } from '@/lib/format';
import { depthTitle, levelById, pointsToMeters } from '@/lib/levels';
import { normalize } from '@/lib/normalize';
import { buildShareText } from '@/lib/share';
import { formatDayLong } from '@/lib/time';
import { CoreStrip, Countdown, CountUp, LevelChip } from './bits';
import { LevelIcon } from './LevelIcon';
import { RankTeaser } from './RankTeaser';
import { ShareButton } from './ShareButton';

export function ResultsView({
  day,
  dayNumber,
  score,
  items,
  summary,
  practice = false,
  nextDayAt,
  streak,
  unlimited,
}: {
  day: string;
  dayNumber: number;
  score: number;
  items: ResultItem[];
  summary?: DaySummary | null;
  practice?: boolean;
  nextDayAt?: number;
  streak?: { current: number; best: number } | null;
  /** Partida del modo ilimitado: número de partida y récord personal (metros). */
  unlimited?: { round: number; best: number };
}) {
  const depth = pointsToMeters(score);
  const levels = items.map((i) => i.level);
  const shareText = buildShareText({
    dayNumber,
    score,
    levels,
    streak: streak?.current,
    practice,
    unlimitedRound: unlimited?.round,
  });
  const daily = !practice && !unlimited;
  const others = summary ? summary.finished - 1 : 0;
  const beat = summary && others > 0 ? Math.round((summary.below / others) * 100) : null;

  return (
    <div className="space-y-5">
      <section className="panel animate-rise overflow-hidden rounded-3xl p-5 text-center sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-dust">
          {unlimited ? (
            <>Modo ilimitado · partida #{unlimited.round}</>
          ) : (
            <>
              {GAME.roundLabel} #{dayNumber}
              {practice ? ' · práctica' : ''} · {formatDayLong(day)}
            </>
          )}
        </p>
        <p className="mt-3 text-sm font-semibold text-dust">Bajaste</p>
        <p className="font-display text-6xl leading-none text-lamp emboss sm:text-7xl">
          <CountUp value={depth} duration={(m) => 600 + diveMsForMeters(m)} />
          <span className="text-3xl"> m</span>
        </p>
        <p className="mt-1 text-sm text-dust tabular">
          de {formatInt(MAX_DEPTH)} m · {formatInt(score)}/{formatInt(MAX_SCORE)} pts
        </p>
        <p className="mt-3 inline-block rounded-full border border-lamp/40 bg-lamp/10 px-4 py-1.5 font-display text-base text-lamp">
          {depthTitle(depth)}
        </p>
        {unlimited && (
          <p className="mt-3 text-sm font-semibold text-bone">
            {depth > 0 && depth >= unlimited.best
              ? '🏆 ¡Récord personal!'
              : `Tu récord: ${formatInt(unlimited.best)} m`}
          </p>
        )}

        <div className="mt-5">
          <CoreStrip levels={levels} total={items.length} size="lg" />
          <p className="mt-2 text-xs text-ash">Tu testigo de perforación: un tramo por pregunta.</p>
        </div>

        {summary && (
          <p className="mt-4 text-balance text-sm text-bone">
            {beat === null
              ? 'Sos de los primeros en terminar hoy: estás marcando el camino.'
              : `Cavaste más hondo que el ${beat} % de los ${formatInt(others)} mineros que ya terminaron hoy.`}
            {summary.finished > 1 && (
              <span className="text-dust"> Promedio del día: {formatInt(pointsToMeters(summary.avgScore))} m.</span>
            )}
          </p>
        )}

        <div className="mt-5">
          <ShareButton text={shareText} />
        </div>

        {daily && (
          <div className="mt-2 grid grid-cols-2 gap-3 text-left">
            <div className="rounded-2xl border border-seam bg-black/30 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-dust">Próxima excavación</p>
              <p className="mt-1 font-display text-xl text-bone">{nextDayAt ? <Countdown target={nextDayAt} /> : '—'}</p>
            </div>
            <div className="rounded-2xl border border-seam bg-black/30 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-dust">Racha</p>
              <p className="mt-1 font-display text-xl text-bone">
                🔥 {streak?.current ?? 1} {streak?.current === 1 ? 'día' : 'días'}
              </p>
              {streak && streak.best > streak.current && <p className="text-xs text-ash">Récord: {streak.best}</p>}
            </div>
          </div>
        )}
        {daily && <RankTeaser />}
        {practice && (
          <p className="mt-2 text-xs text-ash">
            En la práctica no se guarda nada ni cuenta para la racha. Los porcentajes son los del día original.
          </p>
        )}
        {unlimited && (
          <p className="mt-2 text-xs text-ash">
            En el modo ilimitado la rareza es la estimada. Con cuenta, cada partida suma metros a tus rankings de la
            semana y el histórico (no a la racha ni al del día).{' '}
            <Link href="/ranking?tipo=ilimitado" className="font-semibold text-lamp underline underline-offset-2">
              Ver el ranking
            </Link>
          </p>
        )}
      </section>

      {daily && (
        <Link
          href="/ilimitado"
          className="panel group block rounded-3xl border border-amatista/40 p-5 text-left transition hover:border-amatista/80"
        >
          <p className="chip border border-amatista/40 bg-amatista/10 text-[#dcc4ff]">∞ Modo ilimitado</p>
          <p className="mt-2 font-display text-xl text-bone">¿Te quedaste con ganas de cavar?</p>
          <p className="mt-1 text-sm text-dust">
            Jugá todas las partidas que quieras con preguntas de todo el archivo: cada una suma metros en el ranking.
            Probalo {UNLIMITED.trialHours / 24} días gratis.
          </p>
          <p className="mt-3 font-semibold text-lamp group-hover:underline">Probar el modo ilimitado →</p>
        </Link>
      )}

      <h2 className="px-1 font-display text-xl text-bone">Pregunta por pregunta</h2>
      <ol className="space-y-3">
        {items.map((item) => (
          <ResultCard key={item.index} item={item} unlimited={Boolean(unlimited)} />
        ))}
      </ol>

      <div className="flex flex-wrap justify-center gap-3 pb-6">
        <Link href="/practica" className="btn-ghost">
          ⛏️ Practicar con días anteriores
        </Link>
        <Link href="/como-se-juega" className="btn-ghost">
          ¿Cómo se calcula?
        </Link>
      </div>
    </div>
  );
}

function ResultCard({ item, unlimited }: { item: ResultItem; unlimited: boolean }) {
  const info = levelById(item.level);
  // Con menos de K jugadores, la rareza sale más de la estimación previa que de los datos.
  const fewPlayers = item.players < RARITY.priorWeight;
  let answerLine: ReactNode;
  if (item.valid && item.answerText) {
    const differs = normalize(item.raw) !== normalize(item.answerText);
    answerLine = (
      <>
        <b className="text-bone">{item.answerText}</b>
        {differs && <span className="text-ash"> (escribiste «{item.raw}»)</span>}
      </>
    );
  } else if (item.timedOut && !item.raw) {
    answerLine = <span className="text-ash">Se apagó la mecha: sin respuesta.</span>;
  } else {
    answerLine = (
      <>
        <span className="text-bone line-through decoration-fuse/70">«{item.raw}»</span>
        <span className="text-ash"> {item.timedOut ? 'llegó tarde.' : 'no está en la lista.'}</span>
      </>
    );
  }

  return (
    <li
      className="panel animate-rise rounded-2xl p-4"
      style={{ borderLeft: `5px solid ${info.color}`, animationDelay: `${item.index * 60}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-dust">
          {item.index + 1} · <span aria-hidden="true">{categoryEmoji(item.category)}</span> {item.category}
        </p>
        <LevelChip level={item.level} points={item.points} />
      </div>
      <p className="mt-1.5 font-bold text-bone">{item.prompt}</p>
      <div className="mt-2 flex items-center gap-2.5">
        <LevelIcon level={item.level} size={30} className="shrink-0" />
        <p className="min-w-0 break-words text-[15px]">{answerLine}</p>
      </div>

      <dl className="mt-3 space-y-1.5 text-sm text-dust">
        {item.valid && (
          <div>
            <dt className="inline">Rareza al cavar{fewPlayers ? ' (estimada)' : ''}: </dt>
            <dd className="inline text-bone">{item.share !== null ? formatShare(item.share) : '—'}</dd>
            {item.shareNow !== null && (
              <span>
                {' '}
                · hoy la dieron {formatInt(item.sameCount)} de {formatInt(item.players)}
              </span>
            )}
          </div>
        )}
        {item.mostGiven && (item.players > 1 || item.mostGiven.text !== item.answerText) && (
          <div>
            <dt className="inline">{unlimited ? 'La más común: ' : 'La más dada: '}</dt>
            <dd className="inline text-bone">
              {item.mostGiven.text} <span className="text-dust">({formatShare(item.mostGiven.share)})</span>
            </dd>
          </div>
        )}
        {item.rarestGiven.length > 0 && (
          <div>
            <dt className="mb-1">Joyas que encontraron otros:</dt>
            <dd className="flex flex-wrap gap-1.5">
              {item.rarestGiven.map((r) => (
                <span key={r.text} className="chip border border-amatista/40 bg-amatista/10 text-[#dcc4ff]">
                  {r.text} <span className="opacity-70">{formatShare(r.share)}</span>
                </span>
              ))}
            </dd>
          </div>
        )}
        {item.unfound.length > 0 && (
          <div>
            <dt className="inline">{unlimited ? 'Otras rarísimas: ' : 'Nadie dijo todavía: '}</dt>
            <dd className="inline italic text-bone/85">{item.unfound.join(', ')}</dd>
          </div>
        )}
        <div className="text-xs text-ash">Había {formatInt(item.validCount)} respuestas válidas.</div>
      </dl>
    </li>
  );
}
