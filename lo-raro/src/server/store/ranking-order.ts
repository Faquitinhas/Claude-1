import { addDays, type DayKey } from '@/lib/time';
import type { RankingEntry, RankingKind, RankingResult } from './types';

/**
 * Orden de los rankings, en un solo lugar para la memoria y para Postgres
 * (postgres.ts arma el mismo ORDER BY en SQL; un test compara los dos).
 *
 * - dia:                 puntaje ↓, terminó antes ↑, nombre ↑
 * - semana / historico:  suma ↓, mejor partida ↓, nombre ↑
 * - rachas:              racha vigente ↓, mejor racha ↓, días jugados ↓, nombre ↑
 * - ilimitado:           mejor partida ↓, total ilimitado ↓, nombre ↑
 *
 * El puesto se comparte en los empates de `value` (1, 2, 2, 4…).
 */
export interface RankCandidate {
  accountId: string;
  username: string;
  usernameKey: string;
  value: number;
  days: number;
  rounds: number;
  best: number;
  /** En «dia»: cuándo terminó la partida (ms). En el resto no se usa. */
  firstDone: number;
}

export const SQL_ORDER: Record<RankingKind, string> = {
  dia: 'value desc, first_done asc, username_key collate "C" asc',
  semana: 'value desc, best desc, username_key collate "C" asc',
  historico: 'value desc, best desc, username_key collate "C" asc',
  rachas: 'value desc, best desc, days desc, username_key collate "C" asc',
  ilimitado: 'value desc, best desc, username_key collate "C" asc',
};

const byKey = (a: RankCandidate, b: RankCandidate) =>
  a.usernameKey < b.usernameKey ? -1 : a.usernameKey > b.usernameKey ? 1 : 0;

export function compareCandidates(kind: RankingKind, a: RankCandidate, b: RankCandidate): number {
  if (a.value !== b.value) return b.value - a.value;
  if (kind === 'dia') return a.firstDone - b.firstDone || byKey(a, b);
  if (a.best !== b.best) return b.best - a.best;
  if (kind === 'rachas' && a.days !== b.days) return b.days - a.days;
  return byKey(a, b);
}

/** Ordena, pone los puestos y recorta al top (más la fila de `me` si quedó afuera). */
export function finishRanking(
  kind: RankingKind,
  list: RankCandidate[],
  limit: number,
  me: string | null,
): RankingResult {
  const sorted = [...list].sort((a, b) => compareCandidates(kind, a, b));
  let rank = 0;
  let prev: number | null = null;
  const entries: RankingEntry[] = sorted.map((c, i) => {
    if (c.value !== prev) {
      rank = i + 1;
      prev = c.value;
    }
    return {
      rank,
      accountId: c.accountId,
      username: c.username,
      value: c.value,
      days: c.days,
      rounds: c.rounds,
      best: c.best,
    };
  });
  return {
    rows: entries.slice(0, limit),
    me: (me && entries.find((e) => e.accountId === me)) || null,
    total: entries.length,
  };
}

/**
 * Rachas de días seguidos a partir de los días jugados (ordenados o no).
 * La vigente cuenta si termina hoy o ayer (todavía se puede estirar).
 */
export function streaksOf(days: DayKey[], today: DayKey): { current: number; best: number; total: number } {
  const sorted = [...new Set(days)].filter((d) => d <= today).sort();
  let best = 0;
  let run = 0;
  let current = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && addDays(sorted[i - 1], 1) === sorted[i] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  const last = sorted[sorted.length - 1];
  if (last && (last === today || addDays(last, 1) === today)) current = run;
  return { current, best, total: sorted.length };
}
