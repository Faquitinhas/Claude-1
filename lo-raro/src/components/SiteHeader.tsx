import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { SoundToggle } from './SoundToggle';

/** Barra de arriba. `right` permite poner el contador de metros durante el juego. */
export function SiteHeader({ right, compact = false }: { right?: ReactNode; compact?: boolean }) {
  return (
    <header className="sticky top-0 z-20 bg-gradient-to-b from-night/85 via-night/40 to-transparent pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-3 px-4">
        <Link href="/" className="shrink-0 rounded-lg" aria-label="Inicio">
          <Logo size={compact ? 'sm' : 'md'} />
        </Link>
        <div className="flex items-center gap-1">
          {right ?? (
            <nav className="flex items-center gap-0.5 text-sm font-semibold whitespace-nowrap">
              <Link href="/como-se-juega" className="rounded-lg px-2 py-2 text-dust hover:text-bone">
                Reglas
              </Link>
              <Link href="/practica" className="rounded-lg px-2 py-2 text-dust hover:text-bone">
                Práctica
              </Link>
              <Link
                href="/ilimitado"
                aria-label="Modo ilimitado"
                className="rounded-lg px-2 py-2 text-[#dcc4ff] hover:text-bone"
              >
                <span aria-hidden="true">∞</span>
                <span className="hidden sm:inline"> Ilimitado</span>
              </Link>
            </nav>
          )}
          <SoundToggle />
        </div>
      </div>
    </header>
  );
}
