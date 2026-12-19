/** Tipos que viajan entre la API y el cliente. Nunca incluyen la lista de respuestas válidas. */

export interface AnswerResult {
  index: number;
  prompt: string;
  category: string;
  /** Lo que escribió el jugador. */
  raw: string;
  valid: boolean;
  /** Nombre canónico de la respuesta aceptada. */
  answerText: string | null;
  /** 0 = pozo seco, 1..6 = niveles. */
  level: number;
  points: number;
  timedOut: boolean;
  /** Rareza estimada en el momento de responder (0–1). */
  share: number | null;
  fuzzy: boolean;
  /**
   * La rareza salió más de la estimación previa que de datos reales (todavía
   * jugó poca gente). Solo viene en la respuesta inmediata, no en el historial.
   */
  estimated?: boolean;
}

export interface QuestionPayload {
  index: number;
  total: number;
  prompt: string;
  category: string;
  timeLimitMs: number;
  remainingMs: number;
}

export interface RevealItem {
  text: string;
  count: number;
  share: number;
}

export interface ResultItem extends AnswerResult {
  /** Jugadores que respondieron esta pregunta hoy (incluido vos). */
  players: number;
  /** Cuántos dieron tu misma respuesta (incluido vos). */
  sameCount: number;
  /** Proporción actual de jugadores que dieron tu respuesta (0–1). */
  shareNow: number | null;
  mostGiven: RevealItem | null;
  rarestGiven: RevealItem[];
  /** Respuestas válidas que nadie dio todavía (algunas, de las más raras). */
  unfound: string[];
  /** Cantidad total de respuestas válidas de la pregunta. */
  validCount: number;
}

export interface DaySummary {
  finished: number;
  below: number;
  avgScore: number;
}

export interface ResultsPayload {
  day: string;
  dayNumber: number;
  score: number;
  depth: number;
  items: ResultItem[];
  summary: DaySummary;
}

export type PlayStatus = 'new' | 'playing' | 'finished';

export interface TodayPayload {
  day: string;
  dayNumber: number;
  totalQuestions: number;
  secondsPerQuestion: number;
  nextDayAt: number;
  status: PlayStatus;
  score: number;
  answered: AnswerResult[];
  results: ResultsPayload | null;
  player?: string;
}

export type NextPayload =
  | { type: 'question'; question: QuestionPayload; score: number; player?: string }
  | { type: 'expired'; result: AnswerResult; score: number; finished: boolean; player?: string }
  | { type: 'finished'; score: number; player?: string };

/**
 * Respuesta a un intento:
 * - `result`: la pregunta se cerró (respuesta aceptada, se pasó, o se acabó el tiempo).
 * - `retry`: no se aceptó todavía y podés seguir probando mientras dure la mecha.
 *   `suggestion` viene cuando lo escrito se parece a una respuesta válida
 *   («¿Quisiste decir…?»); si es null, no está en la lista.
 *   `penaltyMs`: cuánta mecha quemó el intento (los que no están en la lista cuestan).
 */
export type AnswerPayload =
  | { type: 'result'; result: AnswerResult; score: number; finished: boolean; player?: string }
  | { type: 'retry'; raw: string; suggestion: string | null; penaltyMs: number; score: number; player?: string };

export interface PracticeDay {
  day: string;
  dayNumber: number;
}

export interface PracticeSetPayload {
  day: string;
  dayNumber: number;
  questions: { index: number; prompt: string; category: string }[];
}

export type PracticeAnswerPayload =
  | { type: 'result'; result: ResultItem }
  | { type: 'retry'; raw: string; suggestion: string | null; penaltyMs: number };

/** Lo que manda el cliente con cada intento. */
export interface AttemptBody {
  index: number;
  answer: string;
  /** Se acabó la mecha: es el último intento (una aproximada se acepta sin preguntar). */
  final?: boolean;
  /** Se pasa de la pregunta (0 puntos). */
  pass?: boolean;
}

export interface ApiError {
  error: string;
  message: string;
}

/* ───────────────────────── modo ilimitado ───────────────────────── */

/** Estado del acceso al modo ilimitado. */
export interface AccessPayload {
  /** none: nunca probó · trial: prueba vigente · trial_over: se terminó · paid: desbloqueado. */
  state: 'none' | 'trial' | 'trial_over' | 'paid';
  /** Desbloqueado de regalo en la cuenta (sin pago; ver CUENTAS_ILIMITADAS). */
  gift: boolean;
  /** Fin de la prueba (ms), si la empezó y no pagó. */
  trialEndsAt: number | null;
  /** Número de transacción de PayPal (sirve para recuperar la compra en otro navegador). */
  code: string | null;
  priceUsd: string;
  trialHours: number;
  /** Los pagos están configurados en el servidor. */
  paypal: boolean;
  /** Pase firmado para guardar en localStorage (viene en todas las respuestas del modo ilimitado). */
  proPass?: string | null;
}

export interface CheckoutPayload {
  /** A dónde mandar al jugador para pagar en PayPal. */
  approveUrl: string;
}

/** Una partida ilimitada: el token firmado viaja con cada respuesta. */
export interface UnlimitedRoundPayload {
  round: string;
  questions: { index: number; id: string; prompt: string; category: string }[];
}

export interface UnlimitedAttemptBody extends AttemptBody {
  round: string;
}

/* ───────────────────────── cuentas y rankings ───────────────────────── */

export interface AccountInfo {
  username: string;
  /** Oculta del ranking por moderación. */
  hidden: boolean;
  createdAt: number;
}

/** Estado de la sesión (GET /api/cuenta). */
export interface MePayload {
  /** Hay base de datos: las cuentas funcionan. */
  enabled: boolean;
  account: AccountInfo | null;
}

/** Respuesta de entrar, crear cuenta, recuperar y cambiar la contraseña. */
export interface AuthPayload {
  account: AccountInfo | null;
  /** Código de recuperación nuevo: se muestra una sola vez. */
  recoveryCode?: string;
  /** Partidas anónimas de este navegador que pasaron a la cuenta. */
  adopted?: number;
  proPass?: string | null;
}

export type RankingKind = 'dia' | 'semana' | 'historico' | 'rachas';

export interface RankingRow {
  rank: number;
  username: string;
  /** dia: puntos del día · semana/historico: suma de puntos · rachas: días seguidos. */
  value: number;
  /** Días jugados (en el rango; en rachas, en total). */
  days: number;
  /** Mejor día (puntos) · mejor racha (días). */
  best: number;
  me: boolean;
}

export interface RankingPayload {
  enabled: boolean;
  kind: RankingKind;
  /** Rango de días que cubre (inclusive). */
  from: string | null;
  to: string | null;
  /** Número de excavación (solo en «dia»). */
  dayNumber: number | null;
  /** Hoy (para saber si el ranking del día está en curso). */
  today: string;
  total: number;
  rows: RankingRow[];
  /** Tu fila (esté o no en el top), o null si no tenés cuenta o no jugaste. */
  me: RankingRow | null;
  account: AccountInfo | null;
}
