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

/* ───────────────────────── cuentas y rankings ───────────────────────── */

/** Pase del modo ilimitado guardado en la cuenta (mismos campos que el de la cookie). */
export interface StoredPass {
  ts?: number;
  tx?: string;
  pa?: number;
}

export interface AccountRow {
  /** También es el id de jugador de sus partidas (plays.player_id). */
  id: string;
  username: string;
  usernameKey: string;
  passwordHash: string;
  recoveryHash: string;
  sessionVersion: number;
  pass: StoredPass;
  hidden: boolean;
  createdAt: Date;
}

export interface NewAccount {
  id: string;
  username: string;
  usernameKey: string;
  passwordHash: string;
  recoveryHash: string;
  pass: StoredPass;
  ipHash: string | null;
}

export interface AccountPatch {
  passwordHash?: string;
  recoveryHash?: string;
  /** Sube session_version: se cierran las sesiones abiertas en otros dispositivos. */
  bumpSession?: boolean;
  pass?: StoredPass;
  hidden?: boolean;
}

/** Fila del panel admin. */
export interface AccountListRow {
  id: string;
  username: string;
  createdAt: Date;
  hidden: boolean;
  paid: boolean;
  plays: number;
  totalScore: number;
  lastDay: DayKey | null;
}

export type RankingKind = 'dia' | 'semana' | 'historico' | 'rachas' | 'ilimitado';

export interface RankingQuery {
  kind: RankingKind;
  /**
   * Rango de días (inclusive). En «rachas» se usa solo `to` (hoy).
   * «semana» e «historico» suman la del día y las partidas ilimitadas del rango;
   * «ilimitado» toma la mejor partida ilimitada del rango.
   */
  from: DayKey;
  to: DayKey;
  limit: number;
  /** Cuenta que consulta: si no entra en el top, se devuelve aparte. */
  me: string | null;
}

export interface RankingEntry {
  /** Puesto (los empates comparten puesto). */
  rank: number;
  accountId: string;
  username: string;
  /** Puntaje del día · suma del rango · racha vigente · mejor partida ilimitada. */
  value: number;
  /** Días jugados en el rango (en rachas: días jugados en total). */
  days: number;
  /** Partidas ilimitadas jugadas en el rango (en «dia» y «rachas», 0). */
  rounds: number;
  /** Mejor partida (del día o ilimitada) · mejor racha · en «ilimitado», el total de sus partidas. */
  best: number;
}

export interface RankingResult {
  rows: RankingEntry[];
  me: RankingEntry | null;
  /** Cuántas cuentas hay en este ranking. */
  total: number;
}

/* ───────────────────────── modo ilimitado ───────────────────────── */

/** Partida del modo ilimitado. Cuenta para los rankings cuando respondió al menos una. */
export interface RoundRow {
  id: string;
  playerId: string;
  /** Día en que empezó. */
  day: DayKey;
  /** Ids de las preguntas (del banco), en orden. */
  questions: string[];
  currentIndex: number;
  servedAt: Date | null;
  score: number;
  /** Nivel de cada pregunta ya respondida (0 = pozo seco). */
  levels: number[];
  startedAt: Date;
  finishedAt: Date | null;
}

export type NewRound = Pick<RoundRow, 'id' | 'playerId' | 'day' | 'questions' | 'startedAt'>;

export type RoundPatch = Partial<Pick<RoundRow, 'currentIndex' | 'servedAt' | 'score' | 'levels' | 'finishedAt'>>;

/** Partida ilimitada tal como viaja en la cookie (modo sin base). */
export interface RoundSnapshot extends RoundRow {
  rev: number;
}

export interface RoundTx {
  /** La partida, leída con bloqueo. */
  round: RoundRow;
  update(patch: RoundPatch): Promise<void>;
}

export interface RoundRecord {
  /** Partidas que cuentan (respondió al menos una pregunta). */
  rounds: number;
  /** Mejor puntaje de una partida. */
  best: number;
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

  // Cuentas
  /** Crea la cuenta. Devuelve false si el nombre ya está tomado. */
  createAccount(account: NewAccount): Promise<boolean>;
  getAccount(id: string): Promise<AccountRow | null>;
  findAccount(usernameKey: string): Promise<AccountRow | null>;
  /** Aplica los cambios y devuelve la cuenta actualizada (null si no existe). */
  updateAccount(id: string, patch: AccountPatch): Promise<AccountRow | null>;
  deleteAccount(id: string): Promise<void>;
  /**
   * Pasa a la cuenta las partidas de un jugador anónimo, salvo las de los días que
   * la cuenta ya jugó (las ilimitadas pasan todas). Devuelve cuántas del día pasó.
   */
  adoptPlays(fromPlayerId: string, accountId: string): Promise<number>;
  getRanking(query: RankingQuery): Promise<RankingResult>;
  /** Panel admin: cuentas cuyo nombre empieza con `search` (vacío = las últimas). */
  listAccounts(search: string, limit: number): Promise<AccountListRow[]>;

  // Modo ilimitado
  /**
   * Crea una partida ilimitada. Antes cierra las que el jugador dejó abiertas: las
   * que no llegó a responder se borran; el resto queda terminada con lo que sumó.
   */
  createRound(round: NewRound): Promise<RoundRow>;
  getRound(id: string): Promise<RoundRow | null>;
  withRoundLock<T>(id: string, fn: (tx: RoundTx) => Promise<T>): Promise<T>;
  /** Preguntas de las últimas `rounds` partidas del jugador (para no repetirlas). */
  recentRoundQuestions(playerId: string, rounds: number): Promise<string[]>;
  roundRecord(playerId: string): Promise<RoundRecord>;

  /** Suma 1 al contador de la ventana y devuelve el valor nuevo. */
  hitRateLimit(key: string, windowSec: number, now: Date): Promise<number>;
}
