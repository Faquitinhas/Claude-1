'use client';

import { useState } from 'react';

/** Comparte el resultado (menú nativo en el celu; si no, copia al portapapeles). */
export function ShareButton({ text, className }: { text: string; className?: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  async function share() {
    try {
      const canNativeShare =
        typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;
      if (canNativeShare) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(text);
        setStatus('copied');
      } catch {
        setStatus('error');
      }
    }
    setTimeout(() => setStatus('idle'), 2200);
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" onClick={share} className={`btn-lamp ${className ?? ''}`}>
        <span aria-hidden="true">📣</span> Compartir resultado
      </button>
      <p className="h-5 text-sm text-dust" aria-live="polite">
        {status === 'copied' && '¡Copiado! Pegalo en el grupo.'}
        {status === 'error' && 'No pude copiar. Mantené apretado el texto de abajo.'}
      </p>
      {status === 'error' && (
        <pre className="w-full whitespace-pre-wrap rounded-lg bg-black/40 p-3 text-left text-sm select-all">{text}</pre>
      )}
    </div>
  );
}
