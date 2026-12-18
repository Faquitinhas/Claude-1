import 'server-only';
import { RARITY, RULES } from '@/config';
import type {
  AnswerPayload,
  AnswerResult,
  NextPayload,
  PracticeDay,
  PracticeSetPayload,
  ResultItem,
  ResultsPayload,
  RevealItem,
  TodayPayload,
} from '@/lib/api-types';
import type { BankQuestion, DaySet } from '@/lib/bank-types';
import { blendedShare, levelForShare, pointsToMeters } from '@/lib/levels';
import { matchAnswer } from '@/lib/match';
import { normalize } from '@/lib/normalize';
import { addDays, dayNumber, isDayKey, nextDayStartMs, todayKey, type DayKey } from '@/lib/time';
import { answersById, compiledFor, getDaySet } from './days';
import { HttpError } from './http';
import type { AnswerRow, DayStats, PlayRow, Store } from './store/types';

const LIMIT_MS = RULES.secondsPerQuestion * 1000;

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

/** Evalúa una respuesta contra la pregunta y los datos del día. */
async function evaluate(
  q: BankQuestion,
  text: string,
  getCounts: (answerId: string) => Promise<{ players: number; count: number }>,
) {
  const m = matchAnswer(compiledFor(q), text);
  if (!m.ok) return NO_OUTCOME;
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

const NO_OUTCOME = { answerId: null, level: 0, points: 0, share: null, fuzzy: false, estimated: false } as const;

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
  const unfound = q.answers
    .filter((a) => !counts.get(a.id) && a.id !== yourAnswerId)
    .sort((x, y) => x.pop - y.pop)
    .slice(0, 3)
    .map((a) => a.text);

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

function missingResult(q: BankQuestion, index: number): AnswerResult {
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
): Promise<AnswerPayload> {
  if (!Number.isInteger(index) || index < 0) throw new HttpError(400, 'bad_index', 'Pregunta inválida.');
  const day = todayKey(now);
  const { set } = await getDaySet(store, day);
  const total = set.questions.length;
  if (index >= total) throw new HttpError(400, 'bad_index', 'Pregunta inválida.');
  const play = await store.getPlay(playerId, day);
  if (!play) throw new HttpError(409, 'no_play', 'Todavía no empezaste la excavación de hoy.');

  return store.withPlayLock(play.id, async (tx) => {
    const p = tx.play;
    const q = set.questions[index];

    if (index < p.currentIndex) {
      // Reintento (por ejemplo, se cortó la conexión): devolvemos lo que ya quedó guardado.
      const existing = await tx.getAnswer(index);
      if (!existing) throw new HttpError(409, 'wrong_question', 'Esa pregunta ya pasó.');
      return { result: toResult(existing, q), score: p.score, finished: Boolean(p.finishedAt) };
    }
    if (p.finishedAt) throw new HttpError(409, 'finished', 'Ya terminaste la excavación de hoy.');
    if (index !== p.currentIndex) throw new HttpError(409, 'wrong_question', 'Esa no es la pregunta actual.');
    if (!p.servedAt) throw new HttpError(409, 'not_served', 'Primero pedí la pregunta.');

    const elapsed = now.getTime() - p.servedAt.getTime();
    const late = elapsed > LIMIT_MS + RULES.graceMs;
    const text = typeof raw === 'string' ? raw.slice(0, RULES.maxAnswerLength).trim() : '';

    const outcome =
      !late && text
        ? await evaluate(q, text, (id) => tx.getCounts(index, id))
        : NO_OUTCOME;

    const score = p.score + outcome.points;
    const finished = index + 1 >= total;
    const row: AnswerRow = {
      qIndex: index,
      rawAnswer: text,
      answerId: outcome.answerId,
      level: outcome.level,
      points: outcome.points,
      rarity: outcome.share,
      timedOut: late || !text,
      fuzzy: outcome.fuzzy,
      servedAt: p.servedAt,
      answeredAt: now,
    };
    await tx.recordAnswer(
      { ...row, normalized: !late && !outcome.answerId ? normalize(text) : '' },
      { currentIndex: index + 1, score, finished },
    );
    return { result: { ...toResult(row, q), estimated: outcome.estimated }, score, finished };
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
): Promise<ResultItem> {
  const d = assertPracticeDay(day, now);
  const { set } = await getDaySet(store, d);
  if (!Number.isInteger(index) || index < 0 || index >= set.questions.length) {
    throw new HttpError(400, 'bad_index', 'Pregunta inválida.');
  }
  const q = set.questions[index];
  const text = typeof raw === 'string' ? raw.slice(0, RULES.maxAnswerLength).trim() : '';
  const stats = await store.getDayStats(d);
  const players = stats.players.get(index) ?? 0;
  const outcome = text
    ? await evaluate(q, text, async (id) => ({ players, count: stats.counts.get(index)?.get(id) ?? 0 }))
    : NO_OUTCOME;
  const ans = outcome.answerId ? answersById(q).get(outcome.answerId) : undefined;
  const base: AnswerResult = {
    index,
    prompt: q.prompt,
    category: q.category,
    raw: text,
    valid: Boolean(ans),
    answerText: ans?.text ?? null,
    level: outcome.level,
    points: outcome.points,
    timedOut: !text,
    share: outcome.share,
    fuzzy: outcome.fuzzy,
    estimated: outcome.estimated,
  };
  return { ...base, ...reveal(q, index, stats, outcome.answerId, false) };
}
