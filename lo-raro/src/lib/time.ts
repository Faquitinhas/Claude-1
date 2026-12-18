import { RULES } from '@/config';

/** Clave de día "AAAA-MM-DD". */
export type DayKey = string;

const DAY_MS = 86_400_000;

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = dateFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    dateFormatters.set(timeZone, f);
  }
  return f;
}

function zonedParts(ms: number, timeZone: string) {
  const parts = partsFormatter(timeZone).formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
    second: get('second'),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Fecha (AAAA-MM-DD) de un instante en una zona horaria. */
export function dateKeyInZone(date: Date | number, timeZone: string = RULES.timeZone): DayKey {
  const p = zonedParts(typeof date === 'number' ? date : date.getTime(), timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Hoy en Montevideo. */
export function todayKey(now: Date | number = Date.now()): DayKey {
  return dateKeyInZone(now, RULES.timeZone);
}

export function isDayKey(value: unknown): value is DayKey {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function keyToUtcMs(key: DayKey): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(key: DayKey, days: number): DayKey {
  const dt = new Date(keyToUtcMs(key) + days * DAY_MS);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** b − a en días. */
export function diffDays(a: DayKey, b: DayKey): number {
  return Math.round((keyToUtcMs(b) - keyToUtcMs(a)) / DAY_MS);
}

/** Lunes de la semana de `key` (las semanas van de lunes a domingo). */
export function weekStart(key: DayKey): DayKey {
  const dow = new Date(keyToUtcMs(key)).getUTCDay(); // 0 = domingo
  return addDays(key, -((dow + 6) % 7));
}

/** Número de excavación: el día de lanzamiento es el #1. */
export function dayNumber(key: DayKey): number {
  return diffDays(RULES.launchDate, key) + 1;
}

/** Offset (ms) de la zona en ese instante: hora local − UTC. */
function zoneOffsetMs(ms: number, timeZone: string): number {
  const p = zonedParts(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - (ms - (ms % 1000));
}

/** Instante UTC (ms) en que empieza el día `key` en la zona dada. */
export function startOfDayMs(key: DayKey, timeZone: string = RULES.timeZone): number {
  const guess = keyToUtcMs(key);
  const off1 = zoneOffsetMs(guess, timeZone);
  let ts = guess - off1;
  const off2 = zoneOffsetMs(ts, timeZone);
  if (off2 !== off1) ts = guess - off2;
  return ts;
}

/** Instante UTC (ms) de la próxima medianoche de Montevideo. */
export function nextDayStartMs(now: Date | number = Date.now()): number {
  return startOfDayMs(addDays(todayKey(now), 1));
}

const longFormatter = new Intl.DateTimeFormat('es-UY', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const shortFormatter = new Intl.DateTimeFormat('es-UY', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** "viernes 18 de diciembre" */
export function formatDayLong(key: DayKey): string {
  return longFormatter.format(new Date(keyToUtcMs(key) + 12 * 3_600_000));
}

/** "18 dic" */
export function formatDayShort(key: DayKey): string {
  return shortFormatter.format(new Date(keyToUtcMs(key) + 12 * 3_600_000)).replace('.', '');
}
