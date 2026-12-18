import 'server-only';
import { randomBytes } from 'node:crypto';
import { UNLIMITED } from '@/config';
import { BANK } from '@/data/bank';
import type { PracticeAnswerPayload, UnlimitedRoundPayload } from '@/lib/api-types';
import type { BankQuestion } from '@/lib/bank-types';
import { todayKey } from '@/lib/time';
import { getDaySet } from './days';
import { freeAnswer, type AttemptOpts } from './game';
import { HttpError } from './http';
import { hmac, safeEqual } from './secret';
import type { DayStats, Store } from './store/types';

/**
 * Modo ilimitado: partidas de 7 preguntas al azar de todo el banco.
 *
 * - Nunca salen las preguntas de hoy (así nadie ve antes las respuestas del día).
 * - Cada pregunta es de una categoría distinta, como en el juego diario.
 * - El cliente manda las que vio hace poco y se evitan mientras queden otras.
 * - La partida es un token firmado con la lista de preguntas: no se guarda nada en
 *   el servidor, pero nadie puede cambiar las preguntas ni inventarse otras.
 * - La rareza es la estimada (no hay «gente del día» con quien compararse).
 */

const ALL: BankQuestion[] = BANK.flatMap((s) => s.questions);
const BY_ID = new Map(ALL.map((q) => [q.id, q]));
const TTL_MS = UNLIMITED.roundTtlMinutes * 60 * 1000;
const EMPTY_STATS: DayStats = { players: new Map(), counts: new Map() };
const MAX_RECENT = 220;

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

/* ───────────────────────── token de partida ───────────────────────── */

interface RoundClaims {
  q: string[];
  t: number;
  n: string;
}

export function signRound(ids: string[], now = Date.now()): string {
  const claims: RoundClaims = { q: ids, t: now, n: randomBytes(6).toString('base64url') };
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `r1.${body}.${hmac(`round:${body}`).slice(0, 32)}`;
}

/** Devuelve las preguntas de una partida válida (firmada y no vencida). */
export function openRound(token: unknown, now = Date.now()): BankQuestion[] {
  const bad = () => new HttpError(400, 'bad_round', 'Esa partida no es válida. Empezá otra.');
  if (typeof token !== 'string' || token.length > 2000) throw bad();
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'r1') throw bad();
  const [, body, sig] = parts;
  if (!safeEqual(hmac(`round:${body}`).slice(0, 32), sig)) throw bad();
  let claims: RoundClaims;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as RoundClaims;
  } catch {
    throw bad();
  }
  if (!Array.isArray(claims.q) || typeof claims.t !== 'number') throw bad();
  if (now - claims.t > TTL_MS) {
    throw new HttpError(410, 'round_expired', 'Esta partida quedó vieja. Empezá una nueva.');
  }
  const qs = claims.q.map((id) => BY_ID.get(id));
  if (qs.some((q) => !q)) throw bad();
  return qs as BankQuestion[];
}

/* ───────────────────────── operaciones ───────────────────────── */

function cleanRecent(raw: unknown): Set<string> {
  if (!Array.isArray(raw)) return new Set();
  return new Set(raw.slice(-MAX_RECENT).filter((x): x is string => typeof x === 'string' && BY_ID.has(x)));
}

export async function startRound(
  store: Store,
  recentRaw: unknown,
  now = new Date(),
  rng: () => number = Math.random,
): Promise<UnlimitedRoundPayload> {
  // Las de hoy quedan afuera (si hoy es un día del admin, sus preguntas no están en el banco).
  const { set } = await getDaySet(store, todayKey(now));
  const exclude = new Set(set.questions.map((q) => q.id));
  const questions = pickRound({ exclude, recent: cleanRecent(recentRaw) }, rng);
  return {
    round: signRound(
      questions.map((q) => q.id),
      now.getTime(),
    ),
    questions: questions.map((q, index) => ({ index, id: q.id, prompt: q.prompt, category: q.category })),
  };
}

export async function unlimitedAnswer(
  round: unknown,
  index: number,
  raw: unknown,
  opts: AttemptOpts,
  now = new Date(),
): Promise<PracticeAnswerPayload> {
  const questions = openRound(round, now.getTime());
  if (!Number.isInteger(index) || index < 0 || index >= questions.length) {
    throw new HttpError(400, 'bad_index', 'Pregunta inválida.');
  }
  const q = questions[index];
  const r = await freeAnswer(q, index, raw, opts, async () => EMPTY_STATS);
  if (r.type === 'retry') return r;

  // Sin jugadores con quienes comparar: se muestra la más común según la estimación.
  const top = [...q.answers].sort((a, b) => b.pop - a.pop)[0];
  const result = {
    ...r.result,
    players: 0,
    sameCount: 0,
    shareNow: null,
    mostGiven: top && top.text !== r.result.answerText ? { text: top.text, count: 0, share: top.pop / 100 } : null,
  };
  return { type: 'result', result };
}
