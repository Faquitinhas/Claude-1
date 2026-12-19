/**
 * NIVEL DE ARRANQUE
 *
 * Antes de que juegue nadie, cada respuesta ya trae un nivel: sale de su puesto en
 * la lista (las listas van de la más común a la más rara). Con eso el primer
 * jugador del día ya recibe un nivel con sentido, y a medida que juega gente los
 * datos reales van pisando la estimación (ver RARITY en config.ts).
 *
 * Lo usan el generador del banco (scripts/build-bank.ts) y el editor del admin.
 */
import { LEVELS, START_LADDERS, type StartLadder } from '@/config';
import { levelForShare, type LevelInfo } from './levels';
import { normalize } from './normalize';

/**
 * COLA: lo que pasa del último escalón baja parejo (en escala logarítmica) desde
 * `first` hasta `last`, repartido a lo largo de toda la cola, sea larga o corta.
 * Con los niveles de config.ts, la mitad de arriba de la cola arranca en ¡Oro!
 * y recién la mitad de abajo en ¡Lo Raro!.
 */
export const TAIL = { first: 0.95, last: 0.04 } as const;
const MIN_POP = 0.02;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Popularidad típica (%) de un nivel: la que se usa al fijar una respuesta a mano con su nivel. */
export function typicalPct(index: number): number {
  const lvl = LEVELS[index];
  if (index === 0) return Math.round(lvl.minPct * 1.2);
  const upper = LEVELS[index - 1].minPct;
  if (lvl.minPct === 0) return round2(upper * 0.4);
  return Math.round(Math.sqrt(lvl.minPct * upper) * 10) / 10;
}

/**
 * Lee lo que se escribe para fijar la popularidad de una respuesta:
 * un número ("9", "2,5") o un nivel ("piedra", "Piedra nomás", "¡Oro!").
 * Devuelve el porcentaje, o null si no se entiende.
 */
export function parsePin(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t.replace(',', '.'));
  if (Number.isFinite(n)) return n >= 0 && n <= 100 ? n : null;
  const key = normalize(t);
  const index = LEVELS.findIndex((l) => l.key === key || normalize(l.name) === key);
  return index >= 0 ? typicalPct(index) : null;
}

/**
 * Popularidad estimada (%) para cada respuesta, en el orden de la lista.
 * - `pins`: lo fijado a mano (null = estimar por el puesto).
 * - `total`: % de jugadores que se espera que den alguna respuesta válida.
 * - `ladder`: "normal" (hay una respuesta que se lleva todo), "plana" o "dispersa".
 * Primero van los escalones fijos y después la cola (ver TAIL). Si todo junto
 * no entra en `total` (listas largas, o mucho fijado a mano), se achica parejo
 * todo menos la primera: en las listas muy largas cada respuesta es un poco más rara.
 */
export function estimatePops(
  pins: (number | null)[],
  { total = 88, ladder = 'normal' }: { total?: number; ladder?: StartLadder } = {},
): number[] {
  const steps = START_LADDERS[ladder];
  const pinned = pins.reduce<number>((acc, p) => acc + (p ?? 0), 0);
  const free = pins.map((p, i) => (p === null ? i : -1)).filter((i) => i >= 0);

  const head = steps.slice(0, free.length);
  const tailCount = free.length - head.length;
  const tail = Array.from(
    { length: tailCount },
    (_, rank) => TAIL.first * (TAIL.last / TAIL.first) ** (tailCount > 1 ? rank / (tailCount - 1) : 0),
  );
  const shape = [...head, ...tail];
  // La primera (la más común) conserva su escalón; lo que se achica es el resto.
  const top = shape[0] ?? 0;
  const rest = shape.reduce((a, b) => a + b, 0) - top;
  const available = Math.max(0, total - pinned - top);
  const scale = rest > available ? available / rest : 1;

  const out = pins.map((p) => (p === null ? 0 : p));
  free.forEach((idx, rank) => {
    out[idx] = rank === 0 ? top : shape[rank] * scale;
  });
  return out.map((v) => Math.max(MIN_POP, round2(v)));
}

/** Nivel de arranque de una popularidad estimada (%). */
export function startLevel(popPct: number): LevelInfo {
  return levelForShare(popPct / 100);
}
