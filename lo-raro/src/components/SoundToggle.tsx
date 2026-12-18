'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { isSoundOn, setSoundOn, subscribeSound, unlockOnFirstGesture } from '@/lib/client/sound';

/** Parlante para prender o apagar el sonido. También destraba el audio en el primer toque. */
export function SoundToggle() {
  const on = useSyncExternalStore(subscribeSound, isSoundOn, () => true);

  useEffect(() => unlockOnFirstGesture(), []);

  return (
    <button
      type="button"
      onClick={() => setSoundOn(!on)}
      aria-pressed={on}
      aria-label={on ? 'Apagar el sonido' : 'Prender el sonido'}
      title={on ? 'Apagar el sonido' : 'Prender el sonido'}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-dust hover:bg-white/5 hover:text-bone"
    >
      <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" fillOpacity={0.25} />
        {on ? (
          <>
            <path d="M15.5 9a4 4 0 0 1 0 6" />
            <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
          </>
        ) : (
          <path d="M16 9.5l5 5m0-5l-5 5" />
        )}
      </svg>
    </button>
  );
}
