import { NextRequest, NextResponse } from 'next/server';
import { describe, expect, it } from 'vitest';
import { RULES } from '@/config';
import { BANK } from '@/data/bank';
import { getResults, getToday, nextQuestion, submitAnswer } from '@/server/game';
import {
  openPlay,
  openRoundCookie,
  PLAY_COOKIE,
  PlayCookieSync,
  ROUND_COOKIE,
  RoundCookieSync,
  sealPlay,
  sealRound,
} from '@/server/play-cookie';
import { MemoryStore } from '@/server/store/memory';
import type { PlaySnapshot } from '@/server/store/types';
import { nextRoundQuestion, startRound, unlimitedAnswer } from '@/server/unlimited';

const T0 = new Date('2026-12-18T15:00:00Z');
const PLAYER = '0c7d3a52-4b1e-4f7a-a1d2-3e4f5a6b7c8d';
const day1 = BANK[0];

function snapshot(over: Partial<PlaySnapshot> = {}): PlaySnapshot {
  return {
    playerId: PLAYER,
    day: '2026-12-18',
    currentIndex: 1,
    servedAt: null,
    score: 30,
    startedAt: T0,
    finishedAt: null,
    rev: 3,
    answers: [
      {
        qIndex: 0,
        rawAnswer: 'Cuarzo',
        answerId: 'cuarzo',
        level: 3,
        points: 30,
        rarity: 0.08,
        timedOut: false,
        fuzzy: false,
        servedAt: T0,
        answeredAt: new Date(T0.getTime() + 4000),
      },
    ],
    ...over,
  };
}

describe('cookie de la partida (modo sin base)', () => {
  it('ida y vuelta: lo que se guarda es lo que vuelve', () => {
    const snap = snapshot();
    expect(openPlay(sealPlay(snap), PLAYER)).toEqual(snap);
  });

  it('no se puede leer: no lleva texto en claro', () => {
    const token = sealPlay(snapshot());
    expect(token).not.toContain('Cuarzo');
    expect(Buffer.from(token, 'base64url').toString('latin1')).not.toContain('cuarzo');
  });

  it('si la tocan, de otro jugador o basura → se descarta', () => {
    const token = sealPlay(snapshot());
    const bytes = Buffer.from(token, 'base64url');
    bytes[bytes.length - 1] ^= 1;
    expect(openPlay(bytes.toString('base64url'), PLAYER)).toBeNull();
    expect(openPlay(token, '11111111-2222-4333-a444-555555555555')).toBeNull();
    expect(openPlay('basura', PLAYER)).toBeNull();
    expect(openPlay(undefined, PLAYER)).toBeNull();
    expect(openPlay('a'.repeat(7000), PLAYER)).toBeNull();
  });

  it('entra holgada en una cookie (< 4 KB) con 7 respuestas largas', () => {
    const long = 'x'.repeat(RULES.maxAnswerLength);
    const answers = Array.from({ length: 7 }, (_, q) => ({ ...snapshot().answers[0], qIndex: q, rawAnswer: long }));
    expect(sealPlay(snapshot({ answers, currentIndex: 7 })).length).toBeLessThan(3000);
  });
});

/** Simula una llamada a la API en una instancia: trae la cookie, corre, devuelve la nueva. */
async function call<T>(
  store: MemoryStore,
  cookie: string | undefined,
  now: Date,
  fn: () => Promise<T>,
): Promise<{ data: T; cookie: string | undefined }> {
  const req = new NextRequest('https://lo-raro.test/api/play/next', {
    headers: cookie ? { cookie: `${PLAY_COOKIE}=${cookie}` } : {},
  });
  const sync = new PlayCookieSync(store, PLAYER);
  sync.restore(req);
  const data = await fn();
  const res = NextResponse.json({});
  sync.save(res, now);
  return { data, cookie: res.cookies.get(PLAY_COOKIE)?.value ?? cookie };
}

describe('partida que salta entre instancias', () => {
  it('sigue donde quedó aunque cada llamada caiga en un servidor distinto', async () => {
    let cookie: string | undefined;
    let t = T0.getTime();
    const answers = ['Cuarzo', 'zzzz', 'Waka Waka'];
    for (let i = 0; i < answers.length; i++) {
      // Cada pregunta y cada respuesta, en una instancia nueva (memoria vacía).
      const a = new MemoryStore();
      const served = await call(a, cookie, new Date(t), () => nextQuestion(a, PLAYER, { now: new Date(t) }));
      expect(served.data.type).toBe('question');
      if (served.data.type === 'question') expect(served.data.question.index).toBe(i);
      cookie = served.cookie;
      t += 3000;
      const b = new MemoryStore();
      // «zzzz» no está en la lista: se manda como último intento para cerrar la pregunta.
      const answered = await call(b, cookie, new Date(t), () =>
        submitAnswer(b, PLAYER, i, answers[i], new Date(t), { final: answers[i] === 'zzzz' }),
      );
      expect(answered.data.type === 'result' && answered.data.result.index).toBe(i);
      cookie = answered.cookie;
      t += 1000;
    }
    const c = new MemoryStore();
    const today = await call(c, cookie, new Date(t), () => getToday(c, PLAYER, new Date(t)));
    expect(today.data.status).toBe('playing');
    expect(today.data.answered).toHaveLength(answers.length);
    expect(today.data.answered[1].level).toBe(0); // «zzzz» no vale
  });

  it('reenviar una cookie vieja no deja volver a responder (en la misma instancia)', async () => {
    const store = new MemoryStore();
    let t = T0.getTime();
    const s1 = await call(store, undefined, new Date(t), () => nextQuestion(store, PLAYER, { now: new Date(t) }));
    const before = s1.cookie;
    t += 3000;
    await call(store, before, new Date(t), () => submitAnswer(store, PLAYER, 0, 'zzzz', new Date(t), { final: true }));
    // Con la cookie de antes de responder, la pregunta 0 ya está respondida.
    t += 1000;
    const again = await call(store, before, new Date(t), () => submitAnswer(store, PLAYER, 0, 'Cuarzo', new Date(t)));
    expect(again.data.type === 'result' && again.data.result.level).toBe(0);
    expect(again.data.type === 'result' && again.data.result.raw).toBe('zzzz');
    const n = await call(store, before, new Date(t), () => nextQuestion(store, PLAYER, { now: new Date(t) }));
    expect(n.data.type === 'question' && n.data.question.index).toBe(1);
  });

  it('cargar la partida desde la cookie no vuelve a contar sus respuestas', async () => {
    const a = new MemoryStore();
    let t = T0.getTime();
    let { cookie } = await call(a, undefined, new Date(t), () => nextQuestion(a, PLAYER, { now: new Date(t) }));
    t += 3000;
    ({ cookie } = await call(a, cookie, new Date(t), () => submitAnswer(a, PLAYER, 0, 'Cuarzo', new Date(t))));
    const counted = await a.getDayStats('2026-12-18');
    expect(counted.players.get(0)).toBe(1);

    const b = new MemoryStore();
    await call(b, cookie, new Date(t), () => getToday(b, PLAYER, new Date(t)));
    const stats = await b.getDayStats('2026-12-18');
    expect(stats.players.get(0) ?? 0).toBe(0);
  });

  it('al terminar, los resultados salen de la cookie en cualquier instancia', async () => {
    let cookie: string | undefined;
    let t = T0.getTime();
    for (let i = 0; i < RULES.questionsPerDay; i++) {
      const a = new MemoryStore();
      ({ cookie } = await call(a, cookie, new Date(t), () => nextQuestion(a, PLAYER, { now: new Date(t) })));
      t += 2000;
      const b = new MemoryStore();
      ({ cookie } = await call(b, cookie, new Date(t), () =>
        submitAnswer(b, PLAYER, i, day1.questions[i].answers[0].text, new Date(t)),
      ));
      t += 1000;
    }
    const c = new MemoryStore();
    const res = await call(c, cookie, new Date(t), () => getResults(c, PLAYER, new Date(t)));
    expect(res.data.items).toHaveLength(RULES.questionsPerDay);
    expect(res.data.score).toBeGreaterThan(0);
    expect(res.data.items.every((it) => it.points > 0)).toBe(true);
  });
});

/* ───────────── partida ilimitada sin base ───────────── */

async function callRound<T>(store: MemoryStore, cookie: string | undefined, fn: () => Promise<T>) {
  const req = new NextRequest('https://lo-raro.test/api/ilimitado/next', {
    headers: cookie ? { cookie: `${ROUND_COOKIE}=${cookie}` } : {},
  });
  const sync = new RoundCookieSync(store, PLAYER);
  sync.restore(req);
  const data = await fn();
  const res = NextResponse.json({});
  sync.save(res);
  return { data, cookie: res.cookies.get(ROUND_COOKIE)?.value ?? cookie };
}

describe('partida ilimitada en la cookie', () => {
  it('se cifra, y si la tocan o es de otro jugador no sirve', async () => {
    const store = new MemoryStore();
    const r = await startRound(store, PLAYER, [], T0);
    const snap = store.exportRound(PLAYER)!;
    expect(snap.id).toBe(r.round);
    const token = sealRound(snap);
    expect(token).not.toContain(snap.questions[0]);
    expect(openRoundCookie(token, PLAYER)).toEqual(snap);
    expect(openRoundCookie(token, '1c7d3a52-4b1e-4f7a-a1d2-3e4f5a6b7c8d')).toBeNull();
    const bytes = Buffer.from(token, 'base64url');
    bytes[bytes.length - 1] ^= 1;
    expect(openRoundCookie(bytes.toString('base64url'), PLAYER)).toBeNull();
    // La cookie de la partida del día no sirve como partida ilimitada (y al revés).
    expect(openRoundCookie(sealPlay(snapshot()), PLAYER)).toBeNull();
    expect(openPlay(token, PLAYER)).toBeNull();
  });

  it('sigue donde quedó aunque cada llamada caiga en otra instancia, y no se puede rebobinar', async () => {
    let t = T0.getTime();
    const a = new MemoryStore();
    const started = await callRound(a, undefined, () => startRound(a, PLAYER, [], new Date(t)));
    if (started.data.type !== 'question') throw new Error('debería servir una pregunta');
    const id = started.data.round;
    const before = started.cookie;
    t += 2000;
    const b = new MemoryStore();
    const answered = await callRound(b, before, () =>
      unlimitedAnswer(b, PLAYER, id, 0, '', { pass: true }, new Date(t)),
    );
    expect(answered.data.type).toBe('result');
    t += 500;
    const c = new MemoryStore();
    const next = await callRound(c, answered.cookie, () => nextRoundQuestion(c, PLAYER, id, new Date(t)));
    expect(next.data.type === 'question' && next.data.question.index).toBe(1);

    // En la misma instancia, la cookie vieja (de antes de responder) no vuelve atrás.
    t += 500;
    await expect(
      callRound(b, before, () => unlimitedAnswer(b, PLAYER, id, 0, 'Oro', {}, new Date(t))),
    ).rejects.toThrow(/ya pasó/);
  });
});
