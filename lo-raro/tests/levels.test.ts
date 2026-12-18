import { describe, expect, it } from 'vitest';
import { LEVELS, MAX_DEPTH, MAX_SCORE, RARITY } from '@/config';
import { blendedShare, depthTitle, levelById, levelForShare, pointsToMeters } from '@/lib/levels';

describe('configuración de niveles', () => {
  it('tiene 6 niveles con los puntajes pedidos', () => {
    expect(LEVELS.map((l) => l.points)).toEqual([10, 15, 30, 60, 85, 100]);
  });

  it('los umbrales bajan de nivel en nivel y el último es 0', () => {
    for (let i = 1; i < LEVELS.length; i++) {
      expect(LEVELS[i].minPct).toBeLessThan(LEVELS[i - 1].minPct);
    }
    expect(LEVELS[LEVELS.length - 1].minPct).toBe(0);
  });

  it('el máximo es 700 puntos y 7.000 m', () => {
    expect(MAX_SCORE).toBe(700);
    expect(MAX_DEPTH).toBe(7000);
    expect(pointsToMeters(345)).toBe(3450);
  });
});

describe('levelForShare', () => {
  const name = (share: number) => levelForShare(share).name;

  it('asigna cada rango a su nivel', () => {
    expect(name(0.6)).toBe('Barro');
    expect(name(0.18)).toBe('Pedregullo');
    expect(name(0.08)).toBe('Cobre');
    expect(name(0.04)).toBe('Cuarzo');
    expect(name(0.015)).toBe('Oro');
    expect(name(0.004)).toBe('Amatista');
    expect(name(0)).toBe('Amatista');
  });

  it('respeta los bordes (intervalos cerrados abajo)', () => {
    expect(name(0.25)).toBe('Barro');
    expect(name(0.2499)).toBe('Pedregullo');
    expect(name(0.12)).toBe('Pedregullo');
    expect(name(0.1199)).toBe('Cobre');
    expect(name(0.06)).toBe('Cobre');
    expect(name(0.03)).toBe('Cuarzo');
    expect(name(0.01)).toBe('Oro');
    expect(name(0.0099)).toBe('Amatista');
  });

  it('nivel 0 es pozo seco', () => {
    expect(levelById(0).points).toBe(0);
    expect(levelById(6).name).toBe('Amatista');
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
    expect(levelForShare(s).name).toBe('Amatista');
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
      levels.push(levelForShare(blendedShare({ count, players, popPct: 0.5 })).name);
      players++;
      count++;
    }
    expect(levels[0]).toBe('Amatista');
    expect(levels[199]).toBe('Barro');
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
    expect(depthTitle(6999)).toBe('Centro de la Tierra');
  });
});
