import 'server-only';
import { RARITY, RULES } from '@/config';
import type {
  AnswerPayload,
  AnswerResult,
  NextPayload,
  PracticeAnswerPayload,
  PracticeDay,
  PracticeSetPayload,
  ResultItem,
  ResultsPayload,
  RevealItem,
  TodayPayload,
} from '@/lib/api-types';
import type { BankAnswer, BankQuestion, DaySet } from '@/lib/bank-types';
import { blendedShare, levelForShare, pointsToMeters } from '@/lib/levels';
import { matchAnswer, type MatchResult } from '@/lib/match';
import { normalize } from '@/lib/normalize';
import { addDays, dayNumber, isDayKey, nextDayStartMs, todayKey, type DayKey } from '@/lib/time';
import { answersById, compiledFor, getDaySet } from './days';
import { HttpError } from './http';
import type { AnswerRow, DayStats, PlayRow, Store } from './store/types';

export const LIMIT_MS = RULES.secondsPerQuestion * 1000;
const MISS_PENALTY_MS = RULES.missPenaltySec * 1000;

/* ───────────────────────── helpers ───────────────────────── */

function toResult(row: AnswerRow, q: BankQuestion): AnswerResult {
  const ans = row.answerId ? answersById(q).get(row.answerId) : undefined;
  return {
    index: row.qIndex,
    prompt: q.prompt,
    category: q.category,
    raw: row.rawAnswer,
    valid: Boolean(ans),
    answerText: ans?.text ?? null,
    level: row.level,
    points: row.points,
    timedOut: row.timedOut,
    share: row.rarity,
    fuzzy: row.fuzzy,
  };
}

/** Lo que manda el jugador en cada intento (ya saneado). */
export interface AttemptOpts {
  /** Se acabó la mecha en el cliente: es el último intento. */
  final?: boolean;
  /** Se pasa de la pregunta. */
  pass?: boolean;
}

export type Decision =
  | { kind: 'accept'; match: Extract<MatchResult, { ok: true }> }
  | { kind: 'retry'; match: MatchResult; suggestion: string | null }
  | { kind: 'close'; match: MatchResult | null };

/**
 * Qué hacer con un intento:
 * - exacta (o la misma palabra en plural / con una letra repetida) → se acepta;
 * - parecida a una válida → «¿Quisiste decir…?» y sigue la pregunta;
 * - no está en la lista → se avisa y sigue la pregunta;
 * - con el tiempo cumplido (o si se pasa) ya no hay reintento: una parecida se
 *   acepta sin preguntar y el resto vale 0.
 */
export function decide(q: BankQuestion, text: string, timeUp: boolean, pass: boolean): Decision {
  if (pass) return { kind: 'close', match: null };
  if (!text) return timeUp ? { kind: 'close', match: null } : { kind: 'retry', match: { ok: false, reason: 'empty' }, suggestion: null };
  const m = matchAnswer(compiledFor(q), text);
  if (m.ok && (m.kind === 'exact' || m.variant || timeUp)) return { kind: 'accept', match: m };
  if (timeUp) return { kind: 'close', match: m };
  const suggestion = m.ok ? (answersById(q).get(m.answerId)?.text ?? null) : null;
  return { kind: 'retry', match: m, suggestion };
}

/**
 * Mecha que quema un intento que no se aceptó: los que no están en la lista
 * cuestan; vacío, «¿Quisiste decir…?» o ambiguo (vale para dos), no.
 */
export function missPenalty(d: Extract<Decision, { kind: 'retry' }>): number {
  if (d.suggestion || d.match.ok) return 0;
  return d.match.reason === 'nomatch' || d.match.reason === 'decoy' ? MISS_PENALTY_MS : 0;
}

/** Puntúa una respuesta aceptada con los datos del día. */
export async function evaluate(
  q: BankQuestion,
  m: Extract<MatchResult, { ok: true }>,
  getCounts: (answerId: string) => Promise<{ players: number; count: number }>,
) {
  const answer = answersById(q).get(m.answerId)!;
  const { players, count } = await getCounts(m.answerId);
  const share = blendedShare({ count, players, popPct: answer.pop });
  const level = levelForShare(share);
  return {
    answerId: m.answerId as string | null,
    level: level.id,
    points: level.points,
    share: share as number | null,
    fuzzy: m.kind === 'fuzzy',
    // Mientras jugaron menos de K, pesa más la estimación previa que los datos reales.
    estimated: players < RARITY.priorWeight,
  };
}

export const NO_OUTCOME = { answerId: null, level: 0, points: 0, share: null, fuzzy: false, estimated: false } as const;

function reveal(
  q: BankQuestion,
  index: number,
  stats: DayStats,
  yourAnswerId: string | null,
  includesYou: boolean,
): Omit<ResultItem, keyof AnswerResult> {
  const players = stats.players.get(index) ?? 0;
  const counts = stats.counts.get(index) ?? new Map<string, number>();
  const byId = answersById(q);
  const sameCount = yourAnswerId ? (counts.get(yourAnswerId) ?? 0) : 0;
  const denom = includesYou ? players : players + 1;
  const mine = includesYou ? sameCount : sameCount + (yourAnswerId ? 1 : 0);

  const given = [...counts.entries()]
    .filter(([id, c]) => c > 0 && byId.has(id))
    .map(([id, c]) => ({ a: byId.get(id)!, count: c }));

  const toItem = (g: { a: { text: string }; count: number }): RevealItem => ({
    text: g.a.text,
    count: g.count,
    share: players ? g.count / players : 0,
  });

  const top = [...given].sort((x, y) => y.count - x.count || y.a.pop - x.a.pop)[0];
  const rarest = given
    .filter((g) => g.a.id !== yourAnswerId && g.a.id !== top?.a.id)
    .sort((x, y) => x.count - y.count || x.a.pop - y.a.pop)
    .slice(0, 4)
    .map(toItem);
  const unfound = rareUnfound(q, (a) => !counts.get(a.id) && a.id !== yourAnswerId);

  return {
    players: denom,
    sameCount: mine,
    shareNow: yourAnswerId && denom ? mine / denom : null,
    mostGiven: top ? toItem(top) : null,
    rarestGiven: rarest,
    unfound,
    validCount: q.answers.length,
  };
}

/**
 * Tres de las más raras que nadie dio, para mostrar al final. Salen de la lista
 * principal (las del fondo son demasiado oscuras para decir «mirá lo que había»).
 */
export function rareUnfound(q: BankQuestion, keep: (a: BankAnswer) => boolean): string[] {
  const pick = (list: BankAnswer[]) =>
    list
      .filter(keep)
      .sort((x, y) => x.pop - y.pop)
      .slice(0, 3)
      .map((a) => a.text);
  const main = pick(q.answers.filter((a) => !a.fondo));
  return main.length ? main : pick(q.answers);
}

export function missingResult(q: BankQuestion, index: number): AnswerResult {
  return {
    index,
    prompt: q.prompt,
    category: q.category,
    raw: '',
    valid: false,
    answerText: null,
    level: 0,
    points: 0,
    timedOut: true,
    share: null,
    fuzzy: false,
  };
}

async function buildResults(
  store: Store,
  set: DaySet,
  day: DayKey,
  play: PlayRow,
  answers: AnswerRow[],
): Promise<ResultsPayload> {
  const [stats, summary] = await Promise.all([store.getDayStats(day), store.getScoreSummary(day, play.score)]);
  const rows = new Map(answers.map((a) => [a.qIndex, a]));
  const items: ResultItem[] = set.questions.map((q, i) => {
    const row = rows.get(i);
    const base = row ? toResult(row, q) : missingResult(q, i);
    return { ...base, ...reveal(q, i, stats, row?.answerId ?? null, true) };
  });
  return {
    day,
    dayNumber: dayNumber(day),
    score: play.score,
    depth: pointsToMeters(play.score),
    items,
    summary,
  };
}

/* ───────────────────────── partida del día ───────────────────────── */

export async function getToday(store: Store, playerId: string, now = new Date()): Promise<TodayPayload> {
  const day = todayKey(now);
  const { set } = await getDaySet(store, day);
  const base = {
    day,
    dayNumber: dayNumber(day),
    totalQuestions: set.questions.length,
    secondsPerQuestion: RULES.secondsPerQuestion,
    nextDayAt: nextDayStartMs(now),
  };
  const play = await store.getPlay(playerId, day);
  if (!play) return { ...base, status: 'new', score: 0, answered: [], results: null };
  const answers = await store.getPlayAnswers(play.id);
  const answered = answers.map((a) => toResult(a, set.questions[a.qIndex]));
  if (!play.finishedAt) return { ...base, status: 'playing', score: play.score, answered, results: null };
  return {
    ...base,
    status: 'finished',
    score: play.score,
    answered,
    results: await buildResults(store, set, day, play, answers),
  };
}

export async function nextQuestion(
  store: Store,
  playerId: string,
  opts: { now?: Date; ipHash?: string | null; beforeCreate?: () => Promise<void> } = {},
): Promise<NextPayload> {
  const now = opts.now ?? new Date();
  const day = todayKey(now);
  const { set } = await getDaySet(store, day);
  let play = await store.getPlay(playerId, day);
  if (!play) {
    await opts.beforeCreate?.();
    play = await store.createPlay(playerId, day, opts.ipHash ?? null);
  }
  const total = set.questions.length;

  return store.withPlayLock(play.id, async (tx) => {
    const p = tx.play;
    if (p.finishedAt || p.currentIndex >= total) return { type: 'finished', score: p.score };
    const index = p.currentIndex;
    const q = set.questions[index];
    const question = (remainingMs: number) => ({
      type: 'question' as const,
      score: p.score,
      question: {
        index,
        total,
        prompt: q.prompt,
        category: q.category,
        timeLimitMs: LIMIT_MS,
        remainingMs: Math.max(0, Math.round(remainingMs)),
      },
    });

    if (p.servedAt) {
      const elapsed = now.getTime() - p.servedAt.getTime();
      if (elapsed <= LIMIT_MS + RULES.graceMs) return question(LIMIT_MS - elapsed);
      // Se le pasó el tiempo (cerró la pestaña, se le cortó internet…): cuenta como vacía.
      const finished = index + 1 >= total;
      await tx.recordAnswer(
        {
          qIndex: index,
          rawAnswer: '',
          answerId: null,
          level: 0,
          points: 0,
          rarity: null,
          timedOut: true,
          fuzzy: false,
          servedAt: p.servedAt,
          answeredAt: now,
          normalized: '',
        },
        { currentIndex: index + 1, score: p.score, finished },
      );
      return {
        type: 'expired',
        score: p.score,
        finished,
        result: { ...missingResult(q, index) },
      };
    }

    await tx.markServed(now);
    return question(LIMIT_MS);
  });
}

export async function submitAnswer(
  store: Store,
  playerId: string,
  index: number,
  raw: unknown,
  now = new Date(),
  opts: AttemptOpts = {},
): Promise<AnswerPayload> {
  if (!Number.isInteger(index) || index < 0) throw new HttpError(400, 'bad_index', 'Pregunta inválida.');
  const day = todayKey(now);
  const { set } = await getDaySet(store, day);
  const total = set.questions.length;
  if (index >= total) throw new HttpError(400, 'bad_index', 'Pregunta inválida.');
  const play = await store.getPlay(playerId, day);
  if (!play) throw new HttpError(409, 'no_play', 'Todavía no empezaste la excavación de hoy.');

  return store.withPlayLock(play.id, async (tx): Promise<AnswerPayload> => {
    const p = tx.play;
    const q = set.questions[index];

    if (index < p.currentIndex) {
      // Reintento (por ejemplo, se cortó la conexión): devolvemos lo que ya quedó guardado.
      const existing = await tx.getAnswer(index);
      if (!existing) throw new HttpError(409, 'wrong_question', 'Esa pregunta ya pasó.');
      return { type: 'result', result: toResult(existing, q), score: p.score, finished: Boolean(p.finishedAt) };
    }
    if (p.finishedAt) throw new HttpError(409, 'finished', 'Ya terminaste la excavación de hoy.');
    if (index !== p.currentIndex) throw new HttpError(409, 'wrong_question', 'Esa no es la pregunta actual.');
    if (!p.servedAt) throw new HttpError(409, 'not_served', 'Primero pedí la pregunta.');

    const elapsed = now.getTime() - p.servedAt.getTime();
    const late = elapsed > LIMIT_MS + RULES.graceMs;
    const timeUp = late || Boolean(opts.final) || elapsed >= LIMIT_MS;
    const text = typeof raw === 'string' ? raw.slice(0, RULES.maxAnswerLength).trim() : '';
    const pass = Boolean(opts.pass);

    // Llegó después de la mecha (más el margen por la red): no se corrige.
    const d: Decision = late ? { kind: 'close', match: null } : decide(q, text, timeUp, pass);

    if (d.kind === 'retry') {
      if (!d.match.ok && d.match.reason !== 'empty') await tx.noteRejected(index, normalize(text));
      // Equivocarse quema mecha: la pregunta «se sirvió» antes (sin pasarse del límite).
      const penaltyMs = Math.min(missPenalty(d), Math.max(0, LIMIT_MS - elapsed));
      if (penaltyMs > 0) await tx.markServed(new Date(p.servedAt.getTime() - penaltyMs));
      return { type: 'retry', raw: text, suggestion: d.suggestion, penaltyMs, score: p.score };
    }

    const outcome = d.kind === 'accept' ? await evaluate(q, d.match, (id) => tx.getCounts(index, id)) : NO_OUTCOME;
    const score = p.score + outcome.points;
    const finished = index + 1 >= total;
    const row: AnswerRow = {
      qIndex: index,
      rawAnswer: pass ? '' : text,
      answerId: outcome.answerId,
      level: outcome.level,
      points: outcome.points,
      rarity: outcome.share,
      // Pasar no es quedarse sin tiempo; cualquier otro cierre sin acierto, sí.
      timedOut: d.kind === 'close' && !pass,
      fuzzy: outcome.fuzzy,
      servedAt: p.servedAt,
      answeredAt: now,
    };
    await tx.recordAnswer(
      { ...row, normalized: d.kind === 'close' && !late && !pass ? normalize(text) : '' },
      { currentIndex: index + 1, score, finished },
    );
    return { type: 'result', result: { ...toResult(row, q), estimated: outcome.estimated }, score, finished };
  });
}

export async function getResults(store: Store, playerId: string, now = new Date()): Promise<ResultsPayload> {
  const day = todayKey(now);
  const { set } = await getDaySet(store, day);
  const play = await store.getPlay(playerId, day);
  if (!play || !play.finishedAt) {
    throw new HttpError(409, 'not_finished', 'Los resultados se ven cuando terminás la excavación.');
  }
  const answers = await store.getPlayAnswers(play.id);
  return buildResults(store, set, day, play, answers);
}

/* ───────────────────────── modo práctica ───────────────────────── */

/** Días anteriores jugables en modo práctica (del más nuevo al más viejo). */
export function practiceDays(now = new Date(), max = 366): PracticeDay[] {
  const today = todayKey(now);
  const out: PracticeDay[] = [];
  for (let d = addDays(today, -1); dayNumber(d) >= 1 && out.length < max; d = addDays(d, -1)) {
    out.push({ day: d, dayNumber: dayNumber(d) });
  }
  return out;
}

function assertPracticeDay(day: unknown, now: Date): DayKey {
  if (!isDayKey(day)) throw new HttpError(400, 'bad_day', 'Fecha inválida.');
  if (day >= todayKey(now)) throw new HttpError(403, 'future_day', 'Ese día todavía no se puede practicar.');
  if (dayNumber(day) < 1) throw new HttpError(404, 'no_day', 'Ese día no hubo excavación.');
  return day;
}

export async function practiceSet(store: Store, day: unknown, now = new Date()): Promise<PracticeSetPayload> {
  const d = assertPracticeDay(day, now);
  const { set } = await getDaySet(store, d);
  return {
    day: d,
    dayNumber: dayNumber(d),
    questions: set.questions.map((q, index) => ({ index, prompt: q.prompt, category: q.category })),
  };
}

export async function practiceAnswer(
  store: Store,
  day: unknown,
  index: number,
  raw: unknown,
  now = new Date(),
  opts: AttemptOpts = {},
): Promise<PracticeAnswerPayload> {
  const d = assertPracticeDay(day, now);
  const { set } = await getDaySet(store, d);
  if (!Number.isInteger(index) || index < 0 || index >= set.questions.length) {
    throw new HttpError(400, 'bad_index', 'Pregunta inválida.');
  }
  return freeAnswer(set.questions[index], index, raw, opts, () => store.getDayStats(d));
}

/**
 * Corrige un intento sin partida guardada (modo práctica): el reloj es del
 * cliente («final» dice que se acabó la mecha) y no se guarda nada.
 * `loadStats` da los conteos con los que se calcula la rareza.
 */
export async function freeAnswer(
  q: BankQuestion,
  index: number,
  raw: unknown,
  opts: AttemptOpts,
  loadStats: () => Promise<DayStats>,
): Promise<PracticeAnswerPayload> {
  const text = typeof raw === 'string' ? raw.slice(0, RULES.maxAnswerLength).trim() : '';
  const pass = Boolean(opts.pass);
  const decision = decide(q, text, Boolean(opts.final), pass);
  if (decision.kind === 'retry') {
    // El reloj es del cliente: le decimos cuánta mecha descontar.
    return { type: 'retry', raw: text, suggestion: decision.suggestion, penaltyMs: missPenalty(decision) };
  }

  const stats = await loadStats();
  const players = stats.players.get(index) ?? 0;
  const outcome =
    decision.kind === 'accept'
      ? await evaluate(q, decision.match, async (id) => ({ players, count: stats.counts.get(index)?.get(id) ?? 0 }))
      : NO_OUTCOME;
  const ans = outcome.answerId ? answersById(q).get(outcome.answerId) : undefined;
  const base: AnswerResult = {
    index,
    prompt: q.prompt,
    category: q.category,
    raw: pass ? '' : text,
    valid: Boolean(ans),
    answerText: ans?.text ?? null,
    level: outcome.level,
    points: outcome.points,
    timedOut: decision.kind === 'close' && !pass,
    share: outcome.share,
    fuzzy: outcome.fuzzy,
    estimated: outcome.estimated,
  };
  return { type: 'result', result: { ...base, ...reveal(q, index, stats, outcome.answerId, false) } };
}
