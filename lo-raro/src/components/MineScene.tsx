'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { RULES } from '@/config';
import { diveDepth, diveMs, levelForDive, MAX_DIVE } from '@/lib/dive';
import { levelById } from '@/lib/levels';
import { LevelIcon } from './LevelIcon';

/**
 * Escena de fondo: un corte de la tierra con sus estratos. Con cada respuesta
 * toda la columna sube y el taladro (que queda fijo en pantalla) parece bajar
 * por el túnel.
 *
 * La bajada NO es proporcional a los metros: cada nivel cae mucho más que el
 * anterior (DIVE_VH). Un «Puro barro» apenas mueve el taladro; un «¡Lo Raro!»
 * es una caída libre de pantalla y media, con líneas de velocidad, piedras que
 * suben, un golpe al llegar y un fogonazo del color del nivel. Por eso la regla
 * y los carteles de los estratos no dicen metros: los metros de verdad los
 * cuenta el marcador.
 *
 * Unidades: todo se mide en vh de pantalla desde la superficie.
 */
const SKY = 18; // vh de cielo sobre la superficie
const START_HOLE = 6; // el pozo arranca con 6vh cavados
const GROUND = RULES.questionsPerDay * MAX_DIVE; // siete «¡Lo Raro!» llegan al fondo
const BOTTOM_EXTRA = 80;
const TOTAL = SKY + GROUND + BOTTOM_EXTRA;
const DRILL_TIP = SKY + START_HOLE; // vh desde arriba de la pantalla
const DRILL_H = 78; // px
const WHEEL_Y = SKY - 12.5; // vh, rueda del castillete
const EASE = 'cubic-bezier(.5,.05,.25,1)';
const RISE_MS = 1400; // volver a la superficie (partida nueva)

interface Stratum {
  name: string;
  /** vh desde la superficie */
  from: number;
  color: string;
  image: string;
  size: string;
  dust: string;
}

/** PRNG con semilla: la textura sale igual en el servidor y en el navegador. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** [color, opacidad, cantidad, radio mínimo, radio máximo] */
type Grain = [string, number, number, number, number];

/**
 * Baldosa SVG con granos desparramados al azar (con semilla). A diferencia de
 * apilar radial-gradients, no forma una grilla: la repetición recién se nota
 * cada `w × h` px. Los granos que tocan un borde se dibujan también del otro
 * lado para que la baldosa empalme sin costuras.
 */
function grains(seed: number, w: number, h: number, kinds: Grain[]): string {
  const rand = seeded(seed);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  let body = '';
  for (const [color, opacity, count, rMin, rMax] of kinds) {
    body += `<g fill='${color}' fill-opacity='${opacity}'>`;
    for (let i = 0; i < count; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const rx = rMin + rand() * (rMax - rMin);
      const ry = rx * (0.5 + rand() * 0.5);
      const rot = Math.round(rand() * 180);
      for (const dx of [0, -w, w]) {
        for (const dy of [0, -h, h]) {
          const cx = x + dx;
          const cy = y + dy;
          if (cx < -rx || cx > w + rx || cy < -rx || cy > h + rx) continue;
          body += `<ellipse cx='${r1(cx)}' cy='${r1(cy)}' rx='${r1(rx)}' ry='${r1(ry)}' transform='rotate(${rot} ${r1(cx)} ${r1(cy)})'/>`;
        }
      }
    }
    body += '</g>';
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>${body}</svg>`;
  return `url("data:image/svg+xml,${svg.replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}")`;
}

const STRATA: Stratum[] = [
  {
    name: 'Tierra negra',
    from: 0,
    color: '#3a291d',
    image: grains(11, 170, 150, [
      ['#000', 0.35, 34, 0.8, 2],
      ['#ffe6c8', 0.09, 18, 0.7, 1.5],
      ['#000', 0.2, 6, 2.5, 4],
    ]),
    size: '170px 150px',
    dust: '#6b5140',
  },
  {
    name: 'Tierra',
    from: 22.5,
    color: '#654530',
    image: grains(23, 190, 160, [
      ['#8b6a50', 1, 6, 3, 6],
      ['#4b3222', 1, 7, 2, 4],
      ['#000', 0.3, 34, 0.8, 1.8],
      ['#ffe6c8', 0.09, 16, 0.7, 1.4],
    ]),
    size: '190px 160px',
    dust: '#8a6a52',
  },
  {
    name: 'Arcilla',
    from: 135,
    color: '#8a5236',
    image: `repeating-linear-gradient(0deg, rgb(0 0 0 / .09) 0 2px, transparent 2px 23px), ${grains(37, 180, 150, [
      ['#3c1405', 0.35, 30, 0.8, 1.8],
      ['#ffc8a0', 0.12, 16, 0.7, 1.4],
    ])}`,
    size: 'auto, 180px 150px',
    dust: '#b47a58',
  },
  {
    name: 'Arenisca',
    from: 270,
    color: '#ad7c50',
    image: `repeating-linear-gradient(177deg, rgb(255 240 210 / .07) 0 11px, transparent 11px 26px, rgb(60 30 10 / .09) 26px 30px, transparent 30px 46px), ${grains(
      41,
      160,
      140,
      [
        ['#5a3214', 0.3, 36, 0.6, 1.5],
        ['#fff5dc', 0.18, 26, 0.6, 1.3],
      ],
    )}`,
    size: 'auto, 160px 140px',
    dust: '#d6aa7c',
  },
  {
    name: 'Granito',
    from: 435,
    color: '#69625d',
    image: `radial-gradient(ellipse 140px 90px at 30% 40%, rgb(255 255 255 / .05), transparent 70%), ${grains(
      53,
      200,
      170,
      [
        ['#cd8c7d', 0.4, 22, 1.4, 3.4],
        ['#141212', 0.55, 34, 0.8, 2.6],
        ['#f5f0eb', 0.3, 22, 0.7, 1.8],
      ],
    )}`,
    size: '310px 230px, 200px 170px',
    dust: '#a39a93',
  },
  {
    name: 'Basalto',
    from: 600,
    color: '#2c282a',
    image: `repeating-linear-gradient(90deg, rgb(0 0 0 / .4) 0 2px, transparent 2px 39px), repeating-linear-gradient(0deg, rgb(255 255 255 / .045) 0 1px, transparent 1px 64px), ${grains(
      67,
      170,
      150,
      [
        ['#000', 0.4, 28, 0.8, 1.8],
        ['#fff', 0.06, 16, 0.7, 1.4],
      ],
    )}`,
    size: 'auto, auto, 170px 150px',
    dust: '#5c5658',
  },
  {
    name: 'Roca fundida',
    from: 750,
    color: '#3d150c',
    image: `radial-gradient(ellipse 70px 7px at 30% 50%, rgb(255 110 40 / .55), transparent 70%), radial-gradient(ellipse 40px 5px at 75% 20%, rgb(255 160 60 / .45), transparent 70%), radial-gradient(circle at 70% 30%, rgb(255 170 60 / .4) 0 2px, transparent 3px)`,
    size: '230px 170px, 160px 120px, 41px 43px',
    dust: '#ff8a4a',
  },
  {
    name: 'Geoda',
    from: 900,
    color: '#1d0b2c',
    image: `radial-gradient(circle at 20% 30%, rgb(200 150 255 / .75) 0 1.4px, transparent 2.4px), radial-gradient(circle at 65% 70%, rgb(255 255 255 / .5) 0 1px, transparent 1.8px), radial-gradient(ellipse 30px 12px at 50% 50%, rgb(185 129 255 / .12), transparent 70%)`,
    size: '34px 37px, 47px 43px, 120px 90px',
    dust: '#c9a2ff',
  },
];

function stratumAt(depth: number): Stratum {
  let s = STRATA[0];
  for (const st of STRATA) if (depth >= st.from) s = st;
  return s;
}

const topVh = (vh: number) => SKY + vh;

/* ───────────── decoraciones enterradas ───────────── */

type Deco = { vh: number; x: string; kind: string; size: number; rot?: number };

const DECOS: Deco[] = [
  { vh: 9, x: '78%', kind: 'root', size: 46 },
  { vh: 57, x: '14%', kind: 'bone', size: 44, rot: -18 },
  { vh: 96, x: '80%', kind: 'worm', size: 40 },
  { vh: 187.5, x: '16%', kind: 'ammonite', size: 52, rot: 12 },
  { vh: 232.5, x: '84%', kind: 'lvl-2', size: 34 },
  { vh: 322.5, x: '78%', kind: 'fish', size: 64, rot: -6 },
  { vh: 390, x: '14%', kind: 'helmet', size: 44, rot: 14 },
  { vh: 487.5, x: '82%', kind: 'lvl-4', size: 46 },
  { vh: 547.5, x: '15%', kind: 'lvl-3', size: 38, rot: 20 },
  { vh: 667.5, x: '80%', kind: 'lvl-5', size: 42 },
  { vh: 720, x: '18%', kind: 'lvl-5', size: 28 },
  { vh: 810, x: '16%', kind: 'bubble', size: 50 },
  { vh: 862.5, x: '84%', kind: 'bubble', size: 34 },
  { vh: 952.5, x: '82%', kind: 'lvl-6', size: 58 },
  { vh: 1005, x: '15%', kind: 'lvl-6', size: 46, rot: -12 },
  { vh: 1072.5, x: '50%', kind: 'geode', size: 150 },
];

function DecoSvg({ kind, size }: { kind: string; size: number }) {
  if (kind.startsWith('lvl-')) return <LevelIcon level={Number(kind.slice(4))} size={size} />;
  switch (kind) {
    case 'bone':
      return (
        <svg viewBox="0 0 48 24" width={size} height={size / 2} aria-hidden="true">
          <path
            d="M8 6a4 4 0 1 1 5 4h22a4 4 0 1 1 5 4 4 4 0 1 1-5 4H13a4 4 0 1 1-5-4 4 4 0 0 1 0-8Z"
            fill="#e9dcc3"
            stroke="#6b5a45"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 'worm':
      return (
        <svg viewBox="0 0 48 24" width={size} height={size / 2} aria-hidden="true">
          <path
            d="M4 16c6-10 10 6 16-2s10 6 16-2 6-4 8-4"
            stroke="#d98a8a"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="44" cy="8" r="1" fill="#2a1a1a" />
        </svg>
      );
    case 'root':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
          <path
            d="M24 0v14c0 6-8 8-10 16M24 12c2 6 10 6 12 16M14 30c-2 4-6 6-8 10M36 28c1 5 4 7 6 12"
            stroke="#2a1c12"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'ammonite':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
          <circle cx="24" cy="24" r="20" fill="#c49b72" stroke="#6b4a2c" strokeWidth="1.6" />
          <path
            d="M24 24m-3 0a3 3 0 1 1 6 0 7 7 0 1 1-14 0 11 11 0 1 1 22 0 15 15 0 1 1-30 0"
            stroke="#6b4a2c"
            strokeWidth="1.8"
            fill="none"
          />
        </svg>
      );
    case 'fish':
      return (
        <svg viewBox="0 0 64 32" width={size} height={size / 2} aria-hidden="true">
          <path
            d="M4 16c10-10 30-12 42 0-12 12-32 10-42 0Z"
            fill="none"
            stroke="#e8d8b9"
            strokeWidth="1.6"
            opacity=".8"
          />
          <path d="M46 16l14-9v18Z" fill="none" stroke="#e8d8b9" strokeWidth="1.6" opacity=".8" />
          <path d="M14 16h30M20 10v12M26 8v16M32 8v16M38 10v12" stroke="#e8d8b9" strokeWidth="1.3" opacity=".75" />
          <circle cx="10" cy="14" r="1.6" fill="#e8d8b9" />
        </svg>
      );
    case 'helmet':
      return (
        <svg viewBox="0 0 48 36" width={size} height={(size * 36) / 48} aria-hidden="true">
          <path d="M6 28c0-12 8-22 18-22s18 10 18 22Z" fill="#e0a92a" stroke="#5a3d07" strokeWidth="1.6" />
          <path d="M2 28h44v4H2Z" fill="#b98318" stroke="#5a3d07" strokeWidth="1.4" />
          <rect x="19" y="12" width="10" height="8" rx="2" fill="#fff5c8" stroke="#5a3d07" strokeWidth="1.4" />
        </svg>
      );
    case 'bubble':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
          <circle cx="24" cy="24" r="18" fill="rgb(255 120 40 / .35)" stroke="rgb(255 190 90 / .8)" strokeWidth="2" />
          <circle cx="17" cy="17" r="4" fill="rgb(255 230 160 / .6)" />
        </svg>
      );
    case 'geode':
      return (
        <svg viewBox="0 0 160 100" width={size} height={(size * 100) / 160} aria-hidden="true">
          <ellipse cx="80" cy="54" rx="76" ry="44" fill="#120620" stroke="#4b2a6e" strokeWidth="4" />
          {[18, 36, 54, 72, 90, 108, 126, 142].map((x, i) => (
            <path
              key={x}
              d={`M${x} ${88 - (i % 3) * 4}l9-${34 + (i % 4) * 8}l9 ${34 + (i % 4) * 8}Z`}
              fill={i % 2 ? '#b981ff' : '#9a5cf0'}
              stroke="#e4d0ff"
              strokeWidth="1"
              opacity=".95"
            />
          ))}
          {[30, 60, 100, 130].map((x, i) => (
            <path
              key={x}
              d={`M${x} ${18 + (i % 2) * 4}l8 ${26 - (i % 2) * 6}l8-${26 - (i % 2) * 6}Z`}
              fill="#8b4fe0"
              stroke="#e4d0ff"
              strokeWidth="1"
            />
          ))}
        </svg>
      );
    default:
      return null;
  }
}

/* ───────────── superficie ───────────── */

const STARS = [
  [6, 12],
  [14, 34],
  [22, 8],
  [31, 52],
  [38, 22],
  [47, 64],
  [55, 15],
  [63, 40],
  [70, 6],
  [77, 58],
  [85, 26],
  [92, 44],
  [10, 70],
  [27, 80],
  [44, 38],
  [59, 78],
  [88, 74],
  [96, 12],
] as const;

function Headframe() {
  return (
    <svg
      viewBox="0 0 120 120"
      className="absolute left-1/2 -translate-x-1/2"
      style={{ bottom: `${100 - SKY}vh`, height: '15vh' }}
      aria-hidden="true"
    >
      {/* casilla */}
      <path d="M2 120V92l16-10 16 10v28Z" fill="#1a120d" stroke="#3d2e24" strokeWidth="1.5" />
      <rect x="11" y="98" width="9" height="8" fill="#ffc93d" className="animate-flicker" />
      {/* castillete */}
      <path d="M44 120 58 22h4l14 98" fill="none" stroke="#2a1d15" strokeWidth="5" />
      <path d="M44 120 58 22h4l14 98" fill="none" stroke="#5b3a22" strokeWidth="2" />
      <path
        d="M49 86h22M52 62h16M55 42h10M47 102l24-16M49 86l19-24M71 102 49 86M68 62 52 62"
        stroke="#5b3a22"
        strokeWidth="1.6"
      />
      <circle cx="60" cy="18" r="11" fill="none" stroke="#7a6a5c" strokeWidth="2.4" />
      <path d="M60 7v22M49 18h22M52 10l16 16M68 10 52 26" stroke="#7a6a5c" strokeWidth="1.2" />
      <circle cx="60" cy="18" r="2.4" fill="#7a6a5c" />
    </svg>
  );
}

/* ───────────── taladro ───────────── */

function Drill({ digging }: { digging: boolean }) {
  return (
    <svg
      viewBox="0 0 52 78"
      width={52}
      height={DRILL_H}
      aria-hidden="true"
      className={digging ? 'animate-drill' : undefined}
    >
      <defs>
        <linearGradient id="bit" x1="0" x2="1">
          <stop offset="0" stopColor="#6d6a67" />
          <stop offset=".45" stopColor="#e6e1da" />
          <stop offset="1" stopColor="#5a5754" />
        </linearGradient>
        <pattern id="hazard" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="#f2b22e" />
          <rect width="4" height="8" fill="#1d1511" />
        </pattern>
      </defs>
      <rect x="22" y="0" width="8" height="8" fill="#3d2e24" />
      <rect x="8" y="6" width="36" height="22" rx="5" fill="#e09a26" stroke="#2b1a07" strokeWidth="2" />
      <rect x="8" y="22" width="36" height="7" fill="url(#hazard)" stroke="#2b1a07" strokeWidth="2" />
      <circle cx="26" cy="15" r="5" fill="#fff6cf" stroke="#2b1a07" strokeWidth="2" />
      <circle cx="26" cy="15" r="9" fill="rgb(255 220 120 / .25)" className="animate-flicker" />
      <rect x="17" y="29" width="18" height="7" fill="#4a4542" stroke="#1d1511" strokeWidth="1.6" />
      <path d="M14 36h24L26 77Z" fill="url(#bit)" stroke="#2a2826" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M16 42l20 4M18 50l15 4M20 58l11 3M22 66l6 2" stroke="#3a3735" strokeWidth="1.6" />
    </svg>
  );
}

const DUST = [
  [-46, -18],
  [-34, -38],
  [-22, -8],
  [-12, -44],
  [8, -40],
  [20, -12],
  [32, -34],
  [44, -16],
  [-40, 6],
  [38, 4],
  [-6, -26],
  [14, -28],
] as const;

/* ───────────── efectos de caída ───────────── */

/**
 * Baldosa de líneas de velocidad (con semilla). Va en una capa alta que sube
 * muy rápido mientras la escena baja: así parece que el taladro cae en picada.
 */
function streakTile(seed: number, w: number, h: number, count: number): string {
  const rand = seeded(seed);
  let body = '';
  for (let i = 0; i < count; i++) {
    const x = Math.round(rand() * w * 10) / 10;
    const y = Math.round(rand() * h);
    const len = Math.round(50 + rand() * 170);
    const width = rand() < 0.25 ? 2 : 1;
    const op = Math.round((0.18 + rand() * 0.45) * 100) / 100;
    for (const dy of [0, -h]) {
      if (y + dy + len < 0) continue;
      body += `<rect x='${x}' y='${y + dy}' width='${width}' height='${len}' rx='1' fill='%23fff6dc' fill-opacity='${op}'/>`;
    }
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>${body}</svg>`;
  return `url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E')}")`;
}

const STREAKS = streakTile(97, 260, 640, 22);
const STREAKS_FRONT = streakTile(131, 180, 560, 16);

/** Qué tan fuerte es cada efecto según el nivel de la caída (índice = nivel). */
const FX = [
  { streaks: 0, debris: 0, quake: 0, flash: 0, tunnel: 0, front: 0 },
  { streaks: 0, debris: 0, quake: 0, flash: 0, tunnel: 0, front: 0 },
  { streaks: 0, debris: 0, quake: 0, flash: 0, tunnel: 0, front: 0 },
  { streaks: 0.3, debris: 4, quake: 0, flash: 0.35, tunnel: 0, front: 0 },
  { streaks: 0.55, debris: 8, quake: 5, flash: 0.6, tunnel: 0.25, front: 0.35 },
  { streaks: 0.8, debris: 12, quake: 9, flash: 0.8, tunnel: 0.45, front: 0.6 },
  { streaks: 1, debris: 18, quake: 14, flash: 1, tunnel: 0.65, front: 0.9 },
] as const;

/** Bordes de la pantalla: por ahí pasan las líneas de velocidad de adelante (el centro queda limpio para leer). */
const EDGES = 'linear-gradient(90deg, #000 0, #000 5%, transparent 17%, transparent 83%, #000 95%, #000 100%)';

/** Al llegar, el panel del juego también se sacude un poco (lo de adelante no está dentro de la escena). */
function joltContent(px: number, delay: number): Animation | undefined {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const main = document.querySelector('main');
  if (!main?.animate) return;
  const k = (x: number, y: number) => ({
    transform: `translate3d(${x * px}px, ${y * px}px, 0)`,
  });
  return main.animate([k(0, 0), k(-0.6, 0.9), k(0.5, -0.5), k(-0.3, 0.3), k(0.15, -0.1), k(0, 0)], {
    duration: 520,
    delay,
    easing: 'cubic-bezier(.36,.07,.19,.97)',
  });
}

/** Piedritas que pasan para arriba durante la caída: [x (px desde el centro), deriva, tamaño, demora 0–1]. */
const DEBRIS = [
  [-120, -30, 7, 0.05],
  [96, 24, 5, 0.12],
  [-60, 18, 9, 0.2],
  [140, -20, 6, 0.26],
  [-150, 12, 5, 0.31],
  [40, -36, 8, 0.36],
  [-30, 28, 6, 0.42],
  [118, 10, 10, 0.47],
  [-96, -14, 6, 0.52],
  [70, 34, 5, 0.57],
  [-136, 22, 8, 0.6],
  [16, -18, 7, 0.64],
  [160, -8, 5, 0.67],
  [-70, -26, 9, 0.7],
  [104, 30, 6, 0.08],
  [-10, 14, 5, 0.16],
  [-170, -6, 7, 0.24],
  [56, 8, 6, 0.33],
] as const;

/* ───────────── escena ───────────── */

/**
 * `levels`: niveles de las respuestas dadas (la escena baja según DIVE_VH).
 * `at`: profundidad fija en vh, para las páginas de texto.
 */
export function MineScene({
  levels,
  at,
  digging = false,
}: {
  levels?: readonly (number | null)[];
  at?: number;
  digging?: boolean;
}) {
  const shift = Math.max(0, Math.min(GROUND, at ?? diveDepth(levels ?? [])));
  const here = stratumAt(shift);
  // Cada cambio de profundidad es una caída (o la vuelta a la superficie).
  const [dive, setDive] = useState({ shift, ms: 1000, level: 0, n: 0 });
  if (dive.shift !== shift) {
    const delta = shift - dive.shift;
    setDive({
      shift,
      ms: delta > 0 ? diveMs(delta) : RISE_MS,
      level: delta > 0 ? levelForDive(delta) : 0,
      n: dive.n + 1,
    });
  }
  const MOTION = `${dive.ms}ms ${EASE}`;
  const fx = FX[dive.n > 0 ? dive.level : 0];
  const color = levelById(dive.level).color;
  const landAt = Math.max(0, dive.ms - 160);

  // El golpe de la llegada sacude también el panel de adelante.
  const jolt = dive.n > 0 ? Math.round(fx.quake * 0.45) : 0;
  useEffect(() => {
    if (jolt <= 0) return;
    const anim = joltContent(jolt, landAt);
    return () => anim?.cancel();
  }, [dive.n, jolt, landAt]);

  return (
    <>
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-night" aria-hidden="true">
        {/* Todo lo que tiembla al llegar */}
        <div
          className="absolute inset-0"
          style={
            fx.quake > 0
              ? ({
                  '--q': `${fx.quake}px`,
                  // Se alterna el nombre para que la animación arranque de nuevo en cada caída.
                  animation: `${dive.n % 2 ? 'quake-a' : 'quake-b'} 620ms cubic-bezier(.36,.07,.19,.97) ${landAt}ms both`,
                } as CSSProperties)
              : undefined
          }
        >
          {/* Columna que se mueve */}
          <div
            className="absolute inset-x-0 top-0 will-change-transform"
            style={{
              height: `${TOTAL}vh`,
              transform: `translate3d(0, -${shift}vh, 0)`,
              transition: `transform ${MOTION}`,
            }}
          >
            {/* Cielo */}
            <div
              className="absolute inset-x-0 top-0"
              style={{
                height: `${SKY}vh`,
                background: 'linear-gradient(180deg, #08081a 0%, #17122c 55%, #3b2335 100%)',
              }}
            >
              {STARS.map(([x, y], i) => (
                <span
                  key={i}
                  className="absolute block rounded-full bg-[#fff6dc]"
                  style={{
                    left: `${x}%`,
                    top: `${y}%`,
                    width: i % 3 ? 2 : 3,
                    height: i % 3 ? 2 : 3,
                    animation: `twinkle ${2 + (i % 4)}s ease-in-out ${i * 0.37}s infinite`,
                  }}
                />
              ))}
              <span
                className="absolute block rounded-full"
                style={{
                  right: '9%',
                  top: '52%',
                  width: 24,
                  height: 24,
                  boxShadow: '7px -4px 0 0 #f6e7c1',
                  transform: 'rotate(-20deg)',
                }}
              />
            </div>

            {/* Estratos */}
            {STRATA.map((s, i) => {
              const top = topVh(s.from);
              const next = STRATA[i + 1];
              const bottom = next ? topVh(next.from) : TOTAL;
              return (
                <div
                  key={s.name}
                  className="absolute inset-x-0"
                  style={{
                    top: `${top}vh`,
                    height: `${bottom - top + 0.5}vh`,
                    backgroundColor: s.color,
                    backgroundImage: s.image,
                    backgroundSize: s.size,
                  }}
                >
                  {i > 0 && (
                    <svg
                      viewBox="0 0 100 10"
                      preserveAspectRatio="none"
                      className="absolute inset-x-0 w-full"
                      style={{ top: '-1.6vh', height: '1.7vh' }}
                    >
                      <path
                        d={`M0 10V${5 + (i % 3)}Q12 ${1 + (i % 2) * 2} 25 5T50 ${4 + (i % 3)}T75 5T100 ${3 + (i % 2) * 3}V10Z`}
                        fill={s.color}
                      />
                    </svg>
                  )}
                  {i > 0 && (
                    <span
                      className="chalk absolute right-[4%] top-[2.2vh] rounded-md border border-[#6b4428] bg-[#3b2616] px-2 py-1 text-[10px] text-[#f3e1c4] shadow-[0_3px_0_rgb(0_0_0/0.5)]"
                      style={{ transform: `rotate(${i % 2 ? -3 : 2.5}deg)` }}
                    >
                      {s.name}
                    </span>
                  )}
                </div>
              );
            })}

            {/* Pasto */}
            <svg
              viewBox="0 0 200 10"
              preserveAspectRatio="none"
              className="absolute inset-x-0 w-full"
              style={{ top: `${SKY - 1.4}vh`, height: '2vh' }}
            >
              <path
                d="M0 10V6l3-4 2 4 3-5 2 5 4-3 2 3 3-4 2 4 4-5 2 5 3-3 3 3 2-4 3 4 4-5 2 5 3-4 3 4 2-3 4 3 3-5 2 5 3-4 2 4 4-3 2 3 3-5 3 5 2-4 4 4 2-3 3 3 3-5 2 5 4-4 2 4 3-3 3 3 2-5 4 5 3-4 2 4 3-3 2 3 4-5 2 5 3-4 3 4 2-3 4 3 3-5 2 5 3-4 2 4 4-3 2 3 3-5 2 5 3-4 3 4 2-3 4 3 3-5 2 5 4-4 2 4 3-3 3 3V10Z"
                fill="#4a6b2a"
              />
            </svg>

            <Headframe />

            {/* Decoraciones */}
            {DECOS.map((deco, i) => (
              <div
                key={i}
                className="absolute opacity-90 drop-shadow-[0_2px_0_rgb(0_0_0/0.45)]"
                style={{
                  left: deco.x,
                  top: `${topVh(deco.vh)}vh`,
                  transform: `translate(-50%, -50%) rotate(${deco.rot ?? 0}deg)`,
                }}
              >
                <DecoSvg kind={deco.kind} size={deco.size} />
              </div>
            ))}

            {/* Regla: marcas cada 10vh (al caer pasan volando) */}
            <div className="absolute left-0 w-12" style={{ top: `${SKY}vh`, height: `${GROUND + 2}vh` }}>
              {Array.from({ length: GROUND / 10 + 1 }, (_, i) => (
                <span
                  key={i}
                  className={`absolute left-0 block h-[2px] ${i % 5 === 0 ? 'w-4 bg-[#f3e9dc]/75' : 'w-2 bg-[#f3e9dc]/35'}`}
                  style={{ top: `${i * 10}vh` }}
                />
              ))}
            </div>

            {/* Túnel */}
            <div
              className="absolute left-1/2 w-[58px] -translate-x-1/2"
              style={{
                top: `${SKY}vh`,
                height: `${shift + START_HOLE}vh`,
                transition: `height ${MOTION}`,
                background:
                  'repeating-linear-gradient(180deg, transparent 0 8.6vh, #3b2414 8.6vh 9.3vh, #6b4428 9.3vh 9.7vh, transparent 9.7vh 10vh), linear-gradient(90deg, #060403 0, #120c09 20%, #1b130e 50%, #120c09 80%, #060403 100%)',
                borderLeft: '4px solid #4a2f1c',
                borderRight: '4px solid #4a2f1c',
                boxShadow: 'inset 0 0 22px #000, 0 0 0 2px rgb(0 0 0 / .35)',
              }}
            />
          </div>

          {/* Cable del castillete al taladro */}
          <div
            className="absolute left-1/2 w-[2px] -translate-x-1/2 bg-[#8d8277]"
            style={{
              top: `max(0vh, ${WHEEL_Y - shift}vh)`,
              bottom: `calc(${100 - DRILL_TIP}vh + ${DRILL_H - 2}px)`,
              transition: `top ${MOTION}`,
            }}
          />

          {/* Caída libre: líneas de velocidad y piedras que pasan para arriba */}
          {fx.streaks > 0 && (
            <div
              key={`streaks-${dive.n}`}
              className="absolute inset-x-0 top-0 will-change-transform"
              style={
                {
                  height: '320vh',
                  backgroundImage: STREAKS,
                  backgroundSize: '260px 640px',
                  mixBlendMode: 'screen',
                  '--streak': fx.streaks,
                  animation: `streaks ${dive.ms}ms ${EASE} both`,
                } as CSSProperties
              }
            />
          )}
          {fx.debris > 0 &&
            DEBRIS.slice(0, fx.debris).map(([dx, drift, size, delay], i) => (
              <span
                key={`debris-${dive.n}-${i}`}
                className="absolute block rounded-[35%]"
                style={
                  {
                    left: `calc(50% + ${dx}px)`,
                    top: '100vh',
                    width: size,
                    height: size * 0.8,
                    background: i % 5 === 0 ? color : here.dust,
                    boxShadow: '0 0 0 1px rgb(0 0 0 / .35)',
                    '--drift': `${drift}px`,
                    animation: `debris ${Math.round(420 + (i % 4) * 90)}ms linear ${Math.round(delay * Math.max(0, dive.ms - 700))}ms both`,
                  } as CSSProperties
                }
              />
            ))}
        </div>

        {/* Luz del casco */}
        <div
          className="absolute left-1/2 -translate-x-1/2 animate-flicker"
          style={{
            top: `calc(${DRILL_TIP}vh - 30px)`,
            width: 220,
            height: '24vh',
            background: 'radial-gradient(ellipse 50% 60% at 50% 0%, rgb(255 205 90 / .32), transparent 70%)',
            mixBlendMode: 'screen',
          }}
        />

        {/* Taladro */}
        <div className="absolute left-1/2 -translate-x-1/2" style={{ top: `calc(${DRILL_TIP}vh - ${DRILL_H}px)` }}>
          <Drill digging={digging} />
          {digging &&
            DUST.map(([dx, dy], i) => (
              <span
                key={i}
                className="absolute block rounded-full"
                style={
                  {
                    left: 24,
                    top: DRILL_H - 6,
                    width: 4 + (i % 3) * 2,
                    height: 4 + (i % 3) * 2,
                    background: i % 4 === 0 ? '#ffd27a' : here.dust,
                    '--dx': `${dx}px`,
                    '--dy': `${dy}px`,
                    animation: `dust ${0.55 + (i % 4) * 0.12}s ease-out ${(i % 5) * 0.07}s infinite`,
                  } as CSSProperties
                }
              />
            ))}
        </div>

        {/* Al llegar: fogonazo del color del nivel y onda expansiva */}
        {fx.flash > 0 && (
          <>
            <div
              key={`flash-${dive.n}`}
              className="absolute inset-0"
              style={
                {
                  background: `radial-gradient(ellipse 70% 45% at 50% ${DRILL_TIP}%, color-mix(in oklab, ${color} 85%, transparent), transparent 70%)`,
                  mixBlendMode: 'screen',
                  '--flash': fx.flash,
                  animation: `land-flash 900ms ease-out ${landAt}ms both`,
                } as CSSProperties
              }
            />
            <div
              key={`ring-${dive.n}`}
              className="absolute left-1/2 rounded-full"
              style={{
                top: `${DRILL_TIP}vh`,
                width: 120,
                height: 120,
                marginLeft: -60,
                marginTop: -60,
                border: `3px solid ${color}`,
                boxShadow: `0 0 24px ${color}`,
                animation: `land-ring 800ms ease-out ${landAt}ms both`,
              }}
            />
          </>
        )}

        {/* Visión de túnel mientras se cae */}
        {fx.tunnel > 0 && (
          <div
            key={`tunnel-${dive.n}`}
            className="absolute inset-0"
            style={
              {
                background: 'radial-gradient(ellipse 55% 50% at 50% 30%, transparent 35%, rgb(0 0 0 / .92) 100%)',
                '--tunnel': fx.tunnel,
                animation: `tunnel-vision ${dive.ms}ms ease-in-out both`,
              } as CSSProperties
            }
          />
        )}

        {/* Viñeta para que se lea el texto */}
        <div
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse 120% 70% at 50% 18%, transparent 45%, rgb(0 0 0 / .55) 100%)',
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-[60vh] bg-gradient-to-b from-transparent to-[#0d0907]/80" />
      </div>

      {/* Adelante de todo, solo en los bordes: líneas de velocidad y el resplandor al llegar */}
      {fx.front > 0 && (
        <div
          key={`front-${dive.n}`}
          className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute inset-0" style={{ maskImage: EDGES, WebkitMaskImage: EDGES }}>
            <div
              className="absolute inset-x-0 top-0 will-change-transform"
              style={
                {
                  height: '320vh',
                  backgroundImage: STREAKS_FRONT,
                  backgroundSize: '180px 560px',
                  '--streak': fx.front,
                  animation: `streaks ${dive.ms}ms ${EASE} both`,
                } as CSSProperties
              }
            />
          </div>
          <div
            className="absolute inset-0"
            style={
              {
                boxShadow: `inset 0 0 90px 10px color-mix(in oklab, ${color} 70%, transparent)`,
                '--flash': fx.front,
                animation: `land-flash 1000ms ease-out ${landAt}ms both`,
              } as CSSProperties
            }
          />
        </div>
      )}
    </>
  );
}
