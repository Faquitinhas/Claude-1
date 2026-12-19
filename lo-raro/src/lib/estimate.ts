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

/** Une las anclas [fracción, %] en escala logarítmica y devuelve el % en la fracción `f` (0–1). */
function alongTail(anchors: readonly (readonly [number, number])[], f: number): number {
  for (let i = 1; i < anchors.length; i++) {
    const [f1, p1] = anchors[i];
    if (f <= f1 || i === anchors.length - 1) {
      const [f0, p0] = anchors[i - 1];
      const t = f1 === f0 ? 0 : Math.min(1, Math.max(0, (f - f0) / (f1 - f0)));
      return p0 * (p1 / p0) ** t;
    }
  }
  return anchors[0]?.[1] ?? MIN_POP;
}

/**
 * Popularidad estimada (%) para cada respuesta, en el orden de la lista.
 * - `pins`: lo fijado a mano (null = estimar por el puesto).
 * - `total`: % de jugadores que se espera que den alguna respuesta válida; si es
 *   menos de 88, los primeros puestos arrancan un poco más abajo.
 * - `ladder`: "normal" (hay una respuesta que se lleva todo), "plana" o "dispersa".
 * Los puestos que no están fijados se reparten por proporción (ver START_LADDERS):
 * la punta más escondida de cada lista, sea larga o corta, es la que arranca en
 * ¡Lo Raro!.
 */
export function estimatePops(
  pins: (number | null)[],
  { total = 88, ladder = 'normal' }: { total?: number; ladder?: StartLadder } = {},
): number[] {
  const shape = START_LADDERS[ladder];
  const free = pins.map((p, i) => (p === null ? i : -1)).filter((i) => i >= 0);
  const headScale = Math.min(1, Math.max(0.5, total / 88));
  const head = shape.head.slice(0, free.length).map((v) => v * headScale);
  const rest = free.length - head.length;

  const out = pins.map((p) => (p === null ? 0 : p));
  free.forEach((idx, rank) => {
    if (rank < head.length) out[idx] = head[rank];
    else {
      const r = rank - head.length;
      out[idx] = alongTail(shape.tail, rest > 1 ? r / (rest - 1) : 0);
    }
  });
  return out.map((v) => Math.max(MIN_POP, round2(v)));
}

/** Nivel de arranque de una popularidad estimada (%). */
export function startLevel(popPct: number): LevelInfo {
  return levelForShare(popPct / 100);
}
