import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { todayKey, type DayKey } from '@/lib/time';
import { appSecret } from './secret';
import type { MemoryStore } from './store/memory';
import type { AnswerRow, PlaySnapshot, RoundSnapshot } from './store/types';

/**
 * Modo «sin base»: en producción sin Postgres, la partida de cada jugador viaja
 * en una cookie cifrada y firmada (AES-256-GCM con una clave sacada de APP_SECRET).
 *
 * - El cliente no la puede leer ni tocar: no ve respuestas válidas ni puntajes que
 *   no le correspondan, y si la modifica, se descarta.
 * - El servidor la sigue validando y puntuando todo; la cookie es solo memoria.
 * - Si la instancia del servidor se reinicia o cambia, la partida sigue igual.
 * - Cada instancia también guarda la última copia que vio: si alguien reenvía una
 *   cookie vieja para volver a responder, gana la copia más nueva (`rev`).
 *
 * Lo que NO se puede sin base: contar respuestas entre todos los servidores. La
 * rareza usa la estimación de arranque más lo que vio cada instancia.
 */
export const PLAY_COOKIE = 'lr_play';
/** Partida ilimitada en curso (también cifrada; solo en el modo sin base). */
export const ROUND_COOKIE = 'lr_round';
const AAD = Buffer.from('lr_play:v1');
const ROUND_AAD = Buffer.from('lr_round:v1');
const MAX_TOKEN = 6000;

type PackedAnswer = [
  q: number,
  raw: string,
  answerId: string | null,
  level: number,
  points: number,
  rarity: number | null,
  timedOut: 0 | 1,
  fuzzy: 0 | 1,
  servedAt: number,
  answeredAt: number,
];

interface Packed {
  v: 1;
  p: string;
  d: DayKey;
  i: number;
  s: number | null;
  sc: number;
  st: number;
  f: number | null;
  r: number;
  a: PackedAnswer[];
}

function key(): Buffer {
  return createHash('sha256').update(`play-cookie:${appSecret()}`).digest();
}

const ms = (d: Date | null) => (d ? d.getTime() : null);
const date = (n: number | null) => (n === null ? null : new Date(n));

function pack(s: PlaySnapshot): Packed {
  return {
    v: 1,
    p: s.playerId,
    d: s.day,
    i: s.currentIndex,
    s: ms(s.servedAt),
    sc: s.score,
    st: s.startedAt.getTime(),
    f: ms(s.finishedAt),
    r: s.rev,
    a: s.answers.map((a) => [
      a.qIndex,
      a.rawAnswer,
      a.answerId,
      a.level,
      a.points,
      a.rarity,
      a.timedOut ? 1 : 0,
      a.fuzzy ? 1 : 0,
      a.servedAt.getTime(),
      a.answeredAt.getTime(),
    ]),
  };
}

function unpack(p: Packed): PlaySnapshot {
  return {
    playerId: p.p,
    day: p.d,
    currentIndex: p.i,
    servedAt: date(p.s),
    score: p.sc,
    startedAt: new Date(p.st),
    finishedAt: date(p.f),
    rev: p.r,
    answers: p.a.map(
      ([qIndex, rawAnswer, answerId, level, points, rarity, timedOut, fuzzy, servedAt, answeredAt]): AnswerRow => ({
        qIndex,
        rawAnswer,
        answerId,
        level,
        points,
        rarity,
        timedOut: timedOut === 1,
        fuzzy: fuzzy === 1,
        servedAt: new Date(servedAt),
        answeredAt: new Date(answeredAt),
      }),
    ),
  };
}

function seal(value: unknown, aad: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(aad);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** Descifra; si está tocado o no se entiende → null. */
function unseal(token: string | null | undefined, aad: Buffer): unknown {
  if (!token || token.length > MAX_TOKEN) return null;
  try {
    const buf = Buffer.from(token, 'base64url');
    if (buf.length < 29) return null;
    const decipher = createDecipheriv('aes-256-gcm', key(), buf.subarray(0, 12));
    decipher.setAAD(aad);
    decipher.setAuthTag(buf.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8'));
  } catch {
    return null;
  }
}

/** Cifra la partida para la cookie. */
export function sealPlay(snap: PlaySnapshot): string {
  return seal(pack(snap), AAD);
}

/** Descifra la cookie. Si está tocada, es de otro jugador o no se entiende → null. */
export function openPlay(token: string | null | undefined, playerId: string): PlaySnapshot | null {
  const packed = unseal(token, AAD) as Packed | null;
  if (packed?.v !== 1 || packed.p !== playerId || !Array.isArray(packed.a)) return null;
  try {
    return unpack(packed);
  } catch {
    return null;
  }
}

interface PackedRound {
  v: 1;
  id: string;
  p: string;
  d: DayKey;
  q: string[];
  i: number;
  s: number | null;
  sc: number;
  l: number[];
  st: number;
  f: number | null;
  r: number;
}

export function sealRound(snap: RoundSnapshot): string {
  const packed: PackedRound = {
    v: 1,
    id: snap.id,
    p: snap.playerId,
    d: snap.day,
    q: snap.questions,
    i: snap.currentIndex,
    s: ms(snap.servedAt),
    sc: snap.score,
    l: snap.levels,
    st: snap.startedAt.getTime(),
    f: ms(snap.finishedAt),
    r: snap.rev,
  };
  return seal(packed, ROUND_AAD);
}

export function openRoundCookie(token: string | null | undefined, playerId: string): RoundSnapshot | null {
  const p = unseal(token, ROUND_AAD) as PackedRound | null;
  if (p?.v !== 1 || p.p !== playerId || !Array.isArray(p.q) || !Array.isArray(p.l)) return null;
  return {
    id: String(p.id),
    playerId: p.p,
    day: p.d,
    questions: p.q.map(String),
    currentIndex: Number(p.i),
    servedAt: date(p.s),
    score: Number(p.sc),
    levels: p.l.map(Number),
    startedAt: new Date(p.st),
    finishedAt: date(p.f),
    rev: Number(p.r),
  };
}

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge,
});

/**
 * Sincroniza la partida entre la cookie y la memoria de esta instancia durante
 * una llamada a la API: `restore` antes, `save` después.
 */
export class PlayCookieSync {
  private fromCookie: PlaySnapshot | null = null;

  constructor(
    private readonly store: MemoryStore,
    private readonly playerId: string,
  ) {}

  restore(req: NextRequest): void {
    this.fromCookie = openPlay(req.cookies.get(PLAY_COOKIE)?.value, this.playerId);
    if (this.fromCookie) this.store.importPlay(this.fromCookie);
  }

  /** Escribe la cookie si la partida cambió (o si la de la memoria es más nueva). */
  save(res: NextResponse, now: Date = new Date()): void {
    const prev = this.fromCookie;
    const snap =
      this.store.exportPlay(this.playerId, todayKey(now)) ??
      (prev ? this.store.exportPlay(this.playerId, prev.day) : null);
    if (!snap) return;
    if (prev && prev.day === snap.day && prev.rev === snap.rev) return;
    res.cookies.set(PLAY_COOKIE, sealPlay(snap), cookieOptions(60 * 60 * 24 * 3));
  }
}

/** Lo mismo para la última partida ilimitada del jugador (modo sin base). */
export class RoundCookieSync {
  private fromCookie: RoundSnapshot | null = null;

  constructor(
    private readonly store: MemoryStore,
    private readonly playerId: string,
  ) {}

  restore(req: NextRequest): void {
    this.fromCookie = openRoundCookie(req.cookies.get(ROUND_COOKIE)?.value, this.playerId);
    if (this.fromCookie) this.store.importRound(this.fromCookie);
  }

  save(res: NextResponse): void {
    const snap = this.store.exportRound(this.playerId);
    const prev = this.fromCookie;
    if (!snap || (prev && prev.id === snap.id && prev.rev === snap.rev)) return;
    res.cookies.set(ROUND_COOKIE, sealRound(snap), cookieOptions(60 * 60 * 6));
  }
}
