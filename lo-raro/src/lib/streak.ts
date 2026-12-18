import { addDays, type DayKey } from './time';

/**
 * Racha de días jugados. Se guarda en localStorage (la lógica pura está acá para testearla).
 */
export interface StreakState {
  current: number;
  best: number;
  lastDay: DayKey | null;
  /** Historial: día → puntaje. */
  history: Record<DayKey, number>;
}

export const EMPTY_STREAK: StreakState = { current: 0, best: 0, lastDay: null, history: {} };

/** Registra una partida terminada en `day`. Es idempotente para el mismo día. */
export function recordPlayed(state: StreakState, day: DayKey, score: number): StreakState {
  const history = { ...state.history, [day]: score };
  if (state.lastDay === day) return { ...state, history };
  let current = 1;
  if (state.lastDay && addDays(state.lastDay, 1) === day) current = state.current + 1;
  // Si se registra un día viejo (no debería pasar), no rompemos la racha actual.
  if (state.lastDay && state.lastDay > day) {
    return { ...state, history };
  }
  return { current, best: Math.max(state.best, current), lastDay: day, history };
}

/** Racha vigente vista desde `today`: si no jugaste ni hoy ni ayer, se cortó. */
export function liveStreak(state: StreakState, today: DayKey): number {
  if (!state.lastDay) return 0;
  if (state.lastDay === today || addDays(state.lastDay, 1) === today) return state.current;
  return 0;
}

const KEY = 'loraro:streak:v1';

export function loadStreak(): StreakState {
  if (typeof window === 'undefined') return EMPTY_STREAK;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY_STREAK;
    const parsed = JSON.parse(raw) as Partial<StreakState>;
    return {
      current: Number(parsed.current) || 0,
      best: Number(parsed.best) || 0,
      lastDay: typeof parsed.lastDay === 'string' ? parsed.lastDay : null,
      history: parsed.history && typeof parsed.history === 'object' ? parsed.history : {},
    };
  } catch {
    return EMPTY_STREAK;
  }
}

export function saveStreak(state: StreakState): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* modo privado o storage lleno: no pasa nada */
  }
}
