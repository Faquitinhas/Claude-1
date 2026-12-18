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

/** Primer valor de la cola (todo lo que pasa del último escalón ya es el nivel más raro). */
const TAIL_FIRST = 0.9;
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
 * - `ladder`: "normal" (hay una respuesta que se lleva todo) o "plana".
 * Los escalones son fijos; si no entran en `total`, se achican parejo. Lo que
 * sobra se reparte en la cola, siempre por debajo del 1 %.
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
  const available = Math.max(0, total - pinned);
  const headSum = head.reduce((a, b) => a + b, 0);
  const reserve = tailCount > 0 ? Math.min(2, available / 4) : 0;
  const scale = headSum > available - reserve ? Math.max(0, available - reserve) / (headSum || 1) : 1;
  const tailMass = Math.max(0, available - headSum * scale);

  // Cola geométrica que arranca en TAIL_FIRST y suma tailMass.
  let ratio = 0;
  if (tailCount > 0 && tailMass > TAIL_FIRST) {
    if (tailMass >= TAIL_FIRST * tailCount) ratio = 1;
    else {
      let lo = 0;
      let hi = 1;
      for (let it = 0; it < 60; it++) {
        const mid = (lo + hi) / 2;
        const sum = (TAIL_FIRST * (1 - mid ** tailCount)) / (1 - mid);
        if (sum > tailMass) hi = mid;
        else lo = mid;
      }
      ratio = lo;
    }
  }
  const firstTail = Math.min(TAIL_FIRST, tailMass);

  const out = pins.map((p) => (p === null ? 0 : p));
  free.forEach((idx, rank) => {
    const v = rank < head.length ? head[rank] * scale : firstTail * ratio ** (rank - head.length);
    out[idx] = v;
  });
  return out.map((v) => Math.max(MIN_POP, round2(v)));
}

/** Nivel de arranque de una popularidad estimada (%). */
export function startLevel(popPct: number): LevelInfo {
  return levelForShare(popPct / 100);
}
