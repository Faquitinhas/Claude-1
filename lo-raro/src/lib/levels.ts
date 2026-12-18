import { DEPTH_TITLES, LEVELS, NO_LEVEL, RARITY, RULES } from '@/config';

export type LevelInfo = {
  id: number;
  key: string;
  name: string;
  points: number;
  color: string;
  ink: string;
  emoji: string;
  blurb: string;
};

/** Nivel por id (0 = pozo seco). */
export function levelById(id: number): LevelInfo {
  if (id <= 0) return NO_LEVEL;
  return LEVELS.find((l) => l.id === id) ?? NO_LEVEL;
}

/**
 * Nivel para una proporción de jugadores (0–1) que dio la respuesta.
 * Ej.: 0.25 → Puro barro, 0.0999 → ¡Algo brilla!, 0.004 → ¡Lo Raro!.
 */
export function levelForShare(share: number): LevelInfo {
  const pct = Math.max(0, share) * 100;
  for (const level of LEVELS) {
    // Tolerancia mínima para que 0.12 * 100 = 12.000000000000002 caiga donde corresponde.
    if (pct + 1e-9 >= level.minPct) return level;
  }
  return LEVELS[LEVELS.length - 1];
}

/**
 * Mezcla la popularidad estimada (del JSON) con los datos reales del día.
 *
 *   rareza = (count + K·pop) / (players + K)
 *
 * @param count    cuántos jugadores dieron esta respuesta (sin contar al actual)
 * @param players  cuántos jugadores respondieron la pregunta (sin contar al actual)
 * @param popPct   popularidad estimada en porcentaje (0–100)
 * @param priorWeight  K: cuántos "jugadores" vale la estimación
 */
export function blendedShare({
  count,
  players,
  popPct,
  priorWeight = RARITY.priorWeight,
}: {
  count: number;
  players: number;
  popPct: number;
  priorWeight?: number;
}): number {
  const prior = Math.min(1, Math.max(0, popPct / 100));
  const k = Math.max(0, priorWeight);
  const c = Math.max(0, count);
  const n = Math.max(c, players);
  if (n + k === 0) return prior;
  return (c + k * prior) / (n + k);
}

export function pointsToMeters(points: number): number {
  return points * RULES.metersPerPoint;
}

export function depthTitle(meters: number): string {
  let title: string = DEPTH_TITLES[0].title;
  for (const t of DEPTH_TITLES) if (meters >= t.min) title = t.title;
  return title;
}
