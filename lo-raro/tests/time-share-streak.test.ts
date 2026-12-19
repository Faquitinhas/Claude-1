import { describe, expect, it } from 'vitest';
import { buildShareText } from '@/lib/share';
import { EMPTY_STREAK, liveStreak, recordPlayed } from '@/lib/streak';
import {
  addDays,
  dayNumber,
  diffDays,
  formatDayLong,
  isDayKey,
  nextDayStartMs,
  startOfDayMs,
  todayKey,
} from '@/lib/time';
import { formatShare } from '@/lib/format';

describe('fechas de Montevideo', () => {
  it('el día cambia a las 00:00 de Montevideo (03:00 UTC)', () => {
    expect(todayKey(Date.parse('2026-12-18T02:59:59Z'))).toBe('2026-12-17');
    expect(todayKey(Date.parse('2026-12-18T03:00:00Z'))).toBe('2026-12-18');
  });

  it('calcula la próxima medianoche', () => {
    const now = Date.parse('2026-12-18T15:00:00Z');
    expect(new Date(nextDayStartMs(now)).toISOString()).toBe('2026-12-19T03:00:00.000Z');
    expect(new Date(startOfDayMs('2027-01-01')).toISOString()).toBe('2027-01-01T03:00:00.000Z');
  });

  it('suma y resta días cruzando meses y años', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(diffDays('2026-12-18', '2027-01-17')).toBe(30);
  });

  it('numera las excavaciones desde el lanzamiento', () => {
    expect(dayNumber('2026-12-18')).toBe(1);
    expect(dayNumber('2026-12-25')).toBe(8);
  });

  it('valida claves de día', () => {
    expect(isDayKey('2026-12-18')).toBe(true);
    expect(isDayKey('2026-02-30')).toBe(false);
    expect(isDayKey('18/12/2026')).toBe(false);
  });

  it('formatea en español', () => {
    expect(formatDayLong('2026-12-18')).toBe('viernes, 18 de diciembre');
  });
});

describe('texto para compartir', () => {
  it('no tiene spoilers y usa emojis por nivel', () => {
    const text = buildShareText({ dayNumber: 12, score: 345, levels: [6, 5, 2, 1, 0, 3, 4], streak: 4 });
    expect(text).toContain('#12');
    expect(text).toContain('3.450 m');
    expect(text).toContain('70.000');
    expect(text).toContain('345/7.000 pts');
    expect(text).toContain('🟪🟨⬜🟫⬛🟧🟦');
    expect(text).toContain('🔥 4');
  });
});

describe('racha', () => {
  it('suma días consecutivos y se corta si salteás uno', () => {
    let s = recordPlayed(EMPTY_STREAK, '2026-12-18', 100);
    s = recordPlayed(s, '2026-12-19', 200);
    s = recordPlayed(s, '2026-12-20', 300);
    expect(s.current).toBe(3);
    expect(s.best).toBe(3);
    s = recordPlayed(s, '2026-12-22', 50);
    expect(s.current).toBe(1);
    expect(s.best).toBe(3);
  });

  it('es idempotente en el mismo día', () => {
    let s = recordPlayed(EMPTY_STREAK, '2026-12-18', 100);
    s = recordPlayed(s, '2026-12-18', 100);
    expect(s.current).toBe(1);
  });

  it('la racha visible se apaga si no jugaste ayer ni hoy', () => {
    const s = recordPlayed(EMPTY_STREAK, '2026-12-18', 100);
    expect(liveStreak(s, '2026-12-19')).toBe(1);
    expect(liveStreak(s, '2026-12-20')).toBe(0);
  });
});

describe('formatShare', () => {
  it('formatea porcentajes', () => {
    expect(formatShare(0.31)).toBe('31 %');
    expect(formatShare(0.0734)).toBe('7,3 %');
    expect(formatShare(0)).toBe('0 %');
    // Trunca: nunca muestra un número que cruce el umbral del nivel.
    expect(formatShare(0.1196)).toBe('11,9 %');
    expect(formatShare(0.12)).toBe('12 %');
    expect(formatShare(0.29)).toBe('29 %');
    expect(formatShare(0.0299)).toBe('2,9 %');
  });
});
