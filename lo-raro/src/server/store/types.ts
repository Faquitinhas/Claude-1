import type { DaySet } from '@/lib/bank-types';
import type { DayKey } from '@/lib/time';

export interface PlayRow {
  id: string;
  playerId: string;
  day: DayKey;
  currentIndex: number;
  servedAt: Date | null;
  score: number;
  startedAt: Date;
  finishedAt: Date | null;
}

export interface AnswerRow {
  qIndex: number;
  rawAnswer: string;
  answerId: string | null;
  level: number;
  points: number;
  rarity: number | null;
  timedOut: boolean;
  fuzzy: boolean;
  servedAt: Date;
  answeredAt: Date;
}

/**
 * La partida de un jugador tal como viaja en la cookie (modo sin base): todo lo
 * de PlayRow menos el id (cada instancia pone el suyo) y con sus respuestas.
 * `rev` sube con cada cambio, para saber cuál copia es la más nueva.
 */
export interface PlaySnapshot extends Omit<PlayRow, 'id'> {
  answers: AnswerRow[];
  rev: number;
}

export interface NewAnswer extends AnswerRow {
  /** Texto normalizado (para guardar las rechazadas). */
  normalized: string;
}

export interface DayStats {
  /** q_index → jugadores que respondieron. */
  players: Map<number, number>;
  /** q_index → (answer_id → veces). */
  counts: Map<number, Map<string, number>>;
}

export interface ScoreSummary {
  finished: number;
  /** Partidas terminadas con menos puntaje que el dado. */
  below: number;
  avgScore: number;
}

export interface PlayCounts {
  started: number;
  finished: number;
}

export interface RejectedRow {
  qIndex: number;
  normalized: string;
  count: number;
}

/** Operaciones dentro de una transacción con la partida bloqueada. */
export interface PlayTx {
  /** La partida, leída con bloqueo (SELECT … FOR UPDATE). */
  play: PlayRow;
  /** Datos del día para una pregunta, ANTES de registrar la respuesta actual. */
  getCounts(qIndex: number, answerId: string | null): Promise<{ players: number; count: number }>;
  getAnswer(qIndex: number): Promise<AnswerRow | null>;
  markServed(at: Date): Promise<void>;
  /** Anota un intento que no está en la lista (para el panel admin). No toca la partida. */
  noteRejected(qIndex: number, normalized: string): Promise<void>;
  /** Inserta la respuesta, suma contadores y avanza la partida. */
  recordAnswer(
    answer: NewAnswer,
    next: { currentIndex: number; score: number; finished: boolean },
  ): Promise<void>;
}

export interface Store {
  readonly kind: 'postgres' | 'memory';

  getPlay(playerId: string, day: DayKey): Promise<PlayRow | null>;
  /** Crea la partida; si ya existe, devuelve la existente. */
  createPlay(playerId: string, day: DayKey, ipHash: string | null): Promise<PlayRow>;
  getPlayAnswers(playId: string): Promise<AnswerRow[]>;
  withPlayLock<T>(playId: string, fn: (tx: PlayTx) => Promise<T>): Promise<T>;

  getDayStats(day: DayKey): Promise<DayStats>;
  getScoreSummary(day: DayKey, score: number): Promise<ScoreSummary>;

  // Admin
  getCustomDay(day: DayKey): Promise<DaySet | null>;
  listCustomDays(from: DayKey, to: DayKey): Promise<{ day: DayKey; updatedAt: Date }[]>;
  putCustomDay(day: DayKey, set: DaySet): Promise<void>;
  deleteCustomDay(day: DayKey): Promise<void>;
  countPlays(from: DayKey, to: DayKey): Promise<Map<DayKey, PlayCounts>>;
  getRejected(day: DayKey, limitPerQuestion: number): Promise<RejectedRow[]>;

  /** Suma 1 al contador de la ventana y devuelve el valor nuevo. */
  hitRateLimit(key: string, windowSec: number, now: Date): Promise<number>;
}
