'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_DEPTH, RULES, UNLIMITED } from '@/config';
import type {
  AccessPayload,
  CheckoutPayload,
  UnlimitedAnswerPayload,
  UnlimitedNextPayload,
  UnlimitedRecord,
} from '@/lib/api-types';
import { api, ApiError } from '@/lib/client/api';
import { sfx } from '@/lib/client/sound';
import { diveMsForMeters } from '@/lib/dive';
import { formatInt } from '@/lib/format';
import { pointsToMeters } from '@/lib/levels';
import { CountUp } from './bits';
import { MineScene } from './MineScene';
import { ResultsView } from './ResultsView';
import { RoundStage, useRound, type SendAttempt, type Served, type ServeQuestion } from './round';
import { SiteHeader } from './SiteHeader';

/* ───────────────────────── estadísticas locales ───────────────────────── */

const STATS_KEY = 'loraro:unlimited:v2';
/**
 * La v1 guardaba el récord con la escala de metros grande (hasta 70.000 m):
 * de ahí se rescatan las partidas jugadas y las preguntas vistas, y el récord
 * lo vuelve a dar el servidor (ya recalculado).
 */
const OLD_STATS_KEY = 'loraro:unlimited:v1';
const MAX_RECENT = 200;

interface LocalStats {
  rounds: number;
  best: number;
  /** Ids de preguntas vistas hace poco (para no repetirlas). */
  recent: string[];
}

const EMPTY_STATS: LocalStats = { rounds: 0, best: 0, recent: [] };

function readStats(): LocalStats {
  try {
    const current = window.localStorage.getItem(STATS_KEY);
    const old = current === null ? window.localStorage.getItem(OLD_STATS_KEY) : null;
    const raw = JSON.parse(current ?? old ?? 'null') as Partial<LocalStats> | null;
    if (!raw) return EMPTY_STATS;
    return {
      rounds: Number.isFinite(raw.rounds) ? Number(raw.rounds) : 0,
      best: old === null && Number.isFinite(raw.best) ? Math.min(MAX_DEPTH, Number(raw.best)) : 0,
      recent: Array.isArray(raw.recent) ? raw.recent.filter((x) => typeof x === 'string').slice(-MAX_RECENT) : [],
    };
  } catch {
    return EMPTY_STATS;
  }
}

/** Lo que guarda el servidor le gana a lo de este navegador (si jugaste en otro, por ejemplo). */
function withRecord(s: LocalStats, record: UnlimitedRecord | undefined): LocalStats {
  if (!record) return s;
  return { ...s, rounds: Math.max(s.rounds, record.rounds), best: Math.max(s.best, pointsToMeters(record.best)) };
}

function writeStats(s: LocalStats): void {
  try {
    window.localStorage.setItem(STATS_KEY, JSON.stringify(s));
  } catch {
    /* modo privado */
  }
}

/** «1 día y 5 h», «7 h», «12 min». */
function formatLeft(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  const rest = h % 24;
  return `${d} ${d === 1 ? 'día' : 'días'}${rest ? ` y ${rest} h` : ''}`;
}

const price = `US$ ${UNLIMITED.priceUsd.replace(/\.00$/, '')}`;
const trialDays = UNLIMITED.trialHours % 24 === 0 ? `${UNLIMITED.trialHours / 24} días` : `${UNLIMITED.trialHours} horas`;

/** Tiempo que falta, actualizado cada medio minuto. */
function TimeLeft({ until }: { until: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  if (now === null) return <>…</>;
  return <>{formatLeft(until - now)}</>;
}

/* ───────────────────────── componente ───────────────────────── */

type Phase = 'loading' | 'confirming' | 'hub' | 'playing' | 'results';
type Notice = { tone: 'ok' | 'warn' | 'error'; text: string };
type Busy = null | 'trial' | 'buy' | 'round' | 'restore';

export function UnlimitedGame() {
  const [access, setAccess] = useState<AccessPayload | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [stats, setStats] = useState<LocalStats>(EMPTY_STATS);
  const [finished, setFinished] = useState<{ round: number; best: number } | null>(null);
  const roundId = useRef<string | null>(null);
  /** Preguntas que salieron en esta partida (para no repetirlas en las próximas). */
  const seen = useRef<string[]>([]);
  /** Lo que dice el servidor al terminar la partida. */
  const record = useRef<UnlimitedRecord | undefined>(undefined);
  const booted = useRef(false);

  const loadAccess = useCallback(async () => {
    try {
      const a = await api<AccessPayload>('/api/pro');
      setAccess(a);
      setStats((s) => withRecord(s, a.record));
    } catch (err) {
      setNotice({ tone: 'error', text: (err as Error).message });
    }
  }, []);

  // Al entrar: ¿volvemos de PayPal? Después, el estado del acceso.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    setStats(readStats());
    const url = new URL(window.location.href);
    const pago = url.searchParams.get('pago');
    const orderId = url.searchParams.get('token');
    if (pago) window.history.replaceState(null, '', '/ilimitado');
    void (async () => {
      if (pago === 'ok' && orderId) {
        setPhase('confirming');
        try {
          const a = await api<AccessPayload>('/api/pro/capture', { method: 'POST', body: { orderId } });
          setAccess(a);
          setNotice({ tone: 'ok', text: '¡Listo! El modo ilimitado quedó desbloqueado para siempre. Gracias por bancar el juego.' });
          sfx.fanfare(500);
          setPhase('hub');
          return;
        } catch (err) {
          setNotice({ tone: 'error', text: (err as Error).message });
        }
      } else if (pago === 'cancelado') {
        setNotice({ tone: 'warn', text: 'Cancelaste el pago en PayPal. No se te cobró nada.' });
      }
      await loadAccess();
      setPhase('hub');
    })();
  }, [loadAccess]);

  /** Lo que mandó el servidor, en el formato de la ronda. */
  const toServed = useCallback((r: UnlimitedNextPayload): Served => {
    roundId.current = r.round;
    if (r.type === 'question') {
      if (!seen.current.includes(r.question.id)) seen.current.push(r.question.id);
      const { index, prompt, category, remainingMs } = r.question;
      return { type: 'question', index, prompt, category, remainingMs };
    }
    return r.type === 'expired' ? { type: 'expired', result: r.result } : { type: 'finished' };
  }, []);

  const serve = useCallback<ServeQuestion>(
    async () =>
      toServed(
        await api<UnlimitedNextPayload>('/api/ilimitado/next', { method: 'POST', body: { round: roundId.current } }),
      ),
    [toServed],
  );
  const send = useCallback<SendAttempt>(async (index, text, opts) => {
    const r = await api<UnlimitedAnswerPayload>('/api/ilimitado/answer', {
      method: 'POST',
      body: { round: roundId.current, index, answer: text, ...opts },
    });
    if (r.type === 'result' && r.record) record.current = r.record;
    return r;
  }, []);
  const onError = useCallback((err: Error) => {
    setNotice({ tone: 'error', text: err.message });
    setPhase('hub');
  }, []);
  const round = useRound(send, onError, serve);

  async function newRound() {
    setBusy('round');
    try {
      const r = await api<UnlimitedNextPayload>('/api/ilimitado', { method: 'POST', body: { recent: stats.recent } });
      seen.current = [];
      record.current = undefined;
      const first = toServed(r);
      setNotice(null);
      round.start(first);
      setPhase('playing');
      window.scrollTo({ top: 0 });
    } catch (err) {
      setNotice({ tone: 'error', text: (err as Error).message });
      if (err instanceof ApiError && err.status === 402) await loadAccess();
      setPhase('hub');
    } finally {
      setBusy(null);
    }
  }

  function finishRound() {
    const depth = round.depth;
    const ids = seen.current;
    const next: LocalStats = withRecord(
      {
        rounds: stats.rounds + 1,
        best: Math.max(stats.best, depth),
        recent: [...stats.recent.filter((id) => !ids.includes(id)), ...ids].slice(-MAX_RECENT),
      },
      record.current,
    );
    writeStats(next);
    setStats(next);
    setFinished({ round: next.rounds, best: next.best });
    setPhase('results');
    sfx.fanfare(round.score);
    window.scrollTo({ top: 0 });
  }

  async function startTrial() {
    setBusy('trial');
    try {
      const a = await api<AccessPayload>('/api/pro/trial', { method: 'POST' });
      setAccess(a);
      setNotice(
        a.state === 'trial'
          ? { tone: 'ok', text: `¡Arrancó tu prueba! Tenés ${trialDays} para cavar todo lo que quieras.` }
          : null,
      );
    } catch (err) {
      setNotice({ tone: 'error', text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function buy() {
    setBusy('buy');
    try {
      const r = await api<CheckoutPayload>('/api/pro/checkout', { method: 'POST' });
      window.location.assign(r.approveUrl);
    } catch (err) {
      setNotice({ tone: 'error', text: (err as Error).message });
      setBusy(null);
    }
  }

  async function restore(code: string): Promise<boolean> {
    setBusy('restore');
    try {
      const a = await api<AccessPayload>('/api/pro/restore', { method: 'POST', body: { code } });
      setAccess(a);
      setNotice({ tone: 'ok', text: '¡Compra recuperada! El modo ilimitado quedó desbloqueado en este navegador.' });
      return true;
    } catch (err) {
      setNotice({ tone: 'error', text: (err as Error).message });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const inGame = phase === 'playing';
  const unlocked = access?.state === 'paid' || access?.state === 'trial';

  return (
    <>
      <MineScene levels={phase === 'hub' ? [] : round.levels} digging={round.digging} />
      <SiteHeader
        compact={inGame}
        right={
          inGame ? (
            <div className="panel flex items-baseline gap-1.5 rounded-xl px-3 py-1.5">
              <span className="chip mr-1 bg-amatista/15 text-[#dcc4ff]">∞</span>
              <CountUp value={round.depth} duration={diveMsForMeters} className="font-display text-xl text-lamp tabular" />
              <span className="font-display text-sm text-dust">m</span>
            </div>
          ) : undefined
        }
      />
      <main className="mx-auto w-full max-w-xl px-4 pb-10">
        <div className="h-[calc(27vh-3.5rem)]" />

        {notice && phase !== 'playing' && (
          <p
            role={notice.tone === 'error' ? 'alert' : 'status'}
            className={`animate-rise mb-4 rounded-2xl border p-4 text-[15px] ${
              notice.tone === 'ok'
                ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-100'
                : notice.tone === 'warn'
                  ? 'border-lamp/40 bg-lamp/10 text-bone'
                  : 'border-fuse/50 bg-fuse/10 text-bone'
            }`}
          >
            {notice.text}
          </p>
        )}

        {(phase === 'loading' || phase === 'confirming') && (
          <section className="panel rounded-3xl p-8 text-center">
            <p className="font-display text-lg text-dust">
              {phase === 'confirming' ? 'Confirmando tu pago con PayPal…' : 'Prendiendo la lámpara…'}
            </p>
          </section>
        )}

        {phase === 'hub' && !access && (
          <section className="panel rounded-3xl p-6 text-center">
            <p className="text-dust">No pudimos ver el estado de tu acceso.</p>
            <button type="button" className="btn-lamp mt-4" onClick={() => void loadAccess()}>
              Reintentar
            </button>
          </section>
        )}

        {phase === 'hub' && access && !unlocked && (
          <Paywall access={access} busy={busy} onTrial={startTrial} onBuy={buy} onRestore={restore} />
        )}

        {phase === 'hub' && access && unlocked && (
          <PlayHub
            access={access}
            stats={stats}
            busy={busy}
            onPlay={newRound}
            onBuy={buy}
            onRestore={restore}
          />
        )}

        {phase === 'playing' && (
          <RoundStage
            round={round}
            total={UNLIMITED.questionsPerRound}
            note="Modo ilimitado: suma metros a tus rankings de la semana y el histórico (no a la racha)."
            estimateNote="(según lo que suele responder la gente)"
            onFinish={finishRound}
          />
        )}

        {phase === 'results' && finished && (
          <>
            <div className="mb-5 flex flex-wrap justify-center gap-3">
              <button type="button" className="btn-lamp" onClick={() => void newRound()} disabled={busy === 'round'}>
                {busy === 'round' ? 'Buscando preguntas…' : 'Otra partida 🔁'}
              </button>
              <button type="button" className="btn-ghost" onClick={() => setPhase('hub')}>
                Volver
              </button>
            </div>
            <ResultsView
              day=""
              dayNumber={0}
              score={round.score}
              items={round.items}
              unlimited={finished}
            />
          </>
        )}
      </main>
    </>
  );
}

/* ───────────────────────── pantallas ───────────────────────── */

function Perks() {
  return (
    <ul className="mt-4 space-y-2 text-left text-[15px] text-bone">
      <li>⛏️ Todas las partidas que quieras, cuando quieras.</li>
      <li>🗺️ {RULES.questionsPerDay} preguntas al azar de todo el archivo (nunca las del día).</li>
      <li>⏱️ Las mismas reglas: {RULES.secondsPerQuestion} segundos, cada error quema {RULES.missPenaltySec} y los mismos niveles.</li>
      <li>🏆 Cada partida suma metros en los rankings de la semana y el histórico, y la mejor compite en el ranking del modo ilimitado.</li>
    </ul>
  );
}

function Paywall({
  access,
  busy,
  onTrial,
  onBuy,
  onRestore,
}: {
  access: AccessPayload;
  busy: Busy;
  onTrial: () => void;
  onBuy: () => void;
  onRestore: (code: string) => Promise<boolean>;
}) {
  const over = access.state === 'trial_over';
  return (
    <section className="panel animate-rise rounded-3xl p-6 text-center sm:p-8">
      <p className="chip border border-amatista/40 bg-amatista/10 text-[#dcc4ff]">∞ Modo ilimitado</p>
      <h1 className="mt-3 text-balance font-display text-3xl leading-tight text-bone sm:text-4xl">
        {over ? 'Se terminó tu prueba gratis' : '¿Una excavación por día te queda corta?'}
      </h1>
      <p className="mx-auto mt-3 max-w-md text-balance text-dust">
        {over
          ? 'Esperamos que la hayas disfrutado. Desbloquealo para siempre y seguí cavando sin límite.'
          : 'Con el modo ilimitado jugás todo lo que quieras, no solo una partida por día.'}
      </p>
      <div className="mx-auto max-w-sm">
        <Perks />
      </div>

      <div className="mt-6 rounded-2xl border border-seam bg-black/30 p-4">
        <p className="font-display text-4xl text-lamp">{price}</p>
        <p className="text-sm text-dust">pago único · es tuyo para siempre</p>
      </div>

      {access.state === 'none' && (
        <button type="button" className="btn-lamp mt-5 w-full text-lg" onClick={onTrial} disabled={busy !== null}>
          {busy === 'trial' ? 'Un segundo…' : `Probar ${trialDays} gratis`}
        </button>
      )}
      <BuyButton access={access} busy={busy} onBuy={onBuy} primary={over} />
      {access.state === 'none' && (
        <p className="mt-3 text-xs text-ash">La prueba no pide tarjeta ni datos. Cuando termina, no se cobra nada.</p>
      )}
      <RestoreForm busy={busy} onRestore={onRestore} />
    </section>
  );
}

function BuyButton({
  access,
  busy,
  onBuy,
  primary,
}: {
  access: AccessPayload;
  busy: Busy;
  onBuy: () => void;
  primary: boolean;
}) {
  if (!access.paypal) {
    return <p className="mt-4 text-sm text-dust">Los pagos con PayPal se habilitan muy pronto.</p>;
  }
  return (
    <button
      type="button"
      className={`${primary ? 'btn-lamp text-lg' : 'btn-ghost'} mt-3 w-full`}
      onClick={onBuy}
      disabled={busy !== null}
    >
      {busy === 'buy' ? 'Yendo a PayPal…' : `Desbloquear para siempre · ${price} con PayPal`}
    </button>
  );
}

function RestoreForm({ busy, onRestore }: { busy: Busy; onRestore: (code: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (code.trim() && (await onRestore(code.trim()))) setOpen(false);
  }
  if (!open) {
    return (
      <button
        type="button"
        className="mt-4 text-sm text-dust underline underline-offset-2 hover:text-bone"
        onClick={() => setOpen(true)}
      >
        ¿Ya pagaste en otro celular o compu?
      </button>
    );
  }
  return (
    <form className="mt-4 rounded-2xl border border-seam bg-black/30 p-4 text-left" onSubmit={submit}>
      <label htmlFor="codigo" className="text-sm font-semibold text-bone">
        Número de transacción de PayPal
      </label>
      <p className="mt-1 text-xs text-dust">
        Está en el mail que te mandó PayPal cuando pagaste (17 letras y números, por ejemplo 8MC585209K746392H).
      </p>
      <div className="mt-2 flex gap-2">
        <input
          id="codigo"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          className="min-w-0 flex-1 rounded-xl border border-seam bg-black/50 px-3 py-2 font-mono text-bone uppercase outline-none focus:border-lamp"
        />
        <button type="submit" className="btn-lamp px-4" disabled={busy !== null || !code.trim()}>
          {busy === 'restore' ? '…' : 'Recuperar'}
        </button>
      </div>
    </form>
  );
}

function PlayHub({
  access,
  stats,
  busy,
  onPlay,
  onBuy,
  onRestore,
}: {
  access: AccessPayload;
  stats: LocalStats;
  busy: Busy;
  onPlay: () => void;
  onBuy: () => void;
  onRestore: (code: string) => Promise<boolean>;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="panel animate-rise rounded-3xl p-6 text-center sm:p-8">
      <p className="chip border border-amatista/40 bg-amatista/10 text-[#dcc4ff]">∞ Modo ilimitado</p>
      <h1 className="mt-3 text-balance font-display text-3xl leading-tight text-bone sm:text-4xl">
        Cavá todo lo que quieras
      </h1>
      <p className="mx-auto mt-3 max-w-md text-balance text-dust">
        {RULES.questionsPerDay} preguntas al azar de todo el archivo, con la misma mecha de {RULES.secondsPerQuestion}{' '}
        segundos. Terminás una y arrancás otra.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3 text-left">
        <div className="rounded-2xl border border-seam bg-black/30 p-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-dust">Tu récord</p>
          <p className="mt-1 font-display text-xl text-bone">{formatInt(stats.best)} m</p>
        </div>
        <div className="rounded-2xl border border-seam bg-black/30 p-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-dust">Partidas</p>
          <p className="mt-1 font-display text-xl text-bone">{formatInt(stats.rounds)}</p>
        </div>
      </div>

      <button type="button" className="btn-lamp mt-6 w-full text-lg" onClick={onPlay} disabled={busy !== null}>
        {busy === 'round' ? 'Buscando preguntas…' : 'Nueva partida ⛏️'}
      </button>

      {access.state === 'trial' && (
        <div className="mt-5 rounded-2xl border border-lamp/30 bg-lamp/5 p-4">
          <p className="text-sm text-bone">
            Prueba gratis: te quedan{' '}
            <b className="text-lamp">{access.trialEndsAt ? <TimeLeft until={access.trialEndsAt} /> : '—'}</b>.
          </p>
          <BuyButton access={access} busy={busy} onBuy={onBuy} primary={false} />
          <RestoreForm busy={busy} onRestore={onRestore} />
        </div>
      )}

      {access.state === 'paid' && access.gift && !access.code && (
        <div className="mt-5 rounded-2xl border border-lamp/30 bg-lamp/5 p-4 text-left">
          <p className="text-sm font-semibold text-bone">🎁 Modo ilimitado de regalo</p>
          <p className="mt-1 text-xs text-dust">
            Viene con tu cuenta: entrá con ella en cualquier celular o compu y lo tenés desbloqueado.
          </p>
        </div>
      )}

      {access.state === 'paid' && access.code && (
        <div className="mt-5 rounded-2xl border border-seam bg-black/30 p-4 text-left">
          <p className="text-sm font-semibold text-bone">✓ Desbloqueado para siempre</p>
          <p className="mt-1 text-xs text-dust">
            Tu número de transacción sirve para desbloquear en otro celular o compu. También está en el mail de PayPal.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-[11rem] flex-1 rounded-lg bg-black/50 px-3 py-2 font-mono text-[15px] tracking-wide break-all text-bone select-all">
              {access.code}
            </code>
            <button
              type="button"
              className="btn-ghost px-3 py-2 text-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(access.code ?? '').then(() => setCopied(true));
              }}
            >
              {copied ? 'Copiado ✓' : 'Copiar'}
            </button>
          </div>
        </div>
      )}

      <p className="mt-5 text-xs text-ash">
        Con cuenta, cada partida suma metros en los rankings de la semana y el histórico, y la mejor entra al{' '}
        <Link href="/ranking?tipo=ilimitado" className="underline underline-offset-2 hover:text-bone">
          ranking del modo ilimitado
        </Link>
        . La excavación del día sigue siendo una sola y es la que cuenta para la racha.{' '}
        <Link href="/" className="underline underline-offset-2 hover:text-bone">
          Ir a la de hoy
        </Link>
      </p>
    </section>
  );
}
