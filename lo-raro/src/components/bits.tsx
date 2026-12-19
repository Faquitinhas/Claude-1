'use client';

import { useEffect, useRef, useState } from 'react';
import { RULES } from '@/config';
import { formatCountdown, formatInt } from '@/lib/format';
import { levelById } from '@/lib/levels';
import { LevelIcon } from './LevelIcon';

/** Número que sube de a poco (los metros del contador). */
export function CountUp({
  value,
  duration = 1500,
  className,
}: {
  value: number;
  /** Milisegundos, o según el salto (así los saltos grandes cuentan más tiempo). */
  duration?: number | ((delta: number) => number);
  className?: string;
}) {
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    const from = fromRef.current;
    if (from === value) return;
    const ms = typeof duration === 'function' ? duration(Math.abs(value - from)) : duration;
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = Math.round(from + (value - from) * eased);
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(step);
      else fromRef.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      fromRef.current = value;
    };
  }, [value, duration]);

  return <span className={className}>{formatInt(shown)}</span>;
}

/**
 * Testigo de perforación: una fila con los 7 tramos de la excavación,
 * pintados según el nivel que sacaste en cada pregunta.
 */
export function CoreStrip({
  levels,
  current,
  total = RULES.questionsPerDay,
  size = 'sm',
}: {
  levels: (number | null)[];
  current?: number;
  total?: number;
  size?: 'sm' | 'lg';
}) {
  return (
    <ol className={`flex ${size === 'lg' ? 'gap-1.5' : 'gap-1'}`} aria-label="Progreso de la excavación">
      {Array.from({ length: total }, (_, i) => {
        const lvl = levels[i];
        const done = lvl !== null && lvl !== undefined;
        const info = done ? levelById(lvl) : null;
        const isCurrent = i === current && !done;
        return (
          <li
            key={i}
            className={`relative flex items-center justify-center rounded-md border ${
              size === 'lg' ? 'h-14 flex-1' : 'h-2.5 w-6'
            } ${isCurrent ? 'border-lamp' : 'border-black/40'}`}
            style={{
              background: info
                ? `linear-gradient(180deg, color-mix(in oklab, ${info.color} 75%, white) 0%, ${info.color} 40%, color-mix(in oklab, ${info.color} 70%, black) 100%)`
                : '#2a1f18',
              ['--glow' as string]: '#ffc93d',
              animation: isCurrent ? 'glow-pulse 1.6s ease-in-out infinite' : undefined,
            }}
            title={info ? `${i + 1}: ${info.name} (+${info.points})` : `${i + 1}`}
          >
            {size === 'lg' && info && <LevelIcon level={info.id} size={30} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Cuenta regresiva hasta la próxima excavación (00:00 de Montevideo). */
export function Countdown({ target }: { target: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  if (now === null) return <span className="tabular">--:--:--</span>;
  const left = target - now;
  if (left <= 0) {
    return (
      <button type="button" className="font-semibold text-lamp underline underline-offset-4" onClick={() => window.location.reload()}>
        ¡Ya hay excavación nueva! Tocá acá
      </button>
    );
  }
  return <span className="tabular">{formatCountdown(left)}</span>;
}

/** Pastilla con el nivel. */
export function LevelChip({ level, points }: { level: number; points?: number }) {
  const info = levelById(level);
  return (
    <span
      className="chip border"
      style={{
        background: `color-mix(in oklab, ${info.color} 22%, #140e0b)`,
        borderColor: `color-mix(in oklab, ${info.color} 60%, transparent)`,
        color: level === 0 ? '#c9bfb4' : `color-mix(in oklab, ${info.color} 70%, white)`,
      }}
    >
      <LevelIcon level={level} size={16} />
      {info.name}
      {points !== undefined && <span className="tabular opacity-90">+{points}</span>}
    </span>
  );
}
