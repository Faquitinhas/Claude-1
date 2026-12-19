import 'server-only';
import { randomUUID } from 'node:crypto';
import { RULES, UNLIMITED } from '@/config';
import { BANK } from '@/data/bank';
import type {
  AnswerResult,
  ResultItem,
  UnlimitedAnswerPayload,
  UnlimitedNextPayload,
  UnlimitedRecord,
} from '@/lib/api-types';
import type { BankQuestion } from '@/lib/bank-types';
import { todayKey } from '@/lib/time';
import { answersById, getDaySet } from './days';
import { decide, evaluate, LIMIT_MS, missingResult, missPenalty, NO_OUTCOME, type AttemptOpts, type Decision } from './game';
import { HttpError } from './http';
import type { RoundRow, Store } from './store/types';

/**
 * Modo ilimitado: partidas de 7 preguntas al azar de todo el banco.
 *
 * - Nunca salen las preguntas de hoy (así nadie ve antes las respuestas del día).
 * - Cada pregunta es de una categoría distinta, como en el juego diario.
 * - Se evitan las que el jugador vio hace poco (las de sus últimas partidas y las
 *   que manda el navegador) mientras queden otras.
 * - La partida se guarda en el servidor y va pregunta por pregunta, con el reloj y
 *   el puntaje del lado del servidor, igual que la del día: por eso cuenta para los
 *   rankings de la semana y el histórico. El cliente nunca ve la pregunta siguiente
 *   antes de tiempo ni las respuestas válidas.
 * - La rareza es la estimada (no hay «gente del día» con quien compararse).
 */

const ALL: BankQuestion[] = BANK.flatMap((s) => s.questions);
const BY_ID = new Map(ALL.map((q) => [q.id, q]));
const TTL_MS = UNLIMITED.roundTtlMinutes * 60 * 1000;
const MAX_RECENT = 220;
/** Partidas anteriores del jugador cuyas preguntas se evitan (30 × 7 ≈ todo el banco). */
const RECENT_ROUNDS = 30;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Elige las preguntas de una partida. */
export function pickRound(
  opts: { exclude: ReadonlySet<string>; recent?: ReadonlySet<string>; size?: number },
  rng: () => number = Math.random,
): BankQuestion[] {
  const size = opts.size ?? UNLIMITED.questionsPerRound;
  const recent = opts.recent ?? new Set<string>();
  const byCat = new Map<string, { fresh: BankQuestion[]; seen: BankQuestion[] }>();
  for (const q of ALL) {
    if (opts.exclude.has(q.id)) continue;
    let g = byCat.get(q.category);
    if (!g) byCat.set(q.category, (g = { fresh: [], seen: [] }));
    (recent.has(q.id) ? g.seen : g.fresh).push(q);
  }
  // Primero las categorías que todavía tienen preguntas sin ver; el resto, al azar.
  const cats = shuffle([...byCat.entries()], rng).sort(
    (a, b) => Number(b[1].fresh.length > 0) - Number(a[1].fresh.length > 0),
  );
  const out = cats.slice(0, size).map(([, g]) => {
    const pool = g.fresh.length ? g.fresh : g.seen;
    return pool[Math.floor(rng() * pool.length)];
  });
  return shuffle(out, rng);
}

/* ───────────────────────── operaciones ───────────────────────── */

function cleanRecent(raw: unknown): Set<string> {
  if (!Array.isArray(raw)) return new Set();
  return new Set(raw.slice(-MAX_RECENT).filter((x): x is string => typeof x === 'string' && BY_ID.has(x)));
}

function questionsOf(round: RoundRow): BankQuestion[] {
  const qs = round.questions.map((id) => BY_ID.get(id));
  // Una pregunta que ya no está en el banco (se cambió el archivo): la partida no sigue.
  if (qs.some((q) => !q)) throw new HttpError(410, 'round_gone', 'Esta partida quedó vieja. Empezá una nueva.');
  return qs as BankQuestion[];
}

/** Busca la partida y verifica que sea de este jugador. */
async function ownRound(store: Store, playerId: string, raw: unknown): Promise<RoundRow> {
  const gone = () => new HttpError(404, 'no_round', 'Esa partida no existe. Empezá otra.');
  if (typeof raw !== 'string' || !UUID_RE.test(raw)) throw gone();
  const round = await store.getRound(raw);
  if (!round || round.playerId !== playerId) throw gone();
  return round;
}

/**
 * Lo que se muestra después de cada pregunta. Sin jugadores con quienes comparar:
 * la más común sale de la estimación y se sugieren algunas de las más raras.
 */
function unlimitedItem(q: BankQuestion, base: AnswerResult): ResultItem {
  const top = [...q.answers].sort((a, b) => b.pop - a.pop)[0];
  return {
    ...base,
    players: 0,
    sameCount: 0,
    shareNow: null,
    mostGiven: top && top.text !== base.answerText ? { text: top.text, count: 0, share: top.pop / 100 } : null,
    rarestGiven: [],
    unfound: q.answers
      .filter((a) => a.text !== base.answerText)
      .sort((a, b) => a.pop - b.pop)
      .slice(0, 3)
      .map((a) => a.text),
    validCount: q.answers.length,
  };
}

/** Empieza una partida y sirve la primera pregunta (arranca su mecha). */
export async function startRound(
  store: Store,
  playerId: string,
  recentRaw: unknown,
  now = new Date(),
  rng: () => number = Math.random,
): Promise<UnlimitedNextPayload> {
  const day = todayKey(now);
  // Las de hoy quedan afuera (si hoy es un día del admin, sus preguntas no están en el banco).
  const { set } = await getDaySet(store, day);
  const exclude = new Set(set.questions.map((q) => q.id));
  const recent = cleanRecent(recentRaw);
  for (const id of await store.recentRoundQuestions(playerId, RECENT_ROUNDS)) recent.add(id);
  const questions = pickRound({ exclude, recent }, rng);
  const round = await store.createRound({
    id: randomUUID(),
    playerId,
    day,
    questions: questions.map((q) => q.id),
    startedAt: now,
  });
  return serve(store, round.id, now);
}

/** La pregunta actual de la partida (si ya estaba servida, con la mecha que le queda). */
export async function nextRoundQuestion(
  store: Store,
  playerId: string,
  roundRaw: unknown,
  now = new Date(),
): Promise<UnlimitedNextPayload> {
  const round = await ownRound(store, playerId, roundRaw);
  return serve(store, round.id, now);
}

function serve(store: Store, id: string, now: Date): Promise<UnlimitedNextPayload> {
  return store.withRoundLock(id, async (tx): Promise<UnlimitedNextPayload> => {
    const r = tx.round;
    const qs = questionsOf(r);
    const total = qs.length;
    if (r.finishedAt || r.currentIndex >= total) return { type: 'finished', round: id, score: r.score };
    if (now.getTime() - r.startedAt.getTime() > TTL_MS) {
      throw new HttpError(410, 'round_expired', 'Esta partida quedó vieja. Empezá una nueva.');
    }
    const index = r.currentIndex;
    const q = qs[index];
    const question = (remainingMs: number): UnlimitedNextPayload => ({
      type: 'question',
      round: id,
      score: r.score,
      question: {
        index,
        total,
        id: q.id,
        prompt: q.prompt,
        category: q.category,
        timeLimitMs: LIMIT_MS,
        remainingMs: Math.max(0, Math.round(remainingMs)),
      },
    });

    if (r.servedAt) {
      const elapsed = now.getTime() - r.servedAt.getTime();
      if (elapsed <= LIMIT_MS + RULES.graceMs) return question(LIMIT_MS - elapsed);
      // Se le pasó el tiempo (cerró la pestaña, se le cortó internet…): vale 0.
      const finished = index + 1 >= total;
      await tx.update({
        currentIndex: index + 1,
        servedAt: null,
        levels: [...r.levels, 0],
        finishedAt: finished ? now : null,
      });
      return { type: 'expired', round: id, score: r.score, finished, result: unlimitedItem(q, missingResult(q, index)) };
    }

    await tx.update({ servedAt: now });
    return question(LIMIT_MS);
  });
}

/** Corrige un intento de la pregunta actual, con el reloj del servidor. */
export async function unlimitedAnswer(
  store: Store,
  playerId: string,
  roundRaw: unknown,
  index: number,
  raw: unknown,
  opts: AttemptOpts,
  now = new Date(),
): Promise<UnlimitedAnswerPayload> {
  const round = await ownRound(store, playerId, roundRaw);
  const out = await store.withRoundLock(round.id, async (tx): Promise<UnlimitedAnswerPayload> => {
    const r = tx.round;
    const qs = questionsOf(r);
    const total = qs.length;
    if (!Number.isInteger(index) || index < 0 || index >= total) {
      throw new HttpError(400, 'bad_index', 'Pregunta inválida.');
    }
    if (index < r.currentIndex) throw new HttpError(409, 'wrong_question', 'Esa pregunta ya pasó.');
    if (r.finishedAt) throw new HttpError(409, 'finished', 'Esta partida ya terminó.');
    if (index !== r.currentIndex) throw new HttpError(409, 'wrong_question', 'Esa no es la pregunta actual.');
    if (!r.servedAt) throw new HttpError(409, 'not_served', 'Primero pedí la pregunta.');

    const q = qs[index];
    const elapsed = now.getTime() - r.servedAt.getTime();
    const late = elapsed > LIMIT_MS + RULES.graceMs;
    const timeUp = late || Boolean(opts.final) || elapsed >= LIMIT_MS;
    const text = typeof raw === 'string' ? raw.slice(0, RULES.maxAnswerLength).trim() : '';
    const pass = Boolean(opts.pass);
    // Llegó después de la mecha (más el margen por la red): no se corrige.
    const d: Decision = late ? { kind: 'close', match: null } : decide(q, text, timeUp, pass);

    if (d.kind === 'retry') {
      // Equivocarse quema mecha: la pregunta «se sirvió» antes (sin pasarse del límite).
      const penaltyMs = Math.min(missPenalty(d), Math.max(0, LIMIT_MS - elapsed));
      if (penaltyMs > 0) await tx.update({ servedAt: new Date(r.servedAt.getTime() - penaltyMs) });
      return { type: 'retry', raw: text, suggestion: d.suggestion, penaltyMs, score: r.score };
    }

    // Sin conteos de jugadores: la rareza es la estimada.
    const outcome =
      d.kind === 'accept' ? await evaluate(q, d.match, async () => ({ players: 0, count: 0 })) : NO_OUTCOME;
    const ans = outcome.answerId ? answersById(q).get(outcome.answerId) : undefined;
    const score = r.score + outcome.points;
    const finished = index + 1 >= total;
    await tx.update({
      currentIndex: index + 1,
      servedAt: null,
      score,
      levels: [...r.levels, outcome.level],
      finishedAt: finished ? now : null,
    });
    const base: AnswerResult = {
      index,
      prompt: q.prompt,
      category: q.category,
      raw: pass ? '' : text,
      valid: Boolean(ans),
      answerText: ans?.text ?? null,
      level: outcome.level,
      points: outcome.points,
      // Pasar no es quedarse sin tiempo; cualquier otro cierre sin acierto, sí.
      timedOut: d.kind === 'close' && !pass,
      share: outcome.share,
      fuzzy: outcome.fuzzy,
      estimated: outcome.estimated,
    };
    return { type: 'result', result: unlimitedItem(q, base), score, finished };
  });
  // Al terminar, cómo le va (fuera del candado: en Postgres el cambio ya quedó guardado).
  if (out.type === 'result' && out.finished) return { ...out, record: await store.roundRecord(playerId) };
  return out;
}

/** Partidas ilimitadas del jugador guardadas en el servidor. */
export function unlimitedRecord(store: Store, playerId: string): Promise<UnlimitedRecord> {
  return store.roundRecord(playerId);
}
