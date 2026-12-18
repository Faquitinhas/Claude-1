/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  CONFIGURACIÓN DEL JUEGO — todo lo que se puede tocar sin meterse en el código
 * ─────────────────────────────────────────────────────────────────────────────
 *  Cambiar el nombre, las reglas, los niveles o los textos de rango se hace acá.
 *  Este archivo lo usan el cliente y el servidor: NO pongas secretos acá
 *  (los secretos van en variables de entorno, ver README).
 */

export const GAME = {
  /** Nombre del juego. Aparece en el título, el header, el texto para compartir y el manifest. */
  name: 'Lo Raro',
  /** Bajada corta (metadatos y portada). */
  tagline: 'La trivia diaria donde gana la respuesta que nadie dijo',
  /** Descripción para buscadores y redes. */
  description:
    'Siete preguntas por día. Cuanto más rara tu respuesta, más hondo cavás. ¿Hasta dónde llegás?',
  /** URL pública (se usa en el texto para compartir). Se puede pisar con NEXT_PUBLIC_SITE_URL. */
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://lo-raro.vercel.app',
  /** Cómo se le dice a cada partida diaria ("Excavación #12"). */
  roundLabel: 'Excavación',
} as const;

export const RULES = {
  /** Zona horaria que define cuándo cambia el día (00:00 de Montevideo). */
  timeZone: 'America/Montevideo',
  /** Día #1 del juego (fecha de Montevideo, AAAA-MM-DD). */
  launchDate: '2026-12-18',
  questionsPerDay: 7,
  secondsPerQuestion: 25,
  /** Margen que da el servidor por la latencia de la red antes de considerar la respuesta tarde. */
  graceMs: 3000,
  /** Profundidad = puntos × metrosPorPunto. */
  metersPerPoint: 10,
  /** Largo máximo de una respuesta (caracteres). */
  maxAnswerLength: 60,
} as const;

/**
 * RAREZA Y ARRANQUE EN FRÍO
 *
 * Al responder, la rareza de una respuesta válida se estima así:
 *
 *     rareza = (veces_que_la_dieron + K × pop_estimada) / (jugadores + K)
 *
 * - `veces_que_la_dieron` y `jugadores` son los datos reales del día ANTES de tu
 *   respuesta (los jugadores que ya respondieron esa pregunta).
 * - `pop_estimada` viene del JSON de cada respuesta (porcentaje 0–100 → 0–1).
 * - K (`priorWeight`) es cuántos "jugadores imaginarios" vale la estimación.
 *   Con 0 jugadores manda la estimación; con 10×K jugadores los datos reales
 *   pesan más del 90 %.
 */
export const RARITY = {
  priorWeight: 25,
} as const;

/**
 * NIVELES DE RAREZA (de más común a más raro).
 * `minPct`: porcentaje mínimo de jugadores que dieron la respuesta para caer en ese nivel.
 * Los intervalos son [minPct, minPct del nivel anterior). El último nivel cubre todo lo que queda.
 *
 *   Barro       ≥ 25 %          10 pts → 100 m
 *   Pedregullo  12 % – 25 %     15 pts → 150 m
 *   Cobre        6 % – 12 %     30 pts → 300 m
 *   Cuarzo       3 % –  6 %     60 pts → 600 m
 *   Oro          1 % –  3 %     85 pts → 850 m
 *   Amatista    < 1 %          100 pts → 1.000 m
 */
export const LEVELS = [
  {
    id: 1,
    key: 'barro',
    name: 'Barro',
    points: 10,
    minPct: 25,
    color: '#a0714f',
    ink: '#1c120b',
    emoji: '🟫',
    blurb: 'La dijo media mina.',
  },
  {
    id: 2,
    key: 'pedregullo',
    name: 'Pedregullo',
    points: 15,
    minPct: 12,
    color: '#b3aca4',
    ink: '#191715',
    emoji: '⬜',
    blurb: 'Bastante transitada.',
  },
  {
    id: 3,
    key: 'cobre',
    name: 'Cobre',
    points: 30,
    minPct: 6,
    color: '#e27d3f',
    ink: '#200d03',
    emoji: '🟧',
    blurb: 'Ya brilla un poco.',
  },
  {
    id: 4,
    key: 'cuarzo',
    name: 'Cuarzo',
    points: 60,
    minPct: 3,
    color: '#7fcfff',
    ink: '#04192a',
    emoji: '🟦',
    blurb: 'Pocos llegaron hasta acá.',
  },
  {
    id: 5,
    key: 'oro',
    name: 'Oro',
    points: 85,
    minPct: 1,
    color: '#ffc93d',
    ink: '#241a00',
    emoji: '🟨',
    blurb: 'Una veta que casi nadie vio.',
  },
  {
    id: 6,
    key: 'amatista',
    name: 'Amatista',
    points: 100,
    minPct: 0,
    color: '#b981ff',
    ink: '#16052e',
    emoji: '🟪',
    blurb: 'Una geoda. Casi nadie la encontró.',
  },
] as const;

/** Resultado sin puntos: respuesta inválida o vacía. */
export const NO_LEVEL = {
  id: 0,
  key: 'seco',
  name: 'Pozo seco',
  points: 0,
  color: '#5d5853',
  ink: '#f3e9dc',
  emoji: '⬛',
  blurb: 'Esa no está en la lista.',
} as const;

/** Títulos según la profundidad final (metros). Se usa el último cuyo `min` se alcanza. */
export const DEPTH_TITLES = [
  { min: 0, title: 'Apenas rasguñaste la superficie' },
  { min: 1000, title: 'Pozo de balde' },
  { min: 2000, title: 'Túnel de verdad' },
  { min: 3000, title: 'Galería profunda' },
  { min: 4000, title: 'Veta madre' },
  { min: 5000, title: 'Cerca del magma' },
  { min: 6000, title: 'Centro de la Tierra' },
] as const;

/** Límites de pedidos por IP / jugador (ventanas fijas). */
export const RATE_LIMITS = {
  /** Pedir pregunta / ver estado. */
  play: { limit: 90, windowSec: 60 },
  /** Mandar respuestas. */
  answer: { limit: 30, windowSec: 60 },
  /** Partidas nuevas por IP (para frenar a quien borra cookies). */
  newPlayPerIp: { limit: 25, windowSec: 60 * 60 },
  /** Modo práctica. */
  practice: { limit: 60, windowSec: 60 },
  /** Intentos de login del admin. */
  adminLogin: { limit: 6, windowSec: 15 * 60 },
  /** Resto del panel admin. */
  admin: { limit: 120, windowSec: 60 },
} as const;

export const MAX_SCORE = RULES.questionsPerDay * LEVELS[LEVELS.length - 1].points;
export const MAX_DEPTH = MAX_SCORE * RULES.metersPerPoint;
