import { describe, expect, it } from 'vitest';
import { RULES } from '@/config';
import { BANK } from '@/data/bank';
import { validateDaySet } from '@/lib/bank-types';
import { compileQuestion, matchAnswer } from '@/lib/match';

describe('banco de preguntas', () => {
  it('tiene 30 días de 7 preguntas', () => {
    expect(BANK).toHaveLength(30);
    for (const set of BANK) expect(set.questions).toHaveLength(RULES.questionsPerDay);
  });

  it('cada set pasa la validación (30+ respuestas, sin choques, pop válida)', () => {
    for (const set of BANK) {
      expect(validateDaySet(set, { questionsPerDay: RULES.questionsPerDay, minAnswers: 30 }), set.id).toEqual([]);
    }
  });

  it('no repite preguntas entre días', () => {
    const ids = BANK.flatMap((s) => s.questions.map((q) => q.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(210);
  });

  it('no repite categoría dentro de un mismo día', () => {
    for (const set of BANK) {
      const cats = set.questions.map((q) => q.category);
      expect(new Set(cats).size, set.id).toBe(cats.length);
    }
  });

  it('el día 1 arranca en la mina', () => {
    expect(BANK[0].questions.map((q) => q.id)).toContain('mina');
  });

  it('cada respuesta y cada alias se reconoce como sí misma, y los señuelos se rechazan', () => {
    const problems: string[] = [];
    for (const set of BANK) {
      for (const q of set.questions) {
        const compiled = compileQuestion(q.answers, q.decoys ?? []);
        for (const a of q.answers) {
          for (const form of [a.text, ...(a.aliases ?? [])]) {
            const r = matchAnswer(compiled, form);
            if (!r.ok || r.answerId !== a.id) {
              problems.push(`${q.id}: «${form}» → ${r.ok ? r.answerId : r.reason} (esperaba ${a.id})`);
            }
          }
        }
        for (const d of q.decoys ?? []) {
          const r = matchAnswer(compiled, d);
          if (r.ok) problems.push(`${q.id}: el señuelo «${d}» se aceptó como ${r.answerId}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('la popularidad estimada de cada pregunta es razonable', () => {
    for (const set of BANK) {
      for (const q of set.questions) {
        const sum = q.answers.reduce((acc, a) => acc + a.pop, 0);
        expect(sum, q.id).toBeGreaterThan(50);
        expect(sum, q.id).toBeLessThanOrEqual(100.5);
        // La primera respuesta es la más común.
        expect(q.answers[0].pop, q.id).toBe(Math.max(...q.answers.map((a) => a.pop)));
      }
    }
  });
});
