import { createHash } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { LEVELS, RARITY, RATE_LIMITS, RULES } from '@/config';
import { BANK } from '@/data/bank';
import { deleteCustomDay, getSchedule, saveCustomDay } from '@/server/admin';
import { getDaySet } from '@/server/days';
import { HttpError } from '@/server/http';
import {
  getResults,
  getToday,
  nextQuestion,
  practiceAnswer,
  practiceDays,
  practiceSet,
  submitAnswer,
} from '@/server/game';
import { enforceRateLimit } from '@/server/ratelimit';
import { MemoryStore } from '@/server/store/memory';
import { createSql, PostgresStore } from '@/server/store/postgres';
import type { Store } from '@/server/store/types';
import type { AnswerPayload, PracticeAnswerPayload } from '@/lib/api-types';

/** El intento cerró la pregunta (no fue un «seguí probando»). */
function closed<T extends AnswerPayload | PracticeAnswerPayload>(r: T): Extract<T, { type: 'result' }> {
  if (r.type !== 'result') throw new Error(`se esperaba un resultado y vino: ${JSON.stringify(r)}`);
  return r as Extract<T, { type: 'result' }>;
}

function retried<T extends AnswerPayload | PracticeAnswerPayload>(r: T): Extract<T, { type: 'retry' }> {
  if (r.type !== 'retry') throw new Error(`se esperaba «seguí probando» y vino: ${JSON.stringify(r)}`);
  return r as Extract<T, { type: 'retry' }>;
}

// 12:00 en Montevideo del día 1 (lanzamiento).
const T0 = new Date('2026-12-18T15:00:00Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const LIMIT = RULES.secondsPerQuestion * 1000;
const PENALTY = RULES.missPenaltySec * 1000;
const day1 = BANK[0];

/** Ids de jugador estables con forma de UUID (Postgres los guarda como uuid). */
const uuids = new Map<string, string>();
function pid(name: string): string {
  let id = uuids.get(name);
  if (!id) {
    const h = createHash('sha1').update(name).digest('hex');
    id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
    uuids.set(name, id);
  }
  return id;
}

/**
 * Los tests corren contra la memoria siempre y, si hay TEST_DATABASE_URL, también
 * contra Postgres (la base se vacía antes de cada test: usá una base de prueba).
 */
const PG_URL = process.env.TEST_DATABASE_URL;
const pgSql = PG_URL ? createSql(PG_URL) : null;
afterAll(async () => {
  await pgSql?.end();
});

const backends: [string, () => Promise<Store>][] = [['memoria', async () => new MemoryStore()]];
if (pgSql) {
  backends.push([
    'postgres',
    async () => {
      await pgSql.unsafe(
        'truncate plays, play_answers, question_totals, answer_counts, rejected_answers, custom_days, rate_limits restart identity cascade',
      );
      return new PostgresStore(pgSql);
    },
  ]);
}

describe.each(backends)('store: %s', (_name, makeStore) => {
  let store: Store;
  beforeEach(async () => {
    store = await makeStore();
  });

  async function expectHttp(p: Promise<unknown>, status: number) {
    await expect(p).rejects.toBeInstanceOf(HttpError);
    await p.catch((e: HttpError) => expect(e.status).toBe(status));
  }

  /** Juega la excavación completa respondiendo `answers[i]` en cada pregunta. */
  async function playAll(player: string, answers: string[], start = T0) {
    let t = start.getTime();
    for (let i = 0; i < RULES.questionsPerDay; i++) {
      const n = await nextQuestion(store, player, { now: new Date(t) });
      expect(n.type).toBe('question');
      t += 3000;
      const r = await submitAnswer(store, player, i, answers[i] ?? '', new Date(t));
      // Si no la toma, se pasa (para no esperar la mecha).
      if (r.type === 'retry') await submitAnswer(store, player, i, '', new Date(t), { pass: true });
      t += 1000;
    }
    return new Date(t);
  }

  describe('partida del día', () => {
    it('arranca en estado "new" y no manda respuestas válidas al pedir la pregunta', async () => {
      const today = await getToday(store, pid('p1'), T0);
      expect(today.status).toBe('new');
      expect(today.dayNumber).toBe(1);

      const n = await nextQuestion(store, pid('p1'), { now: T0 });
      expect(n.type).toBe('question');
      if (n.type !== 'question') return;
      expect(n.question.index).toBe(0);
      expect(n.question.prompt).toBe(day1.questions[0].prompt);
      expect(n.question.remainingMs).toBe(LIMIT);
      // Nada de la lista de respuestas viaja al cliente.
      const json = JSON.stringify(n);
      expect(json).not.toContain('"answers"');
      expect(json).not.toContain(day1.questions[0].answers[0].text);
    });

    it('el reloj lo lleva el servidor: pedir de nuevo devuelve el tiempo que queda', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      const again = await nextQuestion(store, pid('p1'), { now: at(10_000) });
      expect(again.type === 'question' && again.question.remainingMs).toBe(LIMIT - 10_000);
    });

    it('puntúa una respuesta válida', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      const a = closed(await submitAnswer(store, pid('p1'), 0, 'oro', at(2000)));
      expect(a.result.valid).toBe(true);
      expect(a.result.answerText).toBe('Oro');
      expect(a.result.points).toBeGreaterThan(0);
      expect(a.score).toBe(a.result.points);
    });

    it('no acepta responder otra pregunta ni volver a puntuar una ya respondida', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      await expectHttp(submitAnswer(store, pid('p1'), 3, 'Oro', at(1000)), 409);
      const first = closed(await submitAnswer(store, pid('p1'), 0, 'Oro', at(1000)));
      // Reintento (se cortó internet): devuelve lo mismo, no suma dos veces.
      const replay = closed(await submitAnswer(store, pid('p1'), 0, 'Diamante', at(1500)));
      expect(replay.result.answerText).toBe('Oro');
      expect(replay.score).toBe(first.score);
      // No se puede responder sin pedir la pregunta.
      await expectHttp(submitAnswer(store, pid('p1'), 1, 'Pilsen', at(2000)), 409);
    });

    it('una respuesta que llega tarde vale 0', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      const late = closed(await submitAnswer(store, pid('p1'), 0, 'Oro', at(LIMIT + RULES.graceMs + 1)));
      expect(late.result.timedOut).toBe(true);
      expect(late.result.points).toBe(0);
    });

    it('dentro del margen de gracia todavía cuenta', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      const r = closed(await submitAnswer(store, pid('p1'), 0, 'Oro', at(LIMIT + RULES.graceMs - 100)));
      expect(r.result.timedOut).toBe(false);
      expect(r.result.points).toBeGreaterThan(0);
    });

    it('si cerró la pestaña y volvió tarde, la pregunta vence sola', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      const n = await nextQuestion(store, pid('p1'), { now: at(60_000) });
      expect(n.type).toBe('expired');
      const n2 = await nextQuestion(store, pid('p1'), { now: at(61_000) });
      expect(n2.type === 'question' && n2.question.index).toBe(1);
    });

    it('una sola partida por día: al terminar quedan los resultados', async () => {
      const end = await playAll(pid('p1'), ['Oro', 'Pilsen', 'Waka Waka', 'Pikachu', 'Cancún', 'Luis Suárez', 'Ayrton Senna']);
      const today = await getToday(store, pid('p1'), end);
      expect(today.status).toBe('finished');
      expect(today.results?.items).toHaveLength(7);
      expect(today.results?.score).toBe(today.score);
      expect(today.results?.depth).toBe(today.score * RULES.metersPerPoint);
      const n = await nextQuestion(store, pid('p1'), { now: end });
      expect(n.type).toBe('finished');
      // Reenviar una respuesta ya guardada devuelve lo guardado: no se puede cambiar ni sumar.
      const replay = closed(await submitAnswer(store, pid('p1'), 0, 'Carbón', end));
      expect(replay.result.answerText).toBe('Oro');
      expect(replay.score).toBe(today.score);
    });

    it('los resultados solo se ven al terminar', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      await expectHttp(getResults(store, pid('p1'), at(1000)), 409);
    });

    it('cuanta más gente da la misma respuesta, menos vale', async () => {
      // 80 jugadores dicen "Oro" en la primera pregunta.
      let first: number | null = null;
      let last = 0;
      const estimated: boolean[] = [];
      for (let p = 0; p < 80; p++) {
        await nextQuestion(store, pid(`p${p}`), { now: T0 });
        const r = closed(await submitAnswer(store, pid(`p${p}`), 0, 'Oro', at(1000)));
        if (first === null) first = r.result.points;
        last = r.result.points;
        estimated.push(Boolean(r.result.estimated));
      }
      // Mientras jugaron menos de K, el nivel se marca como estimado.
      expect(estimated.slice(0, RARITY.priorWeight).every(Boolean)).toBe(true);
      expect(estimated.slice(RARITY.priorWeight).some(Boolean)).toBe(false);
      // El que dice algo rarísimo (lo último de la lista) sigue sacando lo máximo.
      await nextQuestion(store, pid('raro'), { now: T0 });
      const rare = closed(await submitAnswer(store, pid('raro'), 0, day1.questions[0].answers.at(-1)!.text, at(1000)));
      expect(last).toBe(LEVELS[0].points); // Barro: todos dijeron lo mismo
      expect(first).toBeLessThanOrEqual(LEVELS[1].points);
      expect(rare.result.points).toBe(LEVELS[LEVELS.length - 1].points);
      expect(rare.result.share).toBeLessThan(LEVELS[LEVELS.length - 2].minPct / 100);
    });

    it('los resultados muestran lo más dado, lo raro de otros y lo que nadie dijo', async () => {
      const answers = (x: string) => [x, 'Pilsen', 'Waka Waka', 'Pikachu', 'Cancún', 'Luis Suárez', 'Ayrton Senna'];
      let t = T0;
      for (let p = 0; p < 5; p++) t = await playAll(pid(`a${p}`), answers('Oro'), t);
      t = await playAll(pid('b'), answers('Murciélago'), t);
      const end = await playAll(pid('me'), answers('Carbón'), t);
      const res = await getResults(store, pid('me'), end);
      const q0 = res.items[0];
      expect(q0.players).toBe(7);
      expect(q0.sameCount).toBe(1);
      expect(q0.mostGiven?.text).toBe('Oro');
      expect(q0.mostGiven?.count).toBe(5);
      expect(q0.rarestGiven.map((r) => r.text)).toEqual(['Murciélago']);
      expect(q0.unfound.length).toBeGreaterThan(0);
      expect(q0.unfound).not.toContain('Oro');
      expect(res.summary.finished).toBe(7);
    });
  });

  describe('reintentos', () => {
    it('si no está en la lista, avisa y la pregunta sigue abierta', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      const miss = retried(await submitAnswer(store, pid('p1'), 0, 'una cosa que no existe', at(2000)));
      expect(miss.suggestion).toBeNull();
      expect(miss.raw).toBe('una cosa que no existe');
      expect(miss.score).toBe(0);
      expect(miss.penaltyMs).toBe(PENALTY);
      // Sigue siendo la misma pregunta, pero el error quemó mecha.
      const again = await nextQuestion(store, pid('p1'), { now: at(4000) });
      expect(again.type === 'question' && again.question.index).toBe(0);
      expect(again.type === 'question' && again.question.remainingMs).toBe(LIMIT - 4000 - PENALTY);
      // Y se puede acertar después.
      const hit = closed(await submitAnswer(store, pid('p1'), 0, 'Oro', at(6000)));
      expect(hit.result.answerText).toBe('Oro');
      expect(hit.result.raw).toBe('Oro');
      expect(hit.score).toBe(hit.result.points);
      // El intento fallido queda anotado para el panel admin; el acierto cuenta una sola vez.
      const stats = await store.getDayStats('2026-12-18');
      expect(stats.players.get(0)).toBe(1);
      expect((await store.getRejected('2026-12-18', 10)).map((r) => r.normalized)).toContain('una cosa que no existe');
    });

    it('la mecha quemada no pasa de lo que queda y apura el final', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      // A un segundo del final, un error quema solo ese segundo.
      const miss = retried(await submitAnswer(store, pid('p1'), 0, 'zzqqxx', at(LIMIT - 1000)));
      expect(miss.penaltyMs).toBe(1000);
      // Por el reloj de verdad quedaba medio segundo, pero la mecha ya se apagó:
      // lo que no está en la lista ya no da otro intento, cierra en 0.
      const end = closed(await submitAnswer(store, pid('p1'), 0, 'qqzzxx', at(LIMIT - 500)));
      expect(end.result.points).toBe(0);
      expect(end.result.timedOut).toBe(true);
    });

    it('si se parece a una válida, pregunta «¿Quisiste decir…?» sin gastar la pregunta', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      await submitAnswer(store, pid('p1'), 0, 'Oro', at(1000));
      await nextQuestion(store, pid('p1'), { now: at(2000) });
      const typo = retried(await submitAnswer(store, pid('p1'), 1, 'Plisen', at(3000)));
      expect(typo.suggestion).toBe('Pilsen');
      expect(typo.penaltyMs).toBe(0); // «¿Quisiste decir…?» no quema mecha
      const still = await nextQuestion(store, pid('p1'), { now: at(3500) });
      expect(still.type === 'question' && still.question.remainingMs).toBe(LIMIT - 1500);
      const yes = closed(await submitAnswer(store, pid('p1'), 1, typo.suggestion!, at(4000)));
      expect(yes.result.answerText).toBe('Pilsen');
      expect(yes.result.fuzzy).toBe(false);
    });

    it('plural o letra repetida: es la misma palabra, la toma sin preguntar', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      const r = closed(await submitAnswer(store, pid('p1'), 0, 'diamantes', at(1000)));
      expect(r.result.answerText).toBe('Diamante');
    });

    it('cuando se acaba la mecha: la parecida vale, lo que no está en la lista no', async () => {
      await nextQuestion(store, pid('a'), { now: T0 });
      const typo = closed(await submitAnswer(store, pid('a'), 0, 'Diamnte', at(LIMIT), { final: true }));
      expect(typo.result.answerText).toBe('Diamante');
      expect(typo.result.fuzzy).toBe(true);

      await nextQuestion(store, pid('b'), { now: T0 });
      const miss = closed(await submitAnswer(store, pid('b'), 0, 'zzzz', at(LIMIT - 500), { final: true }));
      expect(miss.result.points).toBe(0);
      expect(miss.result.timedOut).toBe(true);
      expect(miss.result.raw).toBe('zzzz');

      // Aunque el cliente no avise, pasado el tiempo ya no hay reintento.
      await nextQuestion(store, pid('c'), { now: T0 });
      const late = closed(await submitAnswer(store, pid('c'), 0, 'zzzz', at(LIMIT + 1000)));
      expect(late.result.timedOut).toBe(true);

      await nextQuestion(store, pid('d'), { now: T0 });
      const empty = closed(await submitAnswer(store, pid('d'), 0, '', at(LIMIT), { final: true }));
      expect(empty.result.raw).toBe('');
      expect(empty.result.timedOut).toBe(true);
    });

    it('pasar cierra la pregunta con 0 y no cuenta como «se te acabó el tiempo»', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      const r = closed(await submitAnswer(store, pid('p1'), 0, 'lo que sea', at(3000), { pass: true }));
      expect(r.result.points).toBe(0);
      expect(r.result.raw).toBe('');
      expect(r.result.timedOut).toBe(false);
      const n = await nextQuestion(store, pid('p1'), { now: at(4000) });
      expect(n.type === 'question' && n.question.index).toBe(1);
    });

    it('un texto vacío antes de tiempo no gasta la pregunta', async () => {
      await nextQuestion(store, pid('p1'), { now: T0 });
      retried(await submitAnswer(store, pid('p1'), 0, '   ', at(1000)));
      const n = await nextQuestion(store, pid('p1'), { now: at(2000) });
      expect(n.type === 'question' && n.question.index).toBe(0);
    });
  });

  describe('modo práctica', () => {
    it('solo días anteriores', async () => {
      expect(practiceDays(T0)).toEqual([]);
      await expectHttp(practiceSet(store, '2026-12-18', T0), 403);
      await expectHttp(practiceSet(store, '2026-12-17', at(86_400_000)), 404);
      await expectHttp(practiceSet(store, pid('ayer'), at(86_400_000)), 400);
    });

    it('muestra enunciados sin respuestas y corrige contra los datos de ese día', async () => {
      const end = await playAll(pid('p1'), ['Oro', 'Pilsen', 'Waka Waka', 'Pikachu', 'Cancún', 'Luis Suárez', 'Ayrton Senna']);
      const tomorrow = at(86_400_000);
      expect(practiceDays(tomorrow).map((d) => d.day)).toEqual(['2026-12-18']);
      const set = await practiceSet(store, '2026-12-18', tomorrow);
      expect(set.questions).toHaveLength(7);
      expect(JSON.stringify(set)).not.toContain('"answers"');
      const { result: r } = closed(await practiceAnswer(store, '2026-12-18', 0, 'Oro', tomorrow));
      expect(r.valid).toBe(true);
      expect(r.players).toBe(2); // el que jugó + vos
      expect(r.sameCount).toBe(2);
      // Igual que en el juego: lo que no está avisa y lo parecido sugiere.
      expect(retried(await practiceAnswer(store, '2026-12-18', 1, 'zzzz', tomorrow)).suggestion).toBeNull();
      expect(retried(await practiceAnswer(store, '2026-12-18', 1, 'Plisen', tomorrow)).suggestion).toBe('Pilsen');
      const fin = closed(await practiceAnswer(store, '2026-12-18', 1, 'zzzz', tomorrow, { final: true }));
      expect(fin.result.points).toBe(0);
      // No guarda nada.
      const stats = await store.getDayStats('2026-12-18');
      expect(stats.players.get(0)).toBe(1);
      expect(end.getTime()).toBeGreaterThan(T0.getTime());
    });
  });

  describe('panel admin', () => {
    const custom = {
      questions: Array.from({ length: 7 }, (_, i) => ({
        prompt: `Pregunta de prueba número ${i + 1}`,
        category: 'Prueba',
        answers: Array.from({ length: 12 }, (_, k) => ({ text: `Respuesta ${String.fromCharCode(65 + k)}${i}`, pop: 5 })),
      })),
    };

    it('guarda un día personalizado y el juego lo usa', async () => {
      const tomorrow = '2026-12-19';
      await saveCustomDay(store, tomorrow, custom, T0);
      const { set, source } = await getDaySet(store, tomorrow);
      expect(source.kind).toBe('custom');
      expect(set.questions[0].prompt).toBe('Pregunta de prueba número 1');
      const schedule = await getSchedule(store, T0);
      expect(schedule.rows.find((r) => r.day === tomorrow)?.source).toBe('custom');
      await deleteCustomDay(store, tomorrow, T0);
      expect((await getDaySet(store, tomorrow)).source.kind).toBe('bank');
    });

    it('valida el set y no deja tocar días pasados ni hoy si ya se jugó', async () => {
      await expectHttp(saveCustomDay(store, '2026-12-19', { questions: custom.questions.slice(0, 3) }, T0), 422);
      await expectHttp(saveCustomDay(store, '2026-12-17', custom, T0), 409);
      await nextQuestion(store, pid('p1'), { now: T0 });
      await expectHttp(saveCustomDay(store, '2026-12-18', custom, T0), 409);
    });
  });

  describe('rate limit', () => {
    it('corta después del límite', async () => {
      const rule = RATE_LIMITS.answer;
      for (let i = 0; i < rule.limit; i++) await enforceRateLimit(store, pid('k'), rule, T0);
      await expectHttp(enforceRateLimit(store, pid('k'), rule, T0), 429);
      // Ventana nueva: vuelve a dejar.
      await enforceRateLimit(store, pid('k'), rule, new Date(T0.getTime() + rule.windowSec * 1000));
    });
  });
});
