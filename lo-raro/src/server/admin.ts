import 'server-only';
import type { NextRequest, NextResponse } from 'next/server';
import { RULES } from '@/config';
import { validateDaySet, type DaySet } from '@/lib/bank-types';
import { slugify } from '@/lib/normalize';
import { addDays, dayNumber, isDayKey, todayKey, type DayKey } from '@/lib/time';
import { bankIndexFor, bankSet, bankSize, getDaySet, invalidateDay } from './days';
import { HttpError } from './http';
import { hmac, safeEqual } from './secret';
import { storeMode, type Store } from './store';

/**
 * Panel admin: contraseña en ADMIN_PASSWORD. Al loguearse se guarda una cookie
 * httpOnly firmada que vence a las 12 horas.
 */
export const ADMIN_COOKIE = 'lr_admin';
const SESSION_HOURS = 12;

export function adminEnabled(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8);
}

export function checkPassword(password: unknown): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof password !== 'string') return false;
  return safeEqual(password, expected);
}

function sessionToken(exp: number): string {
  return `${exp}.${hmac(`admin:${exp}`).slice(0, 40)}`;
}

export function setAdminSession(res: NextResponse): NextResponse {
  const exp = Date.now() + SESSION_HOURS * 3_600_000;
  res.cookies.set(ADMIN_COOKIE, sessionToken(exp), {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_HOURS * 3600,
  });
  return res;
}

export function clearAdminSession(res: NextResponse): NextResponse {
  res.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}

export function isAdmin(req: NextRequest): boolean {
  if (!adminEnabled()) return false;
  const token = req.cookies.get(ADMIN_COOKIE)?.value;
  if (!token) return false;
  const exp = Number(token.split('.')[0]);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  return safeEqual(sessionToken(exp), token);
}

export function requireAdmin(req: NextRequest): void {
  if (!adminEnabled()) {
    throw new HttpError(503, 'admin_disabled', 'El panel está apagado: configurá ADMIN_PASSWORD (8+ caracteres).');
  }
  if (!isAdmin(req)) throw new HttpError(401, 'unauthorized', 'Tenés que entrar con la contraseña.');
}

/* ───────────── calendario ───────────── */

export interface ScheduleRow {
  day: DayKey;
  dayNumber: number;
  source: 'custom' | 'bank';
  bankIndex: number;
  started: number;
  finished: number;
  editable: boolean;
}

export async function getSchedule(store: Store, now = new Date()) {
  const today = todayKey(now);
  const from = addDays(today, -7);
  const to = addDays(today, 30);
  const [custom, plays] = await Promise.all([store.listCustomDays(from, to), store.countPlays(from, to)]);
  const customDays = new Set(custom.map((c) => c.day));
  const rows: ScheduleRow[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (d < today && dayNumber(d) < 1) continue; // días viejos de antes del lanzamiento
    const c = plays.get(d) ?? { started: 0, finished: 0 };
    rows.push({
      day: d,
      dayNumber: dayNumber(d),
      source: customDays.has(d) ? 'custom' : 'bank',
      bankIndex: bankIndexFor(d),
      started: c.started,
      finished: c.finished,
      editable: d > today || (d === today && c.started === 0),
    });
  }
  return { today, bankSize: bankSize(), rows };
}

export async function getDayForAdmin(store: Store, day: unknown) {
  if (!isDayKey(day)) throw new HttpError(400, 'bad_day', 'Fecha inválida.');
  const { set, source } = await getDaySet(store, day);
  return { day, source: source.kind, set };
}

export function getBankSetForAdmin(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= bankSize()) {
    throw new HttpError(404, 'no_set', 'Ese set no existe.');
  }
  return bankSet(index);
}

/** Normaliza lo que manda el editor: ids, alias vacíos, pop numérica. */
export function sanitizeSet(input: unknown, day: DayKey): DaySet {
  const raw = input as Partial<DaySet>;
  if (!raw || !Array.isArray(raw.questions)) throw new HttpError(400, 'bad_set', 'Falta la lista de preguntas.');
  return {
    id: `custom-${day}`,
    questions: raw.questions.map((q, qi) => {
      const answers = Array.isArray(q?.answers) ? q.answers : [];
      const used = new Set<string>();
      return {
        id: q?.id && /^[a-z0-9-]+$/.test(q.id) ? q.id : `${slugify(String(q?.prompt ?? `p${qi + 1}`)).slice(0, 40)}`,
        prompt: String(q?.prompt ?? '').trim(),
        category: String(q?.category ?? 'General').trim() || 'General',
        decoys: Array.isArray(q?.decoys) ? q.decoys.map(String).map((s) => s.trim()).filter(Boolean) : [],
        answers: answers.map((a) => {
          let id = a?.id && /^[a-z0-9-]+$/.test(a.id) ? a.id : slugify(String(a?.text ?? ''));
          while (used.has(id)) id = `${id}-x`;
          used.add(id);
          return {
            id,
            text: String(a?.text ?? '').trim(),
            aliases: Array.isArray(a?.aliases) ? a.aliases.map(String).map((s) => s.trim()).filter(Boolean) : [],
            pop: Math.min(100, Math.max(0, Number(a?.pop) || 0)),
            ...(a?.fondo === true ? { fondo: true } : {}),
          };
        }),
      };
    }),
  };
}

export async function saveCustomDay(store: Store, day: unknown, input: unknown, now = new Date()) {
  if (!isDayKey(day)) throw new HttpError(400, 'bad_day', 'Fecha inválida.');
  if (storeMode() === 'cookie') {
    throw new HttpError(
      503,
      'no_database',
      'Sin base de datos no se pueden guardar días: se perderían al reiniciar el servidor. Conectá una base (README, sección 2).',
    );
  }
  await assertEditable(store, day, now);
  const set = sanitizeSet(input, day);
  const errors = validateDaySet(set, { questionsPerDay: RULES.questionsPerDay, minAnswers: 10 });
  if (errors.length) throw new HttpError(422, 'invalid_set', errors.slice(0, 12).join('\n'));
  await store.putCustomDay(day, set);
  invalidateDay(day);
  return set;
}

export async function deleteCustomDay(store: Store, day: unknown, now = new Date()) {
  if (!isDayKey(day)) throw new HttpError(400, 'bad_day', 'Fecha inválida.');
  await assertEditable(store, day, now);
  await store.deleteCustomDay(day);
  invalidateDay(day);
}

async function assertEditable(store: Store, day: DayKey, now: Date) {
  const today = todayKey(now);
  if (day < today) throw new HttpError(409, 'past_day', 'No se pueden cambiar días que ya pasaron.');
  if (day === today) {
    const counts = await store.countPlays(day, day);
    if ((counts.get(day)?.started ?? 0) > 0) {
      throw new HttpError(409, 'day_in_progress', 'Hoy ya hay gente jugando: cambiar las respuestas rompería los puntajes.');
    }
  }
}

export async function getDayStatsForAdmin(store: Store, day: unknown) {
  if (!isDayKey(day)) throw new HttpError(400, 'bad_day', 'Fecha inválida.');
  const [{ set }, stats, rejected, plays] = await Promise.all([
    getDaySet(store, day),
    store.getDayStats(day),
    store.getRejected(day, 15),
    store.countPlays(day, day),
  ]);
  return {
    day,
    plays: plays.get(day) ?? { started: 0, finished: 0 },
    questions: set.questions.map((q, i) => {
      const counts = stats.counts.get(i) ?? new Map();
      const byId = new Map(q.answers.map((a) => [a.id, a]));
      return {
        prompt: q.prompt,
        players: stats.players.get(i) ?? 0,
        top: [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 15)
          .map(([id, count]) => ({ text: byId.get(id)?.text ?? id, count })),
        rejected: rejected.filter((r) => r.qIndex === i).map((r) => ({ text: r.normalized, count: r.count })),
      };
    }),
  };
}
