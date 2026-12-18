'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { sfx } from '@/lib/client/sound';

/**
 * Reloj de la pregunta: una mecha de dinamita que se va consumiendo y los
 * segundos bien grandes. Con 5 segundos o menos se pone roja, tiembla y hace tic.
 *
 * `deadline` está en la escala de performance.now() (no depende del reloj del
 * teléfono). El servidor igual controla el tiempo de verdad.
 */
export function FuseTimer({
  deadline,
  limitMs,
  onExpire,
  stopped = false,
}: {
  deadline: number;
  limitMs: number;
  onExpire: () => void;
  stopped?: boolean;
}) {
  const fuseRef = useRef<HTMLDivElement>(null);
  const sparkRef = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(() => Math.ceil(limitMs / 1000));
  const expire = useEffectEvent(onExpire);

  useEffect(() => {
    if (stopped) return;
    let raf = 0;
    let fired = false;
    let lastShown = -1;
    const tick = () => {
      const remaining = Math.max(0, deadline - performance.now());
      const frac = Math.min(1, remaining / limitMs);
      if (fuseRef.current) fuseRef.current.style.width = `${frac * 100}%`;
      if (sparkRef.current) sparkRef.current.style.left = `${frac * 100}%`;
      const s = Math.ceil(remaining / 1000);
      if (s !== lastShown) {
        // Tic en cada segundo del último tramo (no al montar, que ya arranca en 25).
        if (lastShown !== -1 && s <= 5 && s > 0) sfx.tick(s);
        lastShown = s;
        setSeconds(s);
      }
      if (remaining <= 0) {
        if (!fired) {
          fired = true;
          expire();
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [deadline, limitMs, stopped]);

  const danger = seconds <= 5;

  return (
    <div className="flex items-center gap-3" role="timer" aria-live="off">
      <svg viewBox="0 0 40 28" width={40} height={28} aria-hidden="true" className="shrink-0">
        <rect x="2" y="6" width="9" height="20" rx="2" fill="#c8321f" stroke="#3a0a04" strokeWidth="1.5" />
        <rect x="11" y="6" width="9" height="20" rx="2" fill="#d63a25" stroke="#3a0a04" strokeWidth="1.5" />
        <rect x="20" y="6" width="9" height="20" rx="2" fill="#c8321f" stroke="#3a0a04" strokeWidth="1.5" />
        <rect x="1" y="12" width="29" height="5" fill="#2a1d15" opacity=".8" />
        <path d="M29 12c5 0 7-3 11-3" stroke="#d9c39a" strokeWidth="2" fill="none" />
      </svg>

      <div className="relative h-3 flex-1">
        {/* mecha quemada */}
        <div className="absolute inset-y-[5px] left-0 right-0 rounded-full bg-[#2a1f18]" />
        {/* mecha viva */}
        <div
          ref={fuseRef}
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: '100%',
            background:
              'repeating-linear-gradient(115deg, #e8d2a6 0 6px, #b8925d 6px 9px), linear-gradient(#e8d2a6, #b8925d)',
            boxShadow: '0 1px 0 rgb(0 0 0 / .5)',
          }}
        />
        {/* chispa */}
        <div ref={sparkRef} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: '100%' }}>
          <span
            className={`block rounded-full animate-spark ${danger ? 'h-6 w-6' : 'h-4 w-4'}`}
            style={{
              background: 'radial-gradient(circle, #fff7d1 0 20%, #ffc93d 35%, #ff6a2a 60%, transparent 72%)',
              boxShadow: danger ? '0 0 18px 6px rgb(255 90 40 / .55)' : '0 0 12px 3px rgb(255 170 60 / .45)',
            }}
          />
        </div>
      </div>

      <div
        className={`w-[3.2ch] text-right font-display text-5xl leading-none tabular ${
          danger ? 'animate-shake text-fuse [text-shadow:0_0_18px_rgb(255_79_46/0.6)]' : 'text-bone'
        }`}
        aria-label={`${seconds} segundos`}
      >
        {seconds}
      </div>
    </div>
  );
}
