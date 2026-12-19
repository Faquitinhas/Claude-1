import { describe, expect, it } from 'vitest';
import { LEVELS } from '@/config';
import { DIVE_VH, diveDepth, diveMs, diveMsForMeters, levelDiveMs, levelForDive, MAX_DIVE } from '@/lib/dive';
import { pointsToMeters } from '@/lib/levels';

describe('caída de la mina (animación)', () => {
  it('hay una caída por nivel y el pozo seco no se mueve', () => {
    expect(DIVE_VH).toHaveLength(LEVELS.length + 1);
    expect(DIVE_VH[0]).toBe(0);
  });

  it('cada nivel cae mucho más que el anterior, más que lo que suman los metros', () => {
    for (let i = 2; i < DIVE_VH.length; i++) expect(DIVE_VH[i]).toBeGreaterThanOrEqual(DIVE_VH[i - 1] * 2);
    // En metros un «¡Lo Raro!» vale 10 «Puro barro»; en la pantalla, muchísimo más.
    const meters = pointsToMeters(LEVELS[5].points) / pointsToMeters(LEVELS[0].points);
    expect(DIVE_VH[6] / DIVE_VH[1]).toBeGreaterThan(meters * 5);
    // Y un «¡Lo Raro!» es más de una pantalla entera de bajada.
    expect(MAX_DIVE).toBeGreaterThan(100);
  });

  it('las caídas grandes duran más, sin pasarse de unos segundos', () => {
    for (let i = 1; i < DIVE_VH.length; i++) expect(levelDiveMs(i)).toBeGreaterThan(levelDiveMs(i - 1));
    expect(levelDiveMs(1)).toBeGreaterThanOrEqual(800);
    expect(levelDiveMs(6)).toBeLessThanOrEqual(3500);
    expect(diveMs(10_000)).toBe(diveMs(MAX_DIVE));
  });

  it('el marcador de metros dura lo mismo que la caída de su nivel', () => {
    for (const l of LEVELS) expect(diveMsForMeters(pointsToMeters(l.points))).toBe(levelDiveMs(l.id));
    expect(diveMsForMeters(0)).toBe(levelDiveMs(0));
  });

  it('la profundidad de la escena suma la caída de cada respuesta', () => {
    expect(diveDepth([])).toBe(0);
    expect(diveDepth([6, null, 0, 1])).toBe(DIVE_VH[6] + DIVE_VH[1]);
    expect(levelForDive(DIVE_VH[4])).toBe(4);
    expect(levelForDive(DIVE_VH[4] - 1)).toBe(3);
    expect(levelForDive(DIVE_VH[6] * 3)).toBe(6);
  });
});
