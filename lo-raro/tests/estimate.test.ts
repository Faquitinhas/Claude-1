import { describe, expect, it } from 'vitest';
import { LEVELS } from '@/config';
import { estimatePops, parsePin, startLevel, typicalPct } from '@/lib/estimate';

const keys = (pops: number[]) => pops.map((p) => startLevel(p).key);

describe('nivel de arranque (escalera por puesto)', () => {
  it('escalera normal: barro, piedra, varias brilla y cristal, y la cola mitad oro, mitad raro', () => {
    const k = keys(estimatePops(Array(40).fill(null)));
    expect(k.slice(0, 3)).toEqual(['barro', 'piedra', 'brilla']);
    const order: string[] = LEVELS.map((l) => l.key);
    // Nunca sube de nivel con el puesto.
    for (let i = 1; i < k.length; i++) expect(order.indexOf(k[i])).toBeGreaterThanOrEqual(order.indexOf(k[i - 1]));
    expect(k.filter((x) => x === 'brilla').length).toBeGreaterThanOrEqual(3);
    expect(k.filter((x) => x === 'cristal').length).toBeGreaterThanOrEqual(5);
    const tail = k.slice(12);
    expect(tail[0]).toBe('oro');
    expect(tail[tail.length - 1]).toBe('raro');
  });

  it('en cualquier largo, ¡Lo Raro! es solo la parte más escondida de la lista', () => {
    for (const n of [30, 50, 84, 127, 229]) {
      const k = keys(estimatePops(Array(n).fill(null)));
      expect(k[0], `n=${n}`).toBe('barro');
      expect(['piedra', 'brilla'], `n=${n}`).toContain(k[1]);
      const raro = k.filter((x) => x === 'raro').length;
      const oro = k.filter((x) => x === 'oro').length;
      expect(raro / n, `n=${n}`).toBeLessThan(0.7);
      expect(oro / n, `n=${n}`).toBeGreaterThan(0.2);
    }
  });

  it('suma lo esperado y nunca sube con el puesto', () => {
    const pops = estimatePops(Array(90).fill(null), { total: 88 });
    const sum = pops.reduce((a, b) => a + b, 0);
    expect(sum).toBeGreaterThan(86);
    expect(sum).toBeLessThan(90);
    for (let i = 1; i < pops.length; i++) expect(pops[i]).toBeLessThanOrEqual(pops[i - 1]);
  });

  it('escalera plana: los tres primeros arrancan en Piedra nomás', () => {
    const pops = estimatePops(Array(40).fill(null), { ladder: 'plana' });
    expect(keys(pops).slice(0, 4)).toEqual(['piedra', 'piedra', 'piedra', 'brilla']);
  });

  it('escalera dispersa: nadie arranca arriba de ¡Algo brilla!', () => {
    const pops = estimatePops(Array(100).fill(null), { ladder: 'dispersa', total: 80 });
    expect(keys(pops)[0]).toBe('brilla');
    expect(keys(pops).filter((k) => k === 'barro' || k === 'piedra')).toEqual([]);
  });

  it('si el total es bajo, achica la escalera pero mantiene el orden', () => {
    const pops = estimatePops(Array(40).fill(null), { total: 75 });
    expect(pops.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(76);
    expect(keys(pops).slice(0, 2)).toEqual(['barro', 'piedra']);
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
