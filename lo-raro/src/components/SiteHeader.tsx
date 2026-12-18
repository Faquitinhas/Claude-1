import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { NavLinks } from './NavMenu';
import { SoundToggle } from './SoundToggle';

/** Barra de arriba. `right` permite poner el contador de metros durante el juego. */
export function SiteHeader({ right, compact = false }: { right?: ReactNode; compact?: boolean }) {
  return (
    <header className="sticky top-0 z-20 bg-gradient-to-b from-night/85 via-night/40 to-transparent pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-3 min-[400px]:gap-3 min-[400px]:px-4">
        <Link href="/" className="shrink-0 rounded-lg" aria-label="Inicio">
          <Logo size={compact ? 'sm' : 'md'} />
        </Link>
        <div className="flex min-w-0 items-center">
          {right ?? <NavLinks />}
          <SoundToggle />
        </div>
      </div>
    </header>
  );
}
