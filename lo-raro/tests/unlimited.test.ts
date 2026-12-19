import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RULES, UNLIMITED } from '@/config';
import { BANK } from '@/data/bank';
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
import { openRound, pickRound, signRound, startRound, unlimitedAnswer } from '@/server/unlimited';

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

  it('el token de partida no se puede tocar y vence', () => {
    const ids = BANK[3].questions.map((q) => q.id);
    const token = signRound(ids, T0.getTime());
    expect(openRound(token, T0.getTime()).map((q) => q.id)).toEqual(ids);
    const [v, , sig] = token.split('.');
    const other = Buffer.from(JSON.stringify({ q: BANK[0].questions.map((q) => q.id), t: T0.getTime(), n: 'x' })).toString(
      'base64url',
    );
    expect(() => openRound(`${v}.${other}.${sig}`, T0.getTime())).toThrow(/no es válida/);
    expect(() => openRound(token, T0.getTime() + UNLIMITED.roundTtlMinutes * 60_000 + 1)).toThrow(/vieja/);
    expect(() => openRound(42, T0.getTime())).toThrow();
  });

  it('startRound no manda respuestas y respeta el día', async () => {
    const store = new MemoryStore();
    const r = await startRound(store, ['basura', 42], T0);
    expect(JSON.stringify(r)).not.toMatch(/"answers"|"aliases"|"pop"/);
    expect(r.questions).toHaveLength(UNLIMITED.questionsPerRound);
    // T0 es el día 1: le toca el set 1.
    const todayIds = new Set(BANK[0].questions.map((q) => q.id));
    expect(r.questions.some((q) => todayIds.has(q.id))).toBe(false);
  });

  it('corrige con reintentos y rareza estimada', async () => {
    const qs = BANK[4].questions;
    const token = signRound(
      qs.map((q) => q.id),
      T0.getTime(),
    );
    const q = qs[0];
    const miss = await unlimitedAnswer(token, 0, 'zzqqxx', {}, T0);
    // No está en la lista: avisa y le dice al cliente cuánta mecha quemar.
    expect(miss).toEqual({ type: 'retry', raw: 'zzqqxx', suggestion: null, penaltyMs: RULES.missPenaltySec * 1000 });

    const best = [...q.answers].sort((a, b) => b.pop - a.pop)[0];
    const rare = [...q.answers].sort((a, b) => a.pop - b.pop)[0];
    const r = await unlimitedAnswer(token, 0, rare.text, {}, T0);
    if (r.type !== 'result') throw new Error('debería cerrar');
    expect(r.result.valid).toBe(true);
    expect(r.result.estimated).toBe(true);
    expect(r.result.share).toBeCloseTo(rare.pop / 100, 5);
    expect(r.result.shareNow).toBeNull();
    expect(r.result.mostGiven?.text).toBe(best.text);

    const passed = await unlimitedAnswer(token, 1, '', { pass: true }, T0);
    expect(passed.type === 'result' && passed.result.points).toBe(0);
    await expect(unlimitedAnswer(token, 9, 'x', {}, T0)).rejects.toThrow(/inválida/);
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
