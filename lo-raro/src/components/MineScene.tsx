'use client';

import { useState, type CSSProperties } from 'react';
import { MAX_DEPTH } from '@/config';
import { formatInt } from '@/lib/format';
import { LevelIcon } from './LevelIcon';

/**
 * Escena de fondo: un corte de la tierra con sus estratos. A medida que sumás
 * metros, toda la columna sube y el taladro (que queda fijo en pantalla) parece
 * bajar por el túnel.
 *
 * Unidades: 1.000 m de profundidad = 10vh de pantalla. Los 70.000 m entran en 700vh.
 * Una respuesta común apenas mueve el taladro; un «¡Lo Raro!» (10.000 m) es
 * una pantalla entera de bajada.
 */
const SKY = 18; // vh de cielo sobre la superficie
const VH_PER_M = 0.01;
const START_HOLE = 6; // el pozo arranca con 6vh cavados
const GROUND = MAX_DEPTH * VH_PER_M;
const BOTTOM_EXTRA = 80;
const TOTAL = SKY + GROUND + BOTTOM_EXTRA;
const DRILL_TIP = SKY + START_HOLE; // vh desde arriba de la pantalla
const DRILL_H = 78; // px
const WHEEL_Y = SKY - 12.5; // vh, rueda del castillete
const EASE = 'cubic-bezier(.5,.05,.25,1)';

/** Cuánto dura la bajada: más larga cuanto más hondo es el salto (de 1,2 s a 3 s). */
export function digMs(meters: number): number {
  return Math.round(1200 + 1800 * Math.min(1, Math.max(0, meters) / 10_000));
}

interface Stratum {
  name: string;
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
    image: grains(11, 170, 150, [['#000', 0.35, 34, 0.8, 2], ['#ffe6c8', 0.09, 18, 0.7, 1.5], ['#000', 0.2, 6, 2.5, 4]]),
    size: '170px 150px',
    dust: '#6b5140',
  },
  {
    name: 'Tierra',
    from: 1_500,
    color: '#654530',
    image: grains(23, 190, 160, [['#8b6a50', 1, 6, 3, 6], ['#4b3222', 1, 7, 2, 4], ['#000', 0.3, 34, 0.8, 1.8], ['#ffe6c8', 0.09, 16, 0.7, 1.4]]),
    size: '190px 160px',
    dust: '#8a6a52',
  },
  {
    name: 'Arcilla',
    from: 9_000,
    color: '#8a5236',
    image: `repeating-linear-gradient(0deg, rgb(0 0 0 / .09) 0 2px, transparent 2px 23px), ${grains(37, 180, 150, [['#3c1405', 0.35, 30, 0.8, 1.8], ['#ffc8a0', 0.12, 16, 0.7, 1.4]])}`,
    size: 'auto, 180px 150px',
    dust: '#b47a58',
  },
  {
    name: 'Arenisca',
    from: 18_000,
    color: '#ad7c50',
    image: `repeating-linear-gradient(177deg, rgb(255 240 210 / .07) 0 11px, transparent 11px 26px, rgb(60 30 10 / .09) 26px 30px, transparent 30px 46px), ${grains(41, 160, 140, [['#5a3214', 0.3, 36, 0.6, 1.5], ['#fff5dc', 0.18, 26, 0.6, 1.3]])}`,
    size: 'auto, 160px 140px',
    dust: '#d6aa7c',
  },
  {
    name: 'Granito',
    from: 29_000,
    color: '#69625d',
    image: `radial-gradient(ellipse 140px 90px at 30% 40%, rgb(255 255 255 / .05), transparent 70%), ${grains(53, 200, 170, [['#cd8c7d', 0.4, 22, 1.4, 3.4], ['#141212', 0.55, 34, 0.8, 2.6], ['#f5f0eb', 0.3, 22, 0.7, 1.8]])}`,
    size: '310px 230px, 200px 170px',
    dust: '#a39a93',
  },
  {
    name: 'Basalto',
    from: 40_000,
    color: '#2c282a',
    image: `repeating-linear-gradient(90deg, rgb(0 0 0 / .4) 0 2px, transparent 2px 39px), repeating-linear-gradient(0deg, rgb(255 255 255 / .045) 0 1px, transparent 1px 64px), ${grains(67, 170, 150, [['#000', 0.4, 28, 0.8, 1.8], ['#fff', 0.06, 16, 0.7, 1.4]])}`,
    size: 'auto, auto, 170px 150px',
    dust: '#5c5658',
  },
  {
    name: 'Roca fundida',
    from: 50_000,
    color: '#3d150c',
    image: `radial-gradient(ellipse 70px 7px at 30% 50%, rgb(255 110 40 / .55), transparent 70%), radial-gradient(ellipse 40px 5px at 75% 20%, rgb(255 160 60 / .45), transparent 70%), radial-gradient(circle at 70% 30%, rgb(255 170 60 / .4) 0 2px, transparent 3px)`,
    size: '230px 170px, 160px 120px, 41px 43px',
    dust: '#ff8a4a',
  },
  {
    name: 'Geoda',
    from: 60_000,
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

const mToVh = (m: number) => SKY + m * VH_PER_M;

/* ───────────── decoraciones enterradas ───────────── */

type Deco = { m: number; x: string; kind: string; size: number; rot?: number };

const DECOS: Deco[] = [
  { m: 600, x: '78%', kind: 'root', size: 46 },
  { m: 3_800, x: '14%', kind: 'bone', size: 44, rot: -18 },
  { m: 6_400, x: '80%', kind: 'worm', size: 40 },
  { m: 12_500, x: '16%', kind: 'ammonite', size: 52, rot: 12 },
  { m: 15_500, x: '84%', kind: 'lvl-2', size: 34 },
  { m: 21_500, x: '78%', kind: 'fish', size: 64, rot: -6 },
  { m: 26_000, x: '14%', kind: 'helmet', size: 44, rot: 14 },
  { m: 32_500, x: '82%', kind: 'lvl-4', size: 46 },
  { m: 36_500, x: '15%', kind: 'lvl-3', size: 38, rot: 20 },
  { m: 44_500, x: '80%', kind: 'lvl-5', size: 42 },
  { m: 48_000, x: '18%', kind: 'lvl-5', size: 28 },
  { m: 54_000, x: '16%', kind: 'bubble', size: 50 },
  { m: 57_500, x: '84%', kind: 'bubble', size: 34 },
  { m: 63_500, x: '82%', kind: 'lvl-6', size: 58 },
  { m: 67_000, x: '15%', kind: 'lvl-6', size: 46, rot: -12 },
  { m: 71_500, x: '50%', kind: 'geode', size: 150 },
];

function DecoSvg({ kind, size }: { kind: string; size: number }) {
  if (kind.startsWith('lvl-')) return <LevelIcon level={Number(kind.slice(4))} size={size} />;
  switch (kind) {
    case 'bone':
      return (
        <svg viewBox="0 0 48 24" width={size} height={size / 2} aria-hidden="true">
          <path d="M8 6a4 4 0 1 1 5 4h22a4 4 0 1 1 5 4 4 4 0 1 1-5 4H13a4 4 0 1 1-5-4 4 4 0 0 1 0-8Z" fill="#e9dcc3" stroke="#6b5a45" strokeWidth="1.2" />
        </svg>
      );
    case 'worm':
      return (
        <svg viewBox="0 0 48 24" width={size} height={size / 2} aria-hidden="true">
          <path d="M4 16c6-10 10 6 16-2s10 6 16-2 6-4 8-4" stroke="#d98a8a" strokeWidth="5" fill="none" strokeLinecap="round" />
          <circle cx="44" cy="8" r="1" fill="#2a1a1a" />
        </svg>
      );
    case 'root':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
          <path d="M24 0v14c0 6-8 8-10 16M24 12c2 6 10 6 12 16M14 30c-2 4-6 6-8 10M36 28c1 5 4 7 6 12" stroke="#2a1c12" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'ammonite':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
          <circle cx="24" cy="24" r="20" fill="#c49b72" stroke="#6b4a2c" strokeWidth="1.6" />
          <path d="M24 24m-3 0a3 3 0 1 1 6 0 7 7 0 1 1-14 0 11 11 0 1 1 22 0 15 15 0 1 1-30 0" stroke="#6b4a2c" strokeWidth="1.8" fill="none" />
        </svg>
      );
    case 'fish':
      return (
        <svg viewBox="0 0 64 32" width={size} height={size / 2} aria-hidden="true">
          <path d="M4 16c10-10 30-12 42 0-12 12-32 10-42 0Z" fill="none" stroke="#e8d8b9" strokeWidth="1.6" opacity=".8" />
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
            <path key={x} d={`M${x} ${18 + (i % 2) * 4}l8 ${26 - (i % 2) * 6}l8-${26 - (i % 2) * 6}Z`} fill="#8b4fe0" stroke="#e4d0ff" strokeWidth="1" />
          ))}
        </svg>
      );
    default:
      return null;
  }
}

/* ───────────── superficie ───────────── */

const STARS = [
  [6, 12], [14, 34], [22, 8], [31, 52], [38, 22], [47, 64], [55, 15], [63, 40], [70, 6], [77, 58], [85, 26], [92, 44],
  [10, 70], [27, 80], [44, 38], [59, 78], [88, 74], [96, 12],
] as const;

function Headframe() {
  return (
    <svg viewBox="0 0 120 120" className="absolute left-1/2 -translate-x-1/2" style={{ bottom: `${100 - SKY}vh`, height: '15vh' }} aria-hidden="true">
      {/* casilla */}
      <path d="M2 120V92l16-10 16 10v28Z" fill="#1a120d" stroke="#3d2e24" strokeWidth="1.5" />
      <rect x="11" y="98" width="9" height="8" fill="#ffc93d" className="animate-flicker" />
      {/* castillete */}
      <path d="M44 120 58 22h4l14 98" fill="none" stroke="#2a1d15" strokeWidth="5" />
      <path d="M44 120 58 22h4l14 98" fill="none" stroke="#5b3a22" strokeWidth="2" />
      <path d="M49 86h22M52 62h16M55 42h10M47 102l24-16M49 86l19-24M71 102 49 86M68 62 52 62" stroke="#5b3a22" strokeWidth="1.6" />
      <circle cx="60" cy="18" r="11" fill="none" stroke="#7a6a5c" strokeWidth="2.4" />
      <path d="M60 7v22M49 18h22M52 10l16 16M68 10 52 26" stroke="#7a6a5c" strokeWidth="1.2" />
      <circle cx="60" cy="18" r="2.4" fill="#7a6a5c" />
    </svg>
  );
}

/* ───────────── taladro ───────────── */

function Drill({ digging }: { digging: boolean }) {
  return (
    <svg viewBox="0 0 52 78" width={52} height={DRILL_H} aria-hidden="true" className={digging ? 'animate-drill' : undefined}>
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
  [-46, -18], [-34, -38], [-22, -8], [-12, -44], [8, -40], [20, -12], [32, -34], [44, -16], [-40, 6], [38, 4], [-6, -26], [14, -28],
] as const;

/* ───────────── escena ───────────── */

export function MineScene({ depth, digging = false }: { depth: number; digging?: boolean }) {
  const d = Math.max(0, Math.min(MAX_DEPTH, depth));
  const shift = d * VH_PER_M;
  const here = stratumAt(d);
  // La bajada dura según el salto desde la profundidad anterior.
  const [last, setLast] = useState({ d, ms: 1200 });
  if (last.d !== d) setLast({ d, ms: digMs(Math.abs(d - last.d)) });
  const MOTION = `${last.ms}ms ${EASE}`;

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-night" aria-hidden="true">
      {/* Columna que se mueve */}
      <div
        className="absolute inset-x-0 top-0 will-change-transform"
        style={{ height: `${TOTAL}vh`, transform: `translate3d(0, -${shift}vh, 0)`, transition: `transform ${MOTION}` }}
      >
        {/* Cielo */}
        <div
          className="absolute inset-x-0 top-0"
          style={{ height: `${SKY}vh`, background: 'linear-gradient(180deg, #08081a 0%, #17122c 55%, #3b2335 100%)' }}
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
            style={{ right: '9%', top: '52%', width: 24, height: 24, boxShadow: '7px -4px 0 0 #f6e7c1', transform: 'rotate(-20deg)' }}
          />
        </div>

        {/* Estratos */}
        {STRATA.map((s, i) => {
          const top = mToVh(s.from);
          const next = STRATA[i + 1];
          const bottom = next ? mToVh(next.from) : TOTAL;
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
                  <path d={`M0 10V${5 + (i % 3)}Q12 ${1 + (i % 2) * 2} 25 5T50 ${4 + (i % 3)}T75 5T100 ${3 + (i % 2) * 3}V10Z`} fill={s.color} />
                </svg>
              )}
              {i > 0 && (
                <span
                  className="chalk absolute right-[4%] top-[2.2vh] rounded-md border border-[#6b4428] bg-[#3b2616] px-2 py-1 text-[10px] text-[#f3e1c4] shadow-[0_3px_0_rgb(0_0_0/0.5)]"
                  style={{ transform: `rotate(${i % 2 ? -3 : 2.5}deg)` }}
                >
                  {s.name} · {formatInt(s.from)} m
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
            style={{ left: deco.x, top: `${mToVh(deco.m)}vh`, transform: `translate(-50%, -50%) rotate(${deco.rot ?? 0}deg)` }}
          >
            <DecoSvg kind={deco.kind} size={deco.size} />
          </div>
        ))}

        {/* Regla de profundidad */}
        <div className="absolute left-0 w-12" style={{ top: `${SKY}vh`, height: `${GROUND + 2}vh` }}>
          {Array.from({ length: MAX_DEPTH / 1000 + 1 }, (_, i) => {
            const m = i * 1000;
            const major = m % 5000 === 0;
            return (
              <div key={m} className="absolute left-0 flex items-center" style={{ top: `${m * VH_PER_M}vh` }}>
                <span className={`block h-[2px] ${major ? 'w-4 bg-[#f3e9dc]/80' : 'w-2 bg-[#f3e9dc]/40'}`} />
                {major && (
                  <span className="ml-1 -translate-y-px font-display text-[9px] leading-none text-[#f3e9dc]/75 [text-shadow:0_1px_0_rgb(0_0_0/0.8)]">
                    {formatInt(m)}
                  </span>
                )}
              </div>
            );
          })}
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

      {/* Viñeta para que se lea el texto */}
      <div
        className="absolute inset-0"
        style={{ background: 'radial-gradient(ellipse 120% 70% at 50% 18%, transparent 45%, rgb(0 0 0 / .55) 100%)' }}
      />
      <div className="absolute inset-x-0 bottom-0 h-[60vh] bg-gradient-to-b from-transparent to-[#0d0907]/80" />
    </div>
  );
}
