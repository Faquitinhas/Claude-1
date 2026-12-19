import { describe, expect, it } from 'vitest';
import { LEVELS } from '@/config';
import { estimatePops, parsePin, startLevel, typicalPct } from '@/lib/estimate';

const keys = (pops: number[]) => pops.map((p) => startLevel(p).key);

describe('nivel de arranque (escalera por puesto)', () => {
  const count = (k: string[], key: string) => k.filter((x) => x === key).length;

  it('escalera normal: barro, piedra y después cada vez más raro, nunca sube con el puesto', () => {
    const k = keys(estimatePops(Array(40).fill(null)));
    expect(k.slice(0, 3)).toEqual(['barro', 'piedra', 'brilla']);
    const order: string[] = LEVELS.map((l) => l.key);
    for (let i = 1; i < k.length; i++) expect(order.indexOf(k[i])).toBeGreaterThanOrEqual(order.indexOf(k[i - 1]));
    expect(k[k.length - 1]).toBe('raro');
  });

  it('en cualquier largo, ¡Lo Raro! es solo la punta más escondida de la lista', () => {
    for (const n of [30, 50, 84, 127, 229, 587]) {
      const k = keys(estimatePops(Array(n).fill(null)));
      expect(k[0], `n=${n}`).toBe('barro');
      expect(k[1], `n=${n}`).toBe('piedra');
      const share = (key: string) => count(k, key) / n;
      expect(share('raro'), `n=${n}`).toBeGreaterThan(0.08);
      expect(share('raro'), `n=${n}`).toBeLessThan(0.18);
      expect(share('oro'), `n=${n}`).toBeGreaterThan(0.3);
      expect(share('cristal'), `n=${n}`).toBeGreaterThan(0.25);
      expect(share('brilla'), `n=${n}`).toBeGreaterThan(0.04);
    }
  });

  it('la cola no se achica con el largo: el puesto 20 de una lista larga no es raro', () => {
    const long = estimatePops(Array(300).fill(null));
    expect(startLevel(long[19]).key).toBe('brilla');
    expect(startLevel(long[60]).key).toBe('cristal');
  });

  it('escalera plana: los tres primeros arrancan en Piedra nomás', () => {
    const pops = estimatePops(Array(40).fill(null), { ladder: 'plana' });
    expect(keys(pops).slice(0, 4)).toEqual(['piedra', 'piedra', 'piedra', 'brilla']);
  });

  it('escalera dispersa: nadie arranca arriba de ¡Algo brilla!', () => {
    const k = keys(estimatePops(Array(100).fill(null), { ladder: 'dispersa', total: 80 }));
    expect(k[0]).toBe('brilla');
    expect(k.filter((x) => x === 'barro' || x === 'piedra')).toEqual([]);
    expect(count(k, 'raro')).toBeLessThanOrEqual(12);
  });

  it('si el total es bajo, los primeros arrancan más abajo pero mantienen el orden', () => {
    const low = estimatePops(Array(40).fill(null), { total: 66 });
    const normal = estimatePops(Array(40).fill(null));
    expect(low[0]).toBeLessThan(normal[0]);
    expect(keys(low).slice(0, 2)).toEqual(['barro', 'piedra']);
  });

  it('respeta lo fijado a mano y estima el resto por puesto', () => {
    const pins = [null, parsePin('raro'), null, parsePin('12'), null];
    const pops = estimatePops(pins);
    expect(pops[1]).toBe(typicalPct(5));
    expect(pops[3]).toBe(12);
    expect(keys(pops)).toEqual(['barro', 'raro', 'piedra', 'piedra', 'brilla']);
  });
});

describe('parsePin', () => {
  it('entiende números y niveles (por clave o por nombre)', () => {
    expect(parsePin('9')).toBe(9);
    expect(parsePin('2,5')).toBe(2.5);
    expect(parsePin('piedra')).toBe(typicalPct(1));
    expect(parsePin('Piedra nomás')).toBe(typicalPct(1));
    expect(parsePin('¡Algo brilla!')).toBe(typicalPct(2));
    expect(parsePin(LEVELS[5].name)).toBe(typicalPct(5));
  });

  it('rechaza lo que no entiende', () => {
    expect(parsePin('mucho')).toBeNull();
    expect(parsePin('150')).toBeNull();
    expect(parsePin('')).toBeNull();
  });

  it('el valor típico de cada nivel cae dentro de ese nivel', () => {
    LEVELS.forEach((l, i) => expect(startLevel(typicalPct(i)).key).toBe(l.key));
  });
});
