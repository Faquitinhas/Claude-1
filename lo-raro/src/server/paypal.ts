import 'server-only';
import { randomUUID } from 'node:crypto';
import { GAME, UNLIMITED } from '@/config';
import { HttpError } from './http';

/**
 * Cobro del modo ilimitado con PayPal (API REST de órdenes v2, sin SDK).
 *
 * Flujo, todo del lado del servidor:
 * 1. `createOrder` arma una orden de US$ 2 y devuelve el link de PayPal.
 * 2. El jugador paga en PayPal y vuelve a /ilimitado?pago=ok&token=<orden>.
 * 3. `captureOrder` cobra la orden. Solo si PayPal dice COMPLETED, por el monto
 *    y la moneda correctos, se desbloquea. Si el jugador no vuelve, la orden
 *    queda sin cobrar: nunca se cobra sin desbloquear.
 * 4. `getPaidCapture` verifica un número de transacción (el del mail de PayPal)
 *    para recuperar la compra en otro navegador.
 *
 * Variables de entorno: PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET y PAYPAL_ENV
 * («live» o «sandbox»; en producción, por defecto «live»). Con PAYPAL_ENV=fake,
 * y solo fuera de producción, se usa un PayPal de mentira para probar.
 */

const CUSTOM_PREFIX = 'lr1:';
const ORDER_RE = /^[A-Z0-9-]{6,40}$/;
const TIMEOUT_MS = 10_000;

type Env = 'live' | 'sandbox' | 'fake';

function paypalEnv(): Env {
  const v = (process.env.PAYPAL_ENV ?? '').trim().toLowerCase();
  if (v === 'fake') return process.env.NODE_ENV === 'production' ? 'live' : 'fake';
  if (v === 'sandbox' || v === 'live') return v;
  return process.env.NODE_ENV === 'production' ? 'live' : 'sandbox';
}

function apiBase(env: Env): string {
  return env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

/** ¿Están cargadas las claves? Sin ellas el botón de pagar no aparece. */
export function paypalReady(): boolean {
  if (paypalEnv() === 'fake') return true;
  return Boolean(process.env.PAYPAL_CLIENT_ID?.trim() && process.env.PAYPAL_CLIENT_SECRET?.trim());
}

export function isValidOrderId(id: unknown): id is string {
  return typeof id === 'string' && ORDER_RE.test(id);
}

/** Número de transacción tal como lo pega el jugador: sin espacios, en mayúsculas. */
export function cleanCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = raw.replace(/[\s#]/g, '').toUpperCase();
  return ORDER_RE.test(c) ? c : null;
}

const unavailable = () =>
  new HttpError(502, 'paypal_error', 'PayPal no respondió como esperábamos. Probá de nuevo en un rato.');

/* ───────────────────────── API real ───────────────────────── */

let cachedToken: { env: Env; value: string; until: number } | null = null;

async function accessToken(env: Env): Promise<string> {
  if (cachedToken && cachedToken.env === env && Date.now() < cachedToken.until) return cachedToken.value;
  const id = process.env.PAYPAL_CLIENT_ID?.trim();
  const secret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  if (!id || !secret) throw new HttpError(503, 'payments_off', 'Los pagos todavía no están habilitados.');
  const res = await fetch(`${apiBase(env)}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!res.ok || !data?.access_token) {
    console.error('[paypal] no se pudo obtener el token', res.status);
    throw unavailable();
  }
  cachedToken = {
    env,
    value: data.access_token,
    until: Date.now() + Math.max(60, (data.expires_in ?? 600) - 120) * 1000,
  };
  return data.access_token;
}

interface PayPalError {
  name?: string;
  debug_id?: string;
  details?: { issue?: string }[];
}

async function call<T>(
  env: Env,
  path: string,
  init: { method: string; body?: unknown; requestId?: string },
): Promise<{ status: number; data: T & PayPalError }> {
  const token = await accessToken(env);
  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    accept: 'application/json',
    prefer: 'return=representation',
  };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.requestId) headers['paypal-request-id'] = init.requestId;
  let res: Response;
  try {
    res = await fetch(`${apiBase(env)}${path}`, {
      method: init.method,
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error('[paypal] sin respuesta', path, (err as Error).name);
    throw unavailable();
  }
  if (res.status === 401) cachedToken = null;
  const data = ((await res.json().catch(() => ({}))) ?? {}) as T & PayPalError;
  return { status: res.status, data };
}

const issue = (e: PayPalError) => e.details?.[0]?.issue ?? e.name ?? 'UNKNOWN';

/* ───────────────────────── tipos ───────────────────────── */

interface Amount {
  currency_code?: string;
  value?: string;
}

interface Capture {
  id?: string;
  status?: string;
  amount?: Amount;
  custom_id?: string;
}

interface Order {
  id?: string;
  status?: string;
  links?: { href?: string; rel?: string }[];
  purchase_units?: { custom_id?: string; payments?: { captures?: Capture[] } }[];
}

/** Un pago confirmado. */
export interface PaidCapture {
  tx: string;
}

/** Cobro que PayPal todavía no acreditó (revisión, eCheck…). */
export class PendingPayment extends HttpError {
  constructor(public tx: string) {
    super(
      409,
      'payment_pending',
      `PayPal dejó el pago en revisión. Cuando se acredite, desbloqueá con tu número de transacción: ${tx}.`,
    );
  }
}

function checkCapture(c: Capture | undefined): PaidCapture {
  if (!c?.id) throw unavailable();
  if (c.status === 'PENDING') throw new PendingPayment(c.id);
  if (c.status !== 'COMPLETED') {
    throw new HttpError(402, 'payment_not_completed', 'Ese pago no está completo (puede estar devuelto o rechazado).');
  }
  const price = Number(UNLIMITED.priceUsd);
  const value = Number(c.amount?.value);
  if (c.amount?.currency_code !== 'USD' || !(value >= price - 0.001)) {
    throw new HttpError(402, 'wrong_amount', 'Ese pago no corresponde al desbloqueo del modo ilimitado.');
  }
  if (c.custom_id !== undefined && !c.custom_id.startsWith(CUSTOM_PREFIX)) {
    throw new HttpError(402, 'wrong_product', 'Ese pago no corresponde al desbloqueo del modo ilimitado.');
  }
  return { tx: c.id };
}

/* ───────────────────────── PayPal de mentira (solo desarrollo) ───────────────────────── */

interface FakeOrder {
  returnUrl: string;
  cancelUrl: string;
  approved: boolean;
  capture: string | null;
}

const fakeOrders = new Map<string, FakeOrder>();
const fakeCaptures = new Map<string, Capture>();

/** Página del PayPal de mentira: aprueba o cancela la orden. */
export function fakeApprove(orderId: string, approve: boolean): string | null {
  if (paypalEnv() !== 'fake') return null;
  const o = fakeOrders.get(orderId);
  if (!o) return null;
  o.approved = approve;
  // Igual que PayPal: vuelve con ?token=<orden> (y PayerID si pagó).
  return `${approve ? o.returnUrl : o.cancelUrl}&token=${orderId}${approve ? '&PayerID=FAKEPAYER' : ''}`;
}

export function isFakePayPal(): boolean {
  return paypalEnv() === 'fake';
}

/* ───────────────────────── operaciones ───────────────────────── */

export async function createOrder(opts: {
  origin: string;
  playerId: string;
}): Promise<{ orderId: string; approveUrl: string }> {
  const env = paypalEnv();
  const returnUrl = `${opts.origin}/ilimitado?pago=ok`;
  const cancelUrl = `${opts.origin}/ilimitado?pago=cancelado`;

  if (env === 'fake') {
    const orderId = `FAKE-${randomUUID().slice(0, 8).toUpperCase()}`;
    fakeOrders.set(orderId, { returnUrl, cancelUrl, approved: false, capture: null });
    return { orderId, approveUrl: `${opts.origin}/api/pro/paypal-de-prueba?token=${orderId}` };
  }
  if (!paypalReady()) throw new HttpError(503, 'payments_off', 'Los pagos todavía no están habilitados.');

  const { status, data } = await call<Order>(env, '/v2/checkout/orders', {
    method: 'POST',
    requestId: randomUUID(),
    body: {
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: 'modo-ilimitado',
          description: `${GAME.name}: modo ilimitado (pago único)`,
          custom_id: `${CUSTOM_PREFIX}${opts.playerId}`,
          amount: { currency_code: 'USD', value: UNLIMITED.priceUsd },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: GAME.name,
            shipping_preference: 'NO_SHIPPING',
            user_action: 'PAY_NOW',
            return_url: returnUrl,
            cancel_url: cancelUrl,
          },
        },
      },
    },
  });
  const approveUrl = data.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href;
  if (status >= 300 || !data.id || !approveUrl) {
    console.error('[paypal] no se pudo crear la orden', status, issue(data), data.debug_id);
    throw unavailable();
  }
  return { orderId: data.id, approveUrl };
}

/** Cobra una orden aprobada (o, si ya estaba cobrada, devuelve ese cobro). */
export async function captureOrder(orderId: string): Promise<PaidCapture> {
  if (!isValidOrderId(orderId)) throw new HttpError(400, 'bad_order', 'Orden inválida.');
  const env = paypalEnv();

  if (env === 'fake') {
    const o = fakeOrders.get(orderId);
    if (!o) throw new HttpError(404, 'order_not_found', 'No encontramos ese pago.');
    if (!o.approved) throw new HttpError(402, 'not_approved', 'El pago no se terminó en PayPal.');
    if (!o.capture) {
      o.capture = `FAKETX${randomUUID().replace(/-/g, '').slice(0, 11).toUpperCase()}`;
      fakeCaptures.set(o.capture, {
        id: o.capture,
        status: 'COMPLETED',
        amount: { currency_code: 'USD', value: UNLIMITED.priceUsd },
        custom_id: `${CUSTOM_PREFIX}fake`,
      });
    }
    return checkCapture(fakeCaptures.get(o.capture));
  }

  // Mismo PayPal-Request-Id en cada reintento: PayPal no cobra dos veces.
  const { status, data } = await call<Order>(env, `/v2/checkout/orders/${orderId}/capture`, {
    method: 'POST',
    requestId: `capture-${orderId}`,
    body: {},
  });
  let order: Order = data;
  if (status === 422 && issue(data) === 'ORDER_ALREADY_CAPTURED') {
    const again = await call<Order>(env, `/v2/checkout/orders/${orderId}`, { method: 'GET' });
    if (again.status >= 300) throw unavailable();
    order = again.data;
  } else if (status === 404) {
    throw new HttpError(404, 'order_not_found', 'No encontramos ese pago en PayPal.');
  } else if (status === 422) {
    const why = issue(data);
    console.warn('[paypal] captura rechazada', why, data.debug_id);
    if (why === 'INSTRUMENT_DECLINED' || why === 'PAYER_ACTION_REQUIRED') {
      throw new HttpError(402, 'declined', 'PayPal rechazó el medio de pago. Probá de nuevo con otro.');
    }
    throw new HttpError(402, 'not_approved', 'El pago no se terminó en PayPal. No se te cobró nada.');
  } else if (status >= 300) {
    console.error('[paypal] error al cobrar', status, issue(data), data.debug_id);
    throw unavailable();
  }
  const unit = order.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  return checkCapture(capture && { ...capture, custom_id: capture.custom_id ?? unit?.custom_id });
}

/** Verifica un número de transacción de PayPal para recuperar la compra. */
export async function getPaidCapture(code: string): Promise<PaidCapture> {
  const env = paypalEnv();
  if (env === 'fake') {
    const c = fakeCaptures.get(code);
    if (!c) throw new HttpError(404, 'code_not_found', 'No encontramos ese número de transacción.');
    return checkCapture(c);
  }
  if (!paypalReady()) throw new HttpError(503, 'payments_off', 'Los pagos todavía no están habilitados.');
  const { status, data } = await call<Capture>(env, `/v2/payments/captures/${encodeURIComponent(code)}`, {
    method: 'GET',
  });
  if (status === 404 || status === 400 || status === 403) {
    throw new HttpError(404, 'code_not_found', 'No encontramos ese número de transacción.');
  }
  if (status >= 300) {
    console.error('[paypal] error al buscar la transacción', status, issue(data), data.debug_id);
    throw unavailable();
  }
  return checkCapture(data);
}

/** Solo para tests. */
export function _resetPayPalForTests(): void {
  cachedToken = null;
  fakeOrders.clear();
  fakeCaptures.clear();
}
