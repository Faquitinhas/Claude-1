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
  secondsPerQuestion: 20,
  /**
   * Cada intento que no está en la lista quema estos segundos de mecha
   * (se puede seguir probando, pero equivocarse cuesta).
   */
  missPenaltySec: 3,
  /** Margen que da el servidor por la latencia de la red antes de considerar la respuesta tarde. */
  graceMs: 3000,
  /** Profundidad = puntos × metrosPorPunto (con 7 «¡Lo Raro!» se bajan 7.000 m). */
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
 * NIVEL DE ARRANQUE: con qué nivel sale cada respuesta antes de que juegue nadie.
 * Depende del puesto en la lista (de la más común a la más rara), y se reparte
 * por PROPORCIÓN de la lista: en una lista de 40 y en una de 400, «¡Lo Raro!» es
 * solo la punta más escondida. Así no alcanza con no decir la obvia.
 *
 * `head`: popularidad estimada (%) de los primeros puestos, fijos.
 * `tail`: el resto de la lista, con anclas [fracción del resto, %] que se unen en
 * escala logarítmica (0 = el primero después de `head`, 1 = el último).
 * Con la escalera "normal" queda así:
 *
 *   puesto 1                  → Puro barro      (30 %)
 *   puesto 2                  → Piedra nomás    (16 %)
 *   el 10 % que sigue         → ¡Algo brilla!   (9,5 % … 4 %)
 *   hasta el 42 % del resto   → ¡Cristal!       (4 % … 1 %)
 *   hasta el 86 % del resto   → ¡Oro!           (1 % … 0,2 %)
 *   el 14 % del final         → ¡Lo Raro!       (menos de 0,2 %)
 *
 * "plana" es para preguntas donde ninguna respuesta se lleva todo (colores,
 * útiles, cosas del baño): los tres primeros arrancan en Piedra nomás.
 * "dispersa" es para preguntas de "cualquier cosa sirve" (un número del 1 al
 * 100): nadie pasa del 10 % y hay muchas en ¡Algo brilla! y ¡Cristal!.
 * Se elige por pregunta con `arranque=plana` en las fuentes del banco, y cada
 * respuesta se puede fijar a mano con un número o un nivel (ver README).
 */
export const START_LADDERS = {
  normal: {
    head: [30, 16],
    tail: [[0, 9.5], [0.1, 4], [0.42, 1], [0.86, 0.2], [1, 0.08]],
  },
  plana: {
    head: [18, 15, 12.5],
    tail: [[0, 9], [0.12, 4], [0.45, 1], [0.86, 0.2], [1, 0.08]],
  },
  dispersa: {
    head: [],
    tail: [[0, 9], [0.25, 4], [0.62, 1], [0.9, 0.2], [1, 0.08]],
  },
} as const satisfies Record<string, { head: readonly number[]; tail: readonly (readonly [number, number])[] }>;
export type StartLadder = keyof typeof START_LADDERS;

/**
 * NIVELES DE RAREZA (de más común a más raro).
 * `minPct`: porcentaje mínimo de jugadores que dieron la respuesta para caer en ese nivel.
 * Los intervalos son [minPct, minPct del nivel anterior). El último nivel cubre todo lo que queda.
 *
 *   Puro barro       ≥ 20 %           10 pts →   100 m
 *   Piedra nomás     10 % – 20 %      15 pts →   150 m
 *   ¡Algo brilla!     4 % – 10 %      30 pts →   300 m
 *   ¡Cristal!         1 % –  4 %      60 pts →   600 m
 *   ¡Oro!           0,2 % –  1 %      85 pts →   850 m
 *   ¡Lo Raro!       < 0,2 %          100 pts → 1.000 m
 *
 * La animación de la mina no es proporcional a los metros: cada nivel baja
 * mucho más que el anterior (ver `dive` y DIVE_VH en MineScene.tsx), así que un
 * ¡Lo Raro! se ve como una caída enorme aunque sume 1.000 m.
 *
 * Los nombres son lo que grita el capataz cuando ve lo que sacaste. El último
 * lleva el nombre del juego (si cambiás GAME.name, cambia solo).
 * `key` es interno (íconos, fuentes del banco): no hace falta tocarlo.
 */
export const LEVELS = [
  {
    id: 1,
    key: 'barro',
    name: 'Puro barro',
    points: 10,
    minPct: 20,
    color: '#a0714f',
    ink: '#1c120b',
    emoji: '🟫',
    blurb: 'La dijo media mina.',
  },
  {
    id: 2,
    key: 'piedra',
    name: 'Piedra nomás',
    points: 15,
    minPct: 10,
    color: '#b3aca4',
    ink: '#191715',
    emoji: '⬜',
    blurb: 'Bastante transitada.',
  },
  {
    id: 3,
    key: 'brilla',
    name: '¡Algo brilla!',
    points: 30,
    minPct: 4,
    color: '#e27d3f',
    ink: '#200d03',
    emoji: '🟧',
    blurb: 'Esa no la dice cualquiera.',
  },
  {
    id: 4,
    key: 'cristal',
    name: '¡Cristal!',
    points: 60,
    minPct: 1,
    color: '#7fcfff',
    ink: '#04192a',
    emoji: '🟦',
    blurb: 'Pocos llegaron hasta acá.',
  },
  {
    id: 5,
    key: 'oro',
    name: '¡Oro!',
    points: 85,
    minPct: 0.2,
    color: '#ffc93d',
    ink: '#241a00',
    emoji: '🟨',
    blurb: 'Una veta que casi nadie vio.',
  },
  {
    id: 6,
    key: 'raro',
    name: `¡${GAME.name}!`,
    points: 100,
    minPct: 0,
    color: '#b981ff',
    ink: '#16052e',
    emoji: '🟪',
    blurb: 'Casi nadie la encontró. Eso es lo raro.',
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
  answer: { limit: 90, windowSec: 60 },
  /** Partidas nuevas por IP (para frenar a quien borra cookies). */
  newPlayPerIp: { limit: 25, windowSec: 60 * 60 },
  /** Modo práctica. */
  practice: { limit: 150, windowSec: 60 },
  /** Modo ilimitado: partidas nuevas y respuestas. */
  unlimited: { limit: 150, windowSec: 60 },
  /** Estado del acceso, prueba, pago y recuperar compra. */
  pro: { limit: 30, windowSec: 60 },
  /** Pruebas gratis nuevas por IP (contra quien borra todo para volver a probar). */
  trialPerIp: { limit: 3, windowSec: 30 * 24 * 60 * 60 },
  /** Veces que un mismo pago de PayPal puede desbloquear un navegador (celular, compu, tablet…). */
  unlockPerPayment: { limit: 6, windowSec: 30 * 24 * 60 * 60 },
  /** Ver rankings. */
  ranking: { limit: 120, windowSec: 60 },
  /** Cuenta: ver la sesión, salir, cambiar contraseña, código nuevo, borrar. */
  account: { limit: 30, windowSec: 60 },
  /** Cuentas nuevas por IP. */
  signup: { limit: 8, windowSec: 60 * 60 },
  /** Intentos de entrar por IP y por nombre de usuario (frena a quien prueba contraseñas). */
  login: { limit: 30, windowSec: 15 * 60 },
  loginPerName: { limit: 10, windowSec: 15 * 60 },
  /** Recuperar la cuenta con el código, por IP y por nombre. */
  recover: { limit: 10, windowSec: 60 * 60 },
  recoverPerName: { limit: 5, windowSec: 60 * 60 },
  /** Intentos de login del admin. */
  adminLogin: { limit: 6, windowSec: 15 * 60 },
  /** Resto del panel admin. */
  admin: { limit: 120, windowSec: 60 },
} as const;

/**
 * MODO ILIMITADO (pago)
 *
 * Partidas sin límite con preguntas al azar de todo el banco. Se prueba gratis
 * unas horas y después se desbloquea para siempre con un pago único por PayPal.
 * Las claves de PayPal van en variables de entorno (ver README), nunca acá.
 */
export const UNLIMITED = {
  /** Precio del desbloqueo (dólares, con dos decimales). */
  priceUsd: '2.00',
  /** Duración de la prueba gratis. */
  trialHours: 48,
  /** Preguntas por partida (cada una de una categoría distinta). */
  questionsPerRound: 7,
  /** Cuánto dura una partida ilimitada antes de vencer (por si quedó abierta). */
  roundTtlMinutes: 120,
} as const;

/** RANKINGS (necesitan cuentas, y las cuentas necesitan base de datos). */
export const RANKING = {
  /** Cuántas filas se muestran en cada ranking (tu puesto se muestra aparte si quedás afuera). */
  size: 50,
} as const;

export const MAX_SCORE = RULES.questionsPerDay * LEVELS[LEVELS.length - 1].points;
export const MAX_DEPTH = MAX_SCORE * RULES.metersPerPoint;
