import { LEVELS, RULES } from '@/config';

/**
 * Cuánto cae la mina con cada respuesta (la animación, no los metros).
 *
 * Los metros son puntos × 10 (100 m un «Puro barro», 1.000 m un «¡Lo Raro!»),
 * pero la escena no es proporcional: cada nivel cae mucho más que el anterior,
 * para que lo raro se sienta como una caída libre. Lo usan la escena, el
 * contador de metros y el sonido, así todo dura lo mismo.
 */

/** Cuánto baja la escena (vh de pantalla) con una respuesta de cada nivel (índice = nivel; 0 = pozo seco). */
export const DIVE_VH = [0, 2, 5, 14, 35, 75, 150] as const;
export const MAX_DIVE = DIVE_VH[DIVE_VH.length - 1];

/** Cuánto dura una bajada de `vh`: de 0,8 s (casi nada) a 3,4 s (un «¡Lo Raro!»). */
export function diveMs(vh: number): number {
  const t = Math.min(1, Math.max(0, vh) / MAX_DIVE);
  return Math.round(800 + 2600 * Math.sqrt(t));
}

/** Cuánto dura la bajada de una respuesta de ese nivel. */
export function levelDiveMs(level: number): number {
  return diveMs(DIVE_VH[level] ?? 0);
}

/** Lo mismo pero a partir de los metros que sumó (100 m = barro … 1.000 m = ¡Lo Raro!). Para el marcador. */
export function diveMsForMeters(meters: number): number {
  const points = Math.max(0, meters) / RULES.metersPerPoint;
  let level = 0;
  for (const l of LEVELS) if (points >= l.points) level = l.id;
  return levelDiveMs(level);
}

/** Profundidad de la escena (vh) para las respuestas dadas (niveles; null = sin responder). */
export function diveDepth(levels: readonly (number | null | undefined)[]): number {
  return levels.reduce<number>((acc, l) => acc + (l && l > 0 ? (DIVE_VH[l] ?? 0) : 0), 0);
}

/** El nivel más alto cuya caída entra en `vh` (para saber qué tan fuerte es el efecto). */
export function levelForDive(vh: number): number {
  let level = 0;
  DIVE_VH.forEach((d, i) => {
    if (d > 0 && vh + 0.01 >= d) level = i;
  });
  return level;
}
