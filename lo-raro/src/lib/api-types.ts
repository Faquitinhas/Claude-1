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

export interface AnswerPayload {
  result: AnswerResult;
  score: number;
  finished: boolean;
  player?: string;
}

export interface PracticeDay {
  day: string;
  dayNumber: number;
}

export interface PracticeSetPayload {
  day: string;
  dayNumber: number;
  questions: { index: number; prompt: string; category: string }[];
}

export interface PracticeAnswerPayload {
  result: ResultItem;
}

export interface ApiError {
  error: string;
  message: string;
}
