import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RULES, UNLIMITED } from '@/config';
import { BANK } from '@/data/bank';
import type { UnlimitedNextPayload } from '@/lib/api-types';
import { blendedShare, levelForShare } from '@/lib/levels';
import { _resetPayPalForTests, captureOrder, cleanCode, createOrder, getPaidCapture, PendingPayment } from '@/server/paypal';
import {
  accessPayload,
  accessState,
  canPlay,
  giftedAccount,
  mergePasses,
  requirePlay,
  signPass,
  verifyPass,
} from '@/server/pro';
import { MemoryStore } from '@/server/store/memory';
import { applySchema, createSql, PostgresStore } from '@/server/store/postgres';
import type { Store } from '@/server/store/types';
import { nextRoundQuestion, pickRound, startRound, unlimitedAnswer } from '@/server/unlimited';

const T0 = new Date('2026-12-18T15:00:00Z');
const HOUR = 60 * 60 * 1000;

describe('pase de acceso', () => {
  it('firma y verifica; rechaza cambios', () => {
    const token = signPass({ ts: 1000, tx: '8MC585209K746392H', pa: 2000 });
    expect(verifyPass(token)).toEqual({ ts: 1000, tx: '8MC585209K746392H', pa: 2000 });
    const [v, body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ tx: 'GRATIS12345' })).toString('base64url');
    expect(verifyPass(`${v}.${forged}.${sig}`)).toBeNull();
    expect(verifyPass(`${v}.${body}.${sig.slice(0, -1)}x`)).toBeNull();
    expect(verifyPass('cualquier cosa')).toBeNull();
    expect(verifyPass(null)).toBeNull();
  });

  it('la prueba dura lo configurado', () => {
    const ts = T0.getTime();
    expect(accessState({}, ts)).toBe('none');
    expect(accessState({ ts }, ts + 1)).toBe('trial');
    expect(accessState({ ts }, ts + UNLIMITED.trialHours * HOUR - 1)).toBe('trial');
    expect(accessState({ ts }, ts + UNLIMITED.trialHours * HOUR)).toBe('trial_over');
    expect(accessState({ ts, tx: 'ABC123DEF' }, ts + 1000 * HOUR)).toBe('paid');
    expect(canPlay({ ts }, ts + 1000 * HOUR)).toBe(false);
    expect(() => requirePlay({ ts }, ts + 1000 * HOUR)).toThrow(/Se terminó tu prueba/);
    expect(() => requirePlay({}, ts)).toThrow(/bloqueado/);
  });

  it('al juntar cookie y localStorage gana el pago y la prueba más vieja', () => {
    expect(mergePasses({ ts: 5 }, { ts: 3 })).toEqual({ ts: 3 });
    expect(mergePasses({ ts: 5 }, { tx: 'ABCDEF123', pa: 9 })).toEqual({ ts: 5, tx: 'ABCDEF123', pa: 9 });
    expect(mergePasses(null, null)).toEqual({});
  });

  it('el estado no expone nada de más', () => {
    const p = accessPayload({ ts: T0.getTime() }, { paypal: false, now: T0.getTime() });
    expect(p).toMatchObject({ state: 'trial', gift: false, code: null, priceUsd: UNLIMITED.priceUsd, paypal: false });
    expect(p.trialEndsAt).toBe(T0.getTime() + UNLIMITED.trialHours * HOUR);
  });
});

describe('modo ilimitado de regalo', () => {
  const before = process.env.CUENTAS_ILIMITADAS;
  afterEach(() => {
    if (before === undefined) delete process.env.CUENTAS_ILIMITADAS;
    else process.env.CUENTAS_ILIMITADAS = before;
  });

  it('lo tienen solo las cuentas de la lista (sin importar mayúsculas ni tildes)', () => {
    process.env.CUENTAS_ILIMITADAS = ' Faquitinhas, otro_minero ;Pepé';
    expect(giftedAccount({ usernameKey: 'faquitinhas' })).toBe(true);
    expect(giftedAccount({ usernameKey: 'otro_minero' })).toBe(true);
    expect(giftedAccount({ usernameKey: 'pepe' })).toBe(true);
    expect(giftedAccount({ usernameKey: 'faquitinha' })).toBe(false);
    expect(giftedAccount(null)).toBe(false);
    delete process.env.CUENTAS_ILIMITADAS;
    expect(giftedAccount({ usernameKey: 'faquitinhas' })).toBe(false);
  });

  it('desbloquea sin pago y aunque la prueba se haya terminado', () => {
    const ts = T0.getTime();
    const later = ts + 1000 * HOUR;
    expect(accessState({ ts }, later, true)).toBe('paid');
    expect(canPlay({}, ts, true)).toBe(true);
    expect(() => requirePlay({ ts }, later, true)).not.toThrow();
    const p = accessPayload({ ts }, { paypal: true, now: later, gift: true });
    expect(p).toMatchObject({ state: 'paid', gift: true, code: null, trialEndsAt: null });
  });
});

describe('partidas ilimitadas', () => {
  const today = new Set(BANK[0].questions.map((q) => q.id));

  it('7 preguntas de categorías distintas y nunca las de hoy', () => {
    for (let i = 0; i < 200; i++) {
      const qs = pickRound({ exclude: today });
      expect(qs).toHaveLength(UNLIMITED.questionsPerRound);
      expect(new Set(qs.map((q) => q.category)).size).toBe(qs.length);
      expect(qs.some((q) => today.has(q.id))).toBe(false);
    }
  });

  it('evita las vistas hace poco mientras queden otras', () => {
    const all = BANK.flatMap((s) => s.questions).filter((q) => !today.has(q.id));
    const seen = new Set<string>();
    // Jugando seguido, las primeras partidas no repiten ninguna pregunta.
    for (let i = 0; i < 12; i++) {
      const qs = pickRound({ exclude: today, recent: seen });
      for (const q of qs) {
        expect(seen.has(q.id)).toBe(false);
        seen.add(q.id);
      }
    }
    // Con todo visto, igual arma una partida completa.
    const everything = new Set(all.map((q) => q.id));
    expect(pickRound({ exclude: today, recent: everything })).toHaveLength(UNLIMITED.questionsPerRound);
  });

});

/* ───────────── partidas guardadas, contra los dos almacenamientos ───────────── */

/** Ids estables con forma de UUID. */
function uid(name: string): string {
  const h = createHash('sha1').update(name).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const PG_URL = process.env.TEST_DATABASE_URL;
const schema = `lr_unl_${process.pid}`;
const pgAdmin = PG_URL ? createSql(PG_URL) : null;
const pgSql = PG_URL ? createSql(`${PG_URL}${PG_URL.includes('?') ? '&' : '?'}search_path=${schema}`) : null;

beforeAll(async () => {
  if (!pgAdmin || !pgSql) return;
  await pgAdmin.unsafe(`drop schema if exists ${schema} cascade; create schema ${schema}`);
  await applySchema(pgSql);
});
afterAll(async () => {
  await pgAdmin?.unsafe(`drop schema if exists ${schema} cascade`);
  await pgSql?.end();
  await pgAdmin?.end();
});

const backends: [string, () => Promise<Store>][] = [['memoria', async () => new MemoryStore()]];
if (pgSql) {
  backends.push([
    'postgres',
    async () => {
      await pgSql.unsafe('truncate unlimited_rounds, plays, custom_days restart identity cascade');
      return new PostgresStore(pgSql);
    },
  ]);
}

const LIMIT = RULES.secondsPerQuestion * 1000;
const PENALTY = RULES.missPenaltySec * 1000;
const at = (ms: number) => new Date(T0.getTime() + ms);
const ALL_QUESTIONS = BANK.flatMap((s) => s.questions);
const byId = (id: string) => ALL_QUESTIONS.find((q) => q.id === id)!;

/** Nivel de una respuesta sin jugadores con quienes comparar (solo la estimación). */
const estimatedLevel = (pop: number) => levelForShare(blendedShare({ count: 0, players: 0, popPct: pop }));

function asQuestion(r: UnlimitedNextPayload) {
  if (r.type !== 'question') throw new Error(`esperaba una pregunta y vino ${r.type}`);
  return r;
}

describe.each(backends)('partidas ilimitadas guardadas: %s', (_name, makeStore) => {
  let store: Store;
  const me = uid('jugador-ilimitado');
  const other = uid('otro-jugador');
  beforeEach(async () => {
    store = await makeStore();
  });

  it('empieza sirviendo la primera pregunta, sin respuestas y nunca las de hoy', async () => {
    const r = asQuestion(await startRound(store, me, ['basura', 42], T0));
    expect(JSON.stringify(r)).not.toMatch(/"answers"|"aliases"|"pop"/);
    expect(r.question).toMatchObject({ index: 0, total: UNLIMITED.questionsPerRound, remainingMs: LIMIT });
    const saved = (await store.getRound(r.round))!;
    expect(saved).toMatchObject({ playerId: me, day: '2026-12-18', currentIndex: 0, score: 0, levels: [] });
    expect(saved.servedAt?.getTime()).toBe(T0.getTime());
    expect(saved.questions[0]).toBe(r.question.id);
    // T0 es el día 1: le toca el set 1.
    const todayIds = new Set(BANK[0].questions.map((q) => q.id));
    expect(saved.questions.some((id) => todayIds.has(id))).toBe(false);
    expect(new Set(saved.questions.map((id) => byId(id).category)).size).toBe(saved.questions.length);
  });

  it('el reloj es del servidor: los errores queman mecha y los aciertos suman', async () => {
    const r = asQuestion(await startRound(store, me, [], T0));
    const q = byId(r.question.id);

    const miss = await unlimitedAnswer(store, me, r.round, 0, 'zzqqxx', {}, at(1000));
    expect(miss).toEqual({ type: 'retry', raw: 'zzqqxx', suggestion: null, penaltyMs: PENALTY, score: 0 });
    // Si recarga, la mecha que le queda ya descuenta el error.
    const again = asQuestion(await nextRoundQuestion(store, me, r.round, at(2000)));
    expect(again.question.remainingMs).toBe(LIMIT - 2000 - PENALTY);

    const rare = [...q.answers].sort((a, b) => a.pop - b.pop)[0];
    const res = await unlimitedAnswer(store, me, r.round, 0, rare.text, {}, at(3000));
    if (res.type !== 'result') throw new Error('debería cerrar');
    const level = estimatedLevel(rare.pop);
    expect(res.result).toMatchObject({ valid: true, level: level.id, points: level.points, estimated: true, shareNow: null });
    expect(res.result.share).toBeCloseTo(rare.pop / 100, 5);
    expect(res).toMatchObject({ score: level.points, finished: false });
    expect(res.record).toBeUndefined();
    const saved = (await store.getRound(r.round))!;
    expect(saved).toMatchObject({ currentIndex: 1, score: level.points, levels: [level.id], servedAt: null });

    // No se puede volver a responder ni saltear el reloj.
    await expect(unlimitedAnswer(store, me, r.round, 0, rare.text, {}, at(3500))).rejects.toThrow(/ya pasó/);
    await expect(unlimitedAnswer(store, me, r.round, 1, 'x', {}, at(3500))).rejects.toThrow(/Primero pedí/);
    await expect(unlimitedAnswer(store, me, r.round, 9, 'x', {}, at(3500))).rejects.toThrow(/inválida/);
  });

  it('la pregunta que no se responde a tiempo vale 0, y la respuesta tardía no se corrige', async () => {
    const r = asQuestion(await startRound(store, me, [], T0));
    const late = LIMIT + RULES.graceMs + 1;
    const expired = await nextRoundQuestion(store, me, r.round, at(late));
    expect(expired).toMatchObject({ type: 'expired', finished: false, result: { index: 0, points: 0, timedOut: true } });

    const q1 = asQuestion(await nextRoundQuestion(store, me, r.round, at(late + 10)));
    expect(q1.question).toMatchObject({ index: 1, remainingMs: LIMIT });
    const best = [...byId(q1.question.id).answers].sort((a, b) => a.pop - b.pop)[0];
    const res = await unlimitedAnswer(store, me, r.round, 1, best.text, {}, at(late + 10 + late));
    expect(res).toMatchObject({ type: 'result', result: { points: 0, timedOut: true }, score: 0 });
  });

  it('solo la juega su dueño', async () => {
    const r = asQuestion(await startRound(store, me, [], T0));
    await expect(unlimitedAnswer(store, other, r.round, 0, 'x', {}, T0)).rejects.toThrow(/no existe/);
    await expect(nextRoundQuestion(store, other, r.round, T0)).rejects.toThrow(/no existe/);
    await expect(nextRoundQuestion(store, me, 'no-es-un-id', T0)).rejects.toThrow(/no existe/);
    await expect(nextRoundQuestion(store, me, uid('inexistente'), T0)).rejects.toThrow(/no existe/);
  });

  it('al terminar devuelve el récord; empezar otra cierra la que quedó abierta', async () => {
    let r = asQuestion(await startRound(store, me, [], T0));
    const top = [...byId(r.question.id).answers].sort((a, b) => b.pop - a.pop)[0];
    let t = 1000;
    let last = await unlimitedAnswer(store, me, r.round, 0, top.text, {}, at(t));
    for (let i = 1; i < UNLIMITED.questionsPerRound; i++) {
      asQuestion(await nextRoundQuestion(store, me, r.round, at((t += 100))));
      last = await unlimitedAnswer(store, me, r.round, i, '', { pass: true }, at((t += 100)));
    }
    if (last.type !== 'result') throw new Error('debería cerrar');
    const pts = estimatedLevel(top.pop).points;
    expect(last).toMatchObject({ finished: true, score: pts, record: { rounds: 1, best: pts } });
    expect((await store.getRound(r.round))!.finishedAt).not.toBeNull();
    expect(await nextRoundQuestion(store, me, r.round, at((t += 100)))).toMatchObject({ type: 'finished', score: pts });

    // Una que empezó y respondió algo, si arranca otra, queda terminada con lo que sumó.
    r = asQuestion(await startRound(store, me, [], at((t += 100))));
    await unlimitedAnswer(store, me, r.round, 0, '', { pass: true }, at((t += 100)));
    const abandoned = r.round;
    // Y una que no llegó a responder se borra.
    const unanswered = asQuestion(await startRound(store, me, [], at((t += 100)))).round;
    await startRound(store, me, [], at((t += 100)));
    expect((await store.getRound(abandoned))!.finishedAt).not.toBeNull();
    expect(await store.getRound(unanswered)).toBeNull();
    expect(await store.roundRecord(me)).toEqual({ rounds: 2, best: pts });
    expect(await store.roundRecord(other)).toEqual({ rounds: 0, best: 0 });
  });

  it('no repite las preguntas de las últimas partidas del jugador', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const r = asQuestion(await startRound(store, me, [], at(i * 60_000)));
      for (const id of (await store.getRound(r.round))!.questions) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
      // Responde una para que la partida cuente (las vacías se borran al empezar otra).
      await unlimitedAnswer(store, me, r.round, 0, '', { pass: true }, at(i * 60_000 + 500));
    }
  });

  it('vence si queda abierta demasiado tiempo', async () => {
    const r = asQuestion(await startRound(store, me, [], T0));
    await unlimitedAnswer(store, me, r.round, 0, '', { pass: true }, at(500));
    await expect(
      nextRoundQuestion(store, me, r.round, at(UNLIMITED.roundTtlMinutes * 60_000 + 1)),
    ).rejects.toThrow(/vieja/);
  });
});

/* ───────────────────────── PayPal (fetch simulado) ───────────────────────── */

type Reply = { status: number; body: unknown };

function mockPayPal(routes: Record<string, Reply | ((init: RequestInit) => Reply)>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const path = new URL(url).pathname;
    const key = `${init.method ?? 'GET'} ${path}`;
    const route = routes[key];
    if (!route) return new Response(JSON.stringify({ name: 'NOT_MOCKED', key }), { status: 599 });
    const r = typeof route === 'function' ? route(init) : route;
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

const TOKEN: Reply = { status: 200, body: { access_token: 'tok-de-prueba', expires_in: 32000 } };
const completed = (over: Record<string, unknown> = {}) => ({
  id: '8MC585209K746392H',
  status: 'COMPLETED',
  amount: { currency_code: 'USD', value: UNLIMITED.priceUsd },
  custom_id: 'lr1:jugador',
  ...over,
});

describe('PayPal', () => {
  beforeEach(() => {
    _resetPayPalForTests();
    vi.stubEnv('PAYPAL_CLIENT_ID', 'id-de-prueba');
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secreto-de-prueba');
    vi.stubEnv('PAYPAL_ENV', 'sandbox');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('crea la orden por el precio, en dólares, y devuelve el link de PayPal', async () => {
    const calls = mockPayPal({
      'POST /v1/oauth2/token': TOKEN,
      'POST /v2/checkout/orders': (init) => {
        const body = JSON.parse(String(init.body));
        expect(body.intent).toBe('CAPTURE');
        expect(body.purchase_units[0].amount).toEqual({ currency_code: 'USD', value: UNLIMITED.priceUsd });
        expect(body.purchase_units[0].custom_id).toBe('lr1:jugador-1');
        expect(body.payment_source.paypal.experience_context.return_url).toBe('https://x.test/ilimitado?pago=ok');
        return {
          status: 200,
          body: {
            id: '5O190127TN364715T',
            status: 'PAYER_ACTION_REQUIRED',
            links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=5O190127TN364715T' }],
          },
        };
      },
    });
    const r = await createOrder({ origin: 'https://x.test', playerId: 'jugador-1' });
    expect(r).toEqual({
      orderId: '5O190127TN364715T',
      approveUrl: 'https://www.sandbox.paypal.com/checkoutnow?token=5O190127TN364715T',
    });
    expect(calls[0].url).toBe('https://api-m.sandbox.paypal.com/v1/oauth2/token');
    // Las claves van en Basic auth, nunca en la URL.
    expect(String((calls[0].init.headers as Record<string, string>).authorization)).toMatch(/^Basic /);
    expect(calls.every((c) => !c.url.includes('secreto'))).toBe(true);
  });

  it('cobra la orden aprobada y es idempotente', async () => {
    const calls = mockPayPal({
      'POST /v1/oauth2/token': TOKEN,
      'POST /v2/checkout/orders/5O190127TN364715T/capture': {
        status: 201,
        body: { id: '5O190127TN364715T', status: 'COMPLETED', purchase_units: [{ payments: { captures: [completed()] } }] },
      },
    });
    expect(await captureOrder('5O190127TN364715T')).toEqual({ tx: '8MC585209K746392H' });
    const capture = calls.find((c) => c.url.endsWith('/capture'))!;
    expect((capture.init.headers as Record<string, string>)['paypal-request-id']).toBe('capture-5O190127TN364715T');
  });

  it('si ya estaba cobrada, la busca y desbloquea igual', async () => {
    mockPayPal({
      'POST /v1/oauth2/token': TOKEN,
      'POST /v2/checkout/orders/5O190127TN364715T/capture': {
        status: 422,
        body: { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] },
      },
      'GET /v2/checkout/orders/5O190127TN364715T': {
        status: 200,
        body: { id: '5O190127TN364715T', status: 'COMPLETED', purchase_units: [{ payments: { captures: [completed()] } }] },
      },
    });
    expect(await captureOrder('5O190127TN364715T')).toEqual({ tx: '8MC585209K746392H' });
  });

  it('no desbloquea pagos pendientes, devueltos, de otro monto o rechazados', async () => {
    const capture = (c: unknown, status = 201) =>
      mockPayPal({
        'POST /v1/oauth2/token': TOKEN,
        'POST /v2/checkout/orders/ORDER12345/capture': {
          status,
          body: { status: 'COMPLETED', purchase_units: [{ payments: { captures: [c] } }] },
        },
      });
    capture(completed({ status: 'PENDING' }));
    await expect(captureOrder('ORDER12345')).rejects.toBeInstanceOf(PendingPayment);
    capture(completed({ status: 'REFUNDED' }));
    await expect(captureOrder('ORDER12345')).rejects.toThrow(/no está completo/);
    capture(completed({ amount: { currency_code: 'USD', value: '0.50' } }));
    await expect(captureOrder('ORDER12345')).rejects.toThrow(/no corresponde/);
    capture(completed({ amount: { currency_code: 'UYU', value: '80.00' } }));
    await expect(captureOrder('ORDER12345')).rejects.toThrow(/no corresponde/);
    capture(completed({ custom_id: 'otra-tienda' }));
    await expect(captureOrder('ORDER12345')).rejects.toThrow(/no corresponde/);
    mockPayPal({
      'POST /v1/oauth2/token': TOKEN,
      'POST /v2/checkout/orders/ORDER12345/capture': {
        status: 422,
        body: { details: [{ issue: 'INSTRUMENT_DECLINED' }] },
      },
    });
    await expect(captureOrder('ORDER12345')).rejects.toThrow(/rechazó/);
    await expect(captureOrder('../../v1/otra-cosa')).rejects.toThrow(/inválida/);
  });

  it('recupera la compra con el número de transacción', async () => {
    mockPayPal({
      'POST /v1/oauth2/token': TOKEN,
      'GET /v2/payments/captures/8MC585209K746392H': { status: 200, body: completed() },
      'GET /v2/payments/captures/NOEXISTE1234': { status: 404, body: { name: 'RESOURCE_NOT_FOUND' } },
    });
    expect(await getPaidCapture('8MC585209K746392H')).toEqual({ tx: '8MC585209K746392H' });
    await expect(getPaidCapture('NOEXISTE1234')).rejects.toThrow(/No encontramos/);
    expect(cleanCode(' 8mc5 8520 9k74 6392h ')).toBe('8MC585209K746392H');
    expect(cleanCode('<script>')).toBeNull();
  });

  it('sin claves no hay pagos; el PayPal de mentira no existe en producción', async () => {
    vi.stubEnv('PAYPAL_CLIENT_ID', '');
    await expect(createOrder({ origin: 'https://x.test', playerId: 'p' })).rejects.toThrow(/no están habilitados/);
    vi.stubEnv('PAYPAL_ENV', 'fake');
    vi.stubEnv('NODE_ENV', 'production');
    // En producción «fake» se ignora: sin claves, sigue sin haber pagos.
    await expect(createOrder({ origin: 'https://x.test', playerId: 'p' })).rejects.toThrow(/no están habilitados/);
  });

  it('el PayPal de mentira (desarrollo) recorre el flujo completo', async () => {
    vi.stubEnv('PAYPAL_ENV', 'fake');
    const { fakeApprove } = await import('@/server/paypal');
    const o = await createOrder({ origin: 'http://localhost:3000', playerId: 'p' });
    await expect(captureOrder(o.orderId)).rejects.toThrow(/no se terminó/);
    expect(fakeApprove(o.orderId, true)).toBe(`http://localhost:3000/ilimitado?pago=ok&token=${o.orderId}&PayerID=FAKEPAYER`);
    const { tx } = await captureOrder(o.orderId);
    expect(await captureOrder(o.orderId)).toEqual({ tx });
    expect(await getPaidCapture(tx)).toEqual({ tx });
  });
});
