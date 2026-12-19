import type { ReactNode } from 'react';
import { MineScene } from './MineScene';
import { SiteHeader } from './SiteHeader';

/** Páginas de texto (reglas, práctica, admin): escena de fondo quieta + panel. */
export function PageShell({ children, depth = 12000, wide = false }: { children: ReactNode; depth?: number; wide?: boolean }) {
  return (
    <>
      <MineScene depth={depth} />
      <SiteHeader />
      <main className={`mx-auto w-full ${wide ? 'max-w-4xl' : 'max-w-2xl'} px-4 pt-[12vh] pb-12`}>
        <div className="panel animate-rise rounded-3xl p-5 sm:p-8">{children}</div>
      </main>
    </>
  );
}
