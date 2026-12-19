import { describe, expect, it } from 'vitest';
import { GAME, LEVELS, MAX_DEPTH, MAX_SCORE, RARITY } from '@/config';
import { blendedShare, depthTitle, levelById, levelForShare, pointsToMeters } from '@/lib/levels';

describe('configuración de niveles', () => {
  it('tiene 6 niveles con los puntajes pedidos', () => {
    expect(LEVELS.map((l) => l.points)).toEqual([5, 15, 50, 150, 400, 1000]);
  });

  it('cada nivel vale mucho más que el anterior (al menos el doble)', () => {
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].points).toBeGreaterThanOrEqual(LEVELS[i - 1].points * 2);
    // Un solo «¡Lo Raro!» vale más que todos los otros niveles juntos.
    const others = LEVELS.slice(0, -1).reduce((a, l) => a + l.points, 0);
    expect(LEVELS[LEVELS.length - 1].points).toBeGreaterThan(others);
  });

  it('los umbrales bajan de nivel en nivel y el último es 0', () => {
    for (let i = 1; i < LEVELS.length; i++) {
      expect(LEVELS[i].minPct).toBeLessThan(LEVELS[i - 1].minPct);
    }
    expect(LEVELS[LEVELS.length - 1].minPct).toBe(0);
  });

  it('el máximo es 7.000 puntos y 70.000 m', () => {
    expect(MAX_SCORE).toBe(7000);
    expect(MAX_DEPTH).toBe(70_000);
    expect(pointsToMeters(345)).toBe(3450);
  });
});

describe('nombres de los niveles', () => {
  it('son los gritos del capataz y el último se llama como el juego', () => {
    expect(LEVELS.map((l) => l.name)).toEqual([
      'Puro barro',
      'Piedra nomás',
      '¡Algo brilla!',
      '¡Cristal!',
      '¡Oro!',
      `¡${GAME.name}!`,
    ]);
  });
});

describe('levelForShare', () => {
  const name = (share: number) => levelForShare(share).key;

  it('asigna cada rango a su nivel', () => {
    expect(name(0.6)).toBe('barro');
    expect(name(0.15)).toBe('piedra');
    expect(name(0.07)).toBe('brilla');
    expect(name(0.02)).toBe('cristal');
    expect(name(0.005)).toBe('oro');
    expect(name(0.001)).toBe('raro');
    expect(name(0)).toBe('raro');
  });

  it('respeta los bordes (intervalos cerrados abajo)', () => {
    expect(name(0.2)).toBe('barro');
    expect(name(0.1999)).toBe('piedra');
    expect(name(0.1)).toBe('piedra');
    expect(name(0.0999)).toBe('brilla');
    expect(name(0.04)).toBe('brilla');
    expect(name(0.0399)).toBe('cristal');
    expect(name(0.01)).toBe('cristal');
    expect(name(0.0099)).toBe('oro');
    expect(name(0.002)).toBe('oro');
    expect(name(0.0019)).toBe('raro');
  });

  it('nivel 0 es pozo seco', () => {
    expect(levelById(0).points).toBe(0);
    expect(levelById(6).key).toBe('raro');
  });
});

describe('blendedShare (arranque en frío)', () => {
  it('sin jugadores usa la popularidad estimada', () => {
    expect(blendedShare({ count: 0, players: 0, popPct: 30 })).toBeCloseTo(0.3);
    expect(blendedShare({ count: 0, players: 0, popPct: 0.5 })).toBeCloseTo(0.005);
  });

  it('con muchos jugadores manda el dato real', () => {
    const s = blendedShare({ count: 10, players: 10_000, popPct: 30 });
    expect(s).toBeLessThan(0.002);
    expect(levelForShare(s).key).toBe('raro');
  });

  it('con K jugadores reales pesa mitad y mitad', () => {
    const k = RARITY.priorWeight;
    const s = blendedShare({ count: k * 0.1, players: k, popPct: 30 });
    expect(s).toBeCloseTo((0.1 + 0.3) / 2);
  });

  it('una respuesta estimada como rara se vuelve común si todos la dan', () => {
    let players = 0;
    let count = 0;
    const levels: string[] = [];
    for (let i = 0; i < 200; i++) {
      levels.push(levelForShare(blendedShare({ count, players, popPct: 0.1 })).key);
      players++;
      count++;
    }
    expect(levels[0]).toBe('raro');
    expect(levels[199]).toBe('barro');
  });

  it('acota valores raros', () => {
    expect(blendedShare({ count: 5, players: 2, popPct: 150 })).toBeLessThanOrEqual(1);
    expect(blendedShare({ count: 0, players: 0, popPct: 10, priorWeight: 0 })).toBeCloseTo(0.1);
  });
});

describe('depthTitle', () => {
  it('elige el título según los metros', () => {
    expect(depthTitle(0)).toBe('Apenas rasguñaste la superficie');
    expect(depthTitle(1000)).toBe('Pozo de balde');
    expect(depthTitle(12_300)).toBe('Más hondo que el pozo más hondo del mundo');
    expect(depthTitle(69_999)).toBe('Nadando en el magma');
    expect(depthTitle(70_000)).toBe('Hasta el fondo de todo');
  });
});
