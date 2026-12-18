import type { DaySet } from '@/lib/bank-types';
import type { DayKey } from '@/lib/time';
import { finishRanking, streaksOf, type RankCandidate } from './ranking-order';
import type {
  AccountListRow,
  AccountPatch,
  AccountRow,
  AnswerRow,
  DayStats,
  NewAccount,
  NewAnswer,
  PlayCounts,
  PlayRow,
  PlaySnapshot,
  PlayTx,
  RejectedRow,
  RankingQuery,
  RankingResult,
  ScoreSummary,
  Store,
} from './types';

/**
 * Almacenamiento en memoria: para desarrollo local sin base de datos y para tests.
 * Se pierde al reiniciar el servidor.
 *
 * En producción sin base (modo «sin base», ver play-cookie.ts) también se usa,
 * pero la partida de cada jugador viaja además en una cookie cifrada:
 * exportPlay/importPlay la sacan y la vuelven a cargar.
 */
export class MemoryStore implements Store {
  readonly kind = 'memory' as const;

  private seq = 0;
  private plays = new Map<string, PlayRow>(); // id → play
  private playIndex = new Map<string, string>(); // `${player}|${day}` → id
  private answers = new Map<string, Map<number, AnswerRow>>(); // playId → (q → row)
  private totals = new Map<string, number>(); // `${day}|${q}` → players
  private counts = new Map<string, Map<string, number>>(); // `${day}|${q}` → (answer → count)
  private rejected = new Map<string, Map<string, number>>(); // `${day}|${q}` → (norm → count)
  private custom = new Map<DayKey, { set: DaySet; updatedAt: Date }>();
  private limits = new Map<string, number>();
  private locks = new Map<string, Promise<unknown>>();
  private revs = new Map<string, number>(); // playId → cambios
  private accounts = new Map<string, AccountRow>(); // id → cuenta
  private accountKeys = new Map<string, string>(); // username_key → id

  private touch(playId: string) {
    this.revs.set(playId, (this.revs.get(playId) ?? 0) + 1);
  }

  async getPlay(playerId: string, day: DayKey): Promise<PlayRow | null> {
    const id = this.playIndex.get(`${playerId}|${day}`);
    return id ? clone(this.plays.get(id)!) : null;
  }

  async createPlay(playerId: string, day: DayKey): Promise<PlayRow> {
    const key = `${playerId}|${day}`;
    const existing = this.playIndex.get(key);
    if (existing) return clone(this.plays.get(existing)!);
    const id = String(++this.seq);
    const row: PlayRow = {
      id,
      playerId,
      day,
      currentIndex: 0,
      servedAt: null,
      score: 0,
      startedAt: new Date(),
      finishedAt: null,
    };
    this.plays.set(id, row);
    this.playIndex.set(key, id);
    this.touch(id);
    return clone(row);
  }

  async getPlayAnswers(playId: string): Promise<AnswerRow[]> {
    const m = this.answers.get(playId);
    return m ? [...m.values()].sort((a, b) => a.qIndex - b.qIndex).map(clone) : [];
  }

  async withPlayLock<T>(playId: string, fn: (tx: PlayTx) => Promise<T>): Promise<T> {
    const prev = this.locks.get(playId) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    const chain = prev.then(() => mine);
    this.locks.set(playId, chain);
    await prev;
    try {
      const play = this.plays.get(playId);
      if (!play) throw new Error('Partida inexistente');
      const tx: PlayTx = {
        play: clone(play),
        getCounts: async (q, answerId) => {
          const k = `${play.day}|${q}`;
          return {
            players: this.totals.get(k) ?? 0,
            count: answerId ? (this.counts.get(k)?.get(answerId) ?? 0) : 0,
          };
        },
        getAnswer: async (q) => {
          const row = this.answers.get(playId)?.get(q);
          return row ? clone(row) : null;
        },
        markServed: async (at) => {
          play.servedAt = at;
          this.touch(playId);
        },
        noteRejected: async (q, normalized) => {
          if (normalized) bump(this.rejected, `${play.day}|${q}`, normalized);
        },
        recordAnswer: async (answer: NewAnswer, next) => {
          let m = this.answers.get(playId);
          if (!m) this.answers.set(playId, (m = new Map()));
          if (m.has(answer.qIndex)) return;
          const { normalized, ...row } = answer;
          m.set(answer.qIndex, { ...row });
          const k = `${play.day}|${answer.qIndex}`;
          this.totals.set(k, (this.totals.get(k) ?? 0) + 1);
          if (answer.answerId) bump(this.counts, k, answer.answerId);
          else if (normalized) bump(this.rejected, k, normalized);
          play.currentIndex = next.currentIndex;
          play.score = next.score;
          play.servedAt = null;
          play.finishedAt = next.finished ? new Date() : null;
          this.touch(playId);
        },
      };
      return await fn(tx);
    } finally {
      release();
      if (this.locks.get(playId) === chain) this.locks.delete(playId);
    }
  }

  /** Copia de la partida de un jugador, para guardarla en la cookie. */
  exportPlay(playerId: string, day: DayKey): PlaySnapshot | null {
    const id = this.playIndex.get(`${playerId}|${day}`);
    const play = id ? this.plays.get(id) : undefined;
    if (!id || !play) return null;
    const answers = [...(this.answers.get(id)?.values() ?? [])].sort((a, b) => a.qIndex - b.qIndex);
    const snap: PlaySnapshot & { id?: string } = clone({ ...play, answers, rev: this.revs.get(id) ?? 0 });
    delete snap.id;
    return snap;
  }

  /**
   * Carga una partida que vino en la cookie, si acá no está o la de acá es más
   * vieja. No toca los contadores del día (esas respuestas ya se contaron donde se
   * dieron). Devuelve true si la cargó.
   */
  importPlay(snap: PlaySnapshot): boolean {
    const key = `${snap.playerId}|${snap.day}`;
    const existing = this.playIndex.get(key);
    if (existing && (this.revs.get(existing) ?? 0) >= snap.rev) return false;
    const id = existing ?? String(++this.seq);
    const { answers, rev, ...fields } = clone(snap);
    const row: PlayRow = { id, ...fields };
    // Si ya estaba, se actualiza en el lugar (por si otra llamada la tiene abierta).
    const current = this.plays.get(id);
    if (current) Object.assign(current, row);
    else this.plays.set(id, row);
    this.playIndex.set(key, id);
    let m = this.answers.get(id);
    if (!m) this.answers.set(id, (m = new Map()));
    m.clear();
    for (const a of answers) m.set(a.qIndex, a);
    this.revs.set(id, rev);
    return true;
  }

  async getDayStats(day: DayKey): Promise<DayStats> {
    const players = new Map<number, number>();
    const counts = new Map<number, Map<string, number>>();
    for (const [k, v] of this.totals) {
      const [d, q] = k.split('|');
      if (d === day) players.set(Number(q), v);
    }
    for (const [k, m] of this.counts) {
      const [d, q] = k.split('|');
      if (d === day) counts.set(Number(q), new Map(m));
    }
    return { players, counts };
  }

  async getScoreSummary(day: DayKey, score: number): Promise<ScoreSummary> {
    let finished = 0;
    let below = 0;
    let total = 0;
    for (const p of this.plays.values()) {
      if (p.day !== day || !p.finishedAt) continue;
      finished++;
      total += p.score;
      if (p.score < score) below++;
    }
    return { finished, below, avgScore: finished ? total / finished : 0 };
  }

  async getCustomDay(day: DayKey): Promise<DaySet | null> {
    const c = this.custom.get(day);
    return c ? structuredClone(c.set) : null;
  }

  async listCustomDays(from: DayKey, to: DayKey) {
    return [...this.custom.entries()]
      .filter(([d]) => d >= from && d <= to)
      .map(([day, v]) => ({ day, updatedAt: v.updatedAt }))
      .sort((a, b) => a.day.localeCompare(b.day));
  }

  async putCustomDay(day: DayKey, set: DaySet): Promise<void> {
    this.custom.set(day, { set: structuredClone(set), updatedAt: new Date() });
  }

  async deleteCustomDay(day: DayKey): Promise<void> {
    this.custom.delete(day);
  }

  async countPlays(from: DayKey, to: DayKey): Promise<Map<DayKey, PlayCounts>> {
    const out = new Map<DayKey, PlayCounts>();
    for (const p of this.plays.values()) {
      if (p.day < from || p.day > to) continue;
      const c = out.get(p.day) ?? { started: 0, finished: 0 };
      c.started++;
      if (p.finishedAt) c.finished++;
      out.set(p.day, c);
    }
    return out;
  }

  async getRejected(day: DayKey, limitPerQuestion: number): Promise<RejectedRow[]> {
    const rows: RejectedRow[] = [];
    for (const [k, m] of this.rejected) {
      const [d, q] = k.split('|');
      if (d !== day) continue;
      [...m.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limitPerQuestion)
        .forEach(([normalized, count]) => rows.push({ qIndex: Number(q), normalized, count }));
    }
    return rows.sort((a, b) => a.qIndex - b.qIndex || b.count - a.count);
  }

  /* ───────────── cuentas ───────────── */

  async createAccount(a: NewAccount): Promise<boolean> {
    if (this.accountKeys.has(a.usernameKey) || this.accounts.has(a.id)) return false;
    this.accounts.set(a.id, {
      id: a.id,
      username: a.username,
      usernameKey: a.usernameKey,
      passwordHash: a.passwordHash,
      recoveryHash: a.recoveryHash,
      sessionVersion: 1,
      pass: { ...a.pass },
      hidden: false,
      createdAt: new Date(),
    });
    this.accountKeys.set(a.usernameKey, a.id);
    return true;
  }

  async getAccount(id: string): Promise<AccountRow | null> {
    const a = this.accounts.get(id);
    return a ? clone(a) : null;
  }

  async findAccount(usernameKey: string): Promise<AccountRow | null> {
    const id = this.accountKeys.get(usernameKey);
    return id ? this.getAccount(id) : null;
  }

  async updateAccount(id: string, patch: AccountPatch): Promise<AccountRow | null> {
    const a = this.accounts.get(id);
    if (!a) return null;
    if (patch.passwordHash !== undefined) a.passwordHash = patch.passwordHash;
    if (patch.recoveryHash !== undefined) a.recoveryHash = patch.recoveryHash;
    if (patch.bumpSession) a.sessionVersion++;
    if (patch.pass !== undefined) a.pass = { ...patch.pass };
    if (patch.hidden !== undefined) a.hidden = patch.hidden;
    return clone(a);
  }

  async deleteAccount(id: string): Promise<void> {
    const a = this.accounts.get(id);
    if (!a) return;
    this.accounts.delete(id);
    this.accountKeys.delete(a.usernameKey);
  }

  async adoptPlays(fromPlayerId: string, accountId: string): Promise<number> {
    if (fromPlayerId === accountId) return 0;
    let moved = 0;
    for (const [id, p] of this.plays) {
      if (p.playerId !== fromPlayerId) continue;
      const target = `${accountId}|${p.day}`;
      if (this.playIndex.has(target)) continue;
      this.playIndex.delete(`${fromPlayerId}|${p.day}`);
      p.playerId = accountId;
      this.playIndex.set(target, id);
      this.touch(id);
      moved++;
    }
    return moved;
  }

  async getRanking(q: RankingQuery): Promise<RankingResult> {
    const byAccount = new Map<string, PlayRow[]>();
    for (const p of this.plays.values()) {
      const a = this.accounts.get(p.playerId);
      if (!a || a.hidden || !p.finishedAt) continue;
      let list = byAccount.get(a.id);
      if (!list) byAccount.set(a.id, (list = []));
      list.push(p);
    }
    const candidates: RankCandidate[] = [];
    for (const [id, plays] of byAccount) {
      const a = this.accounts.get(id)!;
      const base = { accountId: id, username: a.username, usernameKey: a.usernameKey, firstDone: 0 };
      if (q.kind === 'rachas') {
        const s = streaksOf(
          plays.map((p) => p.day),
          q.to,
        );
        if (s.current > 0) candidates.push({ ...base, value: s.current, best: s.best, days: s.total });
        continue;
      }
      const inRange = plays.filter((p) => p.day >= q.from && p.day <= q.to);
      if (!inRange.length) continue;
      candidates.push({
        ...base,
        value: inRange.reduce((t, p) => t + p.score, 0),
        days: inRange.length,
        best: Math.max(...inRange.map((p) => p.score)),
        firstDone: Math.min(...inRange.map((p) => p.finishedAt!.getTime())),
      });
    }
    return finishRanking(q.kind, candidates, q.limit, q.me);
  }

  async listAccounts(search: string, limit: number): Promise<AccountListRow[]> {
    const rows: AccountListRow[] = [];
    for (const a of this.accounts.values()) {
      if (!a.usernameKey.startsWith(search)) continue;
      const plays = [...this.plays.values()].filter((p) => p.playerId === a.id && p.finishedAt);
      rows.push({
        id: a.id,
        username: a.username,
        createdAt: a.createdAt,
        hidden: a.hidden,
        paid: Boolean(a.pass.tx),
        plays: plays.length,
        totalScore: plays.reduce((t, p) => t + p.score, 0),
        lastDay: plays.reduce<string | null>((m, p) => (m && m > p.day ? m : p.day), null),
      });
    }
    return rows.sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).slice(0, limit);
  }

  async hitRateLimit(key: string, windowSec: number, now: Date): Promise<number> {
    const windowStart = Math.floor(now.getTime() / 1000 / windowSec) * windowSec;
    const k = `${key}|${windowStart}`;
    const v = (this.limits.get(k) ?? 0) + 1;
    this.limits.set(k, v);
    if (this.limits.size > 50_000) this.limits.clear();
    return v;
  }
}

function bump(map: Map<string, Map<string, number>>, key: string, inner: string) {
  let m = map.get(key);
  if (!m) map.set(key, (m = new Map()));
  m.set(inner, (m.get(inner) ?? 0) + 1);
}

function clone<T extends object>(v: T): T {
  return structuredClone(v);
}

/** Instancia única que sobrevive al hot-reload de `next dev`. */
export function getMemoryStore(): MemoryStore {
  const g = globalThis as unknown as { __loRaroMemoryStore?: MemoryStore };
  g.__loRaroMemoryStore ??= new MemoryStore();
  return g.__loRaroMemoryStore;
}
