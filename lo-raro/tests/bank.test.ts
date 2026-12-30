import { describe, expect, it } from 'vitest';
import { RULES } from '@/config';
import { BANK } from '@/data/bank';
import { validateDaySet } from '@/lib/bank-types';
import { startLevel } from '@/lib/estimate';
import { buildKnownWords } from '@/lib/known-words';
import { compileQuestion, matchAnswer } from '@/lib/match';
import { normalize } from '@/lib/normalize';

const QUESTIONS = BANK.flatMap((s) => s.questions);
const KNOWN = buildKnownWords(QUESTIONS);
const COMPILED = new Map(QUESTIONS.map((q) => [q.id, compileQuestion(q.answers, q.decoys ?? [], KNOWN)]));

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
        const compiled = COMPILED.get(q.id)!;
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
        // La primera respuesta es la más común y la lista nunca sube.
        expect(q.answers[0].pop, q.id).toBe(Math.max(...q.answers.map((a) => a.pop)));
        for (let i = 1; i < q.answers.length; i++) expect(q.answers[i].pop, q.id).toBeLessThanOrEqual(q.answers[i - 1].pop);
        // «¡Lo Raro!» es solo la punta más escondida de la lista principal: no cualquier respuesta.
        const main = q.answers.filter((a) => !a.fondo);
        const raras = main.filter((a) => startLevel(a.pop).key === 'raro').length;
        expect(raras / main.length, q.id).toBeLessThan(0.2);
        // Las del fondo van todas al final y arrancan en ¡Lo Raro!.
        const firstDeep = q.answers.findIndex((a) => a.fondo);
        if (firstDeep >= 0) {
          expect(firstDeep, q.id).toBe(main.length);
          for (const a of q.answers.slice(firstDeep)) expect(startLevel(a.pop).key, `${q.id}: ${a.text}`).toBe('raro');
        }
      }
    }
  });

  it('el texto sin sentido no vale en ninguna pregunta', () => {
    const garbage = [
      'asdf', 'asdasd', 'qwerty', 'zxcvb', 'ñlkj', 'aaaa', 'aaaaaaa', 'xxxx', 'xd', 'jaja', 'jajaja', 'jeje',
      'no se', 'nose', 'ni idea', 'cualquier cosa', 'cualquiera', 'ninguno', 'nadie', 'algo', 'todos', 'todas',
      'otro', 'otra', 'no me acuerdo', 'me rindo', 'paso de largo', 'hola', 'chau', 'dale', 'prueba', 'test',
      'fulano', 'bla bla', 'sdfgsdfg', 'la', 'el', 'un', 'de', 'que', '...', '???', '-',
    ];
    const accepted: string[] = [];
    for (const q of QUESTIONS) {
      const c = COMPILED.get(q.id)!;
      for (const g of garbage) {
        const r = matchAnswer(c, g);
        if (r.ok) accepted.push(`${q.id}: «${g}» → ${r.answerId}`);
      }
    }
    expect(accepted).toEqual([]);
  });

  it('una palabra real distinta nunca se "corrige" a una respuesta (solo vale si está tal cual)', () => {
    const realWords = ['perro', 'tierra', 'maria', 'agua', 'brasil', 'argentina', 'silla', 'mundo', 'pais', 'nada', 'mesa', 'casa'];
    const fuzzy: string[] = [];
    for (const q of QUESTIONS) {
      const c = COMPILED.get(q.id)!;
      for (const w of realWords) {
        const r = matchAnswer(c, w);
        if (r.ok && r.kind === 'fuzzy') fuzzy.push(`${q.id}: «${w}» → ${r.answerId}`);
      }
    }
    expect(fuzzy).toEqual([]);
  });

  it('los errores de tipeo comunes se siguen aceptando en la lista principal (≥ 98,5 %), aun con el fondo', () => {
    // Un error por respuesta, determinístico: falta una letra, sobra una, dos cambiadas o tecla vecina.
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const neighbor: Record<string, string> = { a: 's', e: 'r', i: 'o', o: 'i', u: 'y', r: 't', n: 'm', s: 'a', l: 'k', t: 'r', c: 'v', d: 's', m: 'n', p: 'o' };
    const typo = (w: string) => {
      const i = 1 + Math.floor(rand() * (w.length - 2));
      switch (Math.floor(rand() * 4)) {
        case 0: return w.slice(0, i) + w.slice(i + 1);
        case 1: return w.slice(0, i) + (neighbor[w[i]] ?? 'e') + w.slice(i + 1);
        case 2: return w.slice(0, i - 1) + w[i] + w[i - 1] + w.slice(i + 1);
        default: return w.slice(0, i) + w[i] + w.slice(i);
      }
    };
    let total = 0;
    let ok = 0;
    for (const q of QUESTIONS) {
      const c = COMPILED.get(q.id)!;
      for (const a of q.answers) {
        if (a.fondo) continue;
        const n = normalize(a.text);
        if (n.replace(/ /g, '').length < 5 || /\d/.test(n)) continue;
        const t = typo(n);
        if (t === n) continue;
        total++;
        const r = matchAnswer(c, t);
        if (r.ok && r.answerId === a.id) ok++;
      }
    }
    expect(total).toBeGreaterThan(10_000);
    expect(ok / total).toBeGreaterThanOrEqual(0.985);
  });
});

