import 'server-only';
import { BANK } from '@/data/bank';
import type { BankAnswer, BankQuestion, DaySet } from '@/lib/bank-types';
import { buildKnownWords } from '@/lib/known-words';
import { compileQuestion, type CompiledQuestion } from '@/lib/match';
import { dayNumber, type DayKey } from '@/lib/time';
import type { Store } from './store';

export type DaySource = { kind: 'custom' } | { kind: 'bank'; index: number };

const CUSTOM_TTL_MS = 60_000;
const customCache = new Map<DayKey, { at: number; set: DaySet | null }>();

/** Qué set del banco le toca a un día (rota cuando se termina el banco). */
export function bankIndexFor(day: DayKey): number {
  const n = BANK.length;
  return (((dayNumber(day) - 1) % n) + n) % n;
}

export function bankSet(index: number): DaySet {
  return BANK[index];
}

export function bankSize(): number {
  return BANK.length;
}

/** Preguntas de un día: primero las cargadas desde el admin, si no, el banco. */
export async function getDaySet(store: Store, day: DayKey): Promise<{ set: DaySet; source: DaySource }> {
  const cached = customCache.get(day);
  let custom: DaySet | null;
  if (cached && Date.now() - cached.at < CUSTOM_TTL_MS) {
    custom = cached.set;
  } else {
    custom = await store.getCustomDay(day);
    customCache.set(day, { at: Date.now(), set: custom });
    if (customCache.size > 500) customCache.clear();
  }
  if (custom) return { set: custom, source: { kind: 'custom' } };
  const index = bankIndexFor(day);
  return { set: BANK[index], source: { kind: 'bank', index } };
}

export function invalidateDay(day: DayKey): void {
  customCache.delete(day);
}

let known: ReadonlySet<string> | null = null;

/** Diccionario de palabras reales (todas las del banco + comunes), armado una vez. */
export function knownWords(): ReadonlySet<string> {
  known ??= buildKnownWords(BANK.flatMap((s) => s.questions));
  return known;
}

const compiledCache = new WeakMap<BankQuestion, CompiledQuestion>();
const answerCache = new WeakMap<BankQuestion, Map<string, BankAnswer>>();

export function compiledFor(q: BankQuestion): CompiledQuestion {
  let c = compiledCache.get(q);
  if (!c) {
    c = compileQuestion(q.answers, q.decoys ?? [], knownWords());
    compiledCache.set(q, c);
  }
  return c;
}

export function answersById(q: BankQuestion): Map<string, BankAnswer> {
  let m = answerCache.get(q);
  if (!m) {
    m = new Map(q.answers.map((a) => [a.id, a]));
    answerCache.set(q, m);
  }
  return m;
}
