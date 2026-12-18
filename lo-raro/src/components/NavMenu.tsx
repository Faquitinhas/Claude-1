'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAccount } from '@/lib/client/account';

const ICON = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export function TrophyIcon({ className }: { className?: string }) {
  return (
    <svg {...ICON} className={className}>
      <path d="M7 4h10v5a5 5 0 0 1-10 0z" fill="currentColor" fillOpacity={0.2} />
      <path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3.6M17 6h2.5a2.5 2.5 0 0 1-2.6 3.6" />
      <path d="M12 14v3.5M8.5 20.5h7M9.5 20.5l.6-3h3.8l.6 3" />
    </svg>
  );
}

export function UserIcon({ className }: { className?: string }) {
  return (
    <svg {...ICON} className={className}>
      <circle cx="12" cy="8.5" r="3.8" fill="currentColor" fillOpacity={0.2} />
      <path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
    </svg>
  );
}

const linkBase = 'flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold hover:bg-white/5';

/** Ranking y cuenta (siempre a mano) + menú con el resto. */
export function NavLinks() {
  const { status, account } = useAccount();
  const pathname = usePathname();
  const showAccount = status !== 'disabled';
  return (
    <nav aria-label="Principal" className="flex items-center">
      <Link
        href="/ranking"
        aria-label="Ranking"
        aria-current={pathname === '/ranking' ? 'page' : undefined}
        className={`${linkBase} text-lamp hover:text-bone`}
      >
        <TrophyIcon />
        <span className="hidden sm:inline">Ranking</span>
      </Link>
      <Link
        href="/ilimitado"
        aria-label="Modo ilimitado"
        aria-current={pathname === '/ilimitado' ? 'page' : undefined}
        className={`${linkBase} text-[#dcc4ff] hover:text-bone`}
      >
        <span aria-hidden="true" className="grid h-[22px] w-[22px] place-items-center text-xl leading-none">
          ∞
        </span>
        <span className="hidden sm:inline">Ilimitado</span>
      </Link>
      {showAccount && (
        <Link
          href="/cuenta"
          aria-label={account ? `Tu cuenta: ${account.username}` : 'Entrar o crear cuenta'}
          aria-current={pathname === '/cuenta' ? 'page' : undefined}
          className={`${linkBase} text-dust hover:text-bone`}
        >
          <UserIcon className={account ? 'text-lamp' : undefined} />
          <span className="hidden max-w-[8.5rem] truncate sm:inline">{account ? account.username : 'Entrar'}</span>
        </Link>
      )}
      <MenuButton />
    </nav>
  );
}

const MENU = [
  { href: '/', label: 'Excavación de hoy' },
  { href: '/ranking', label: 'Ranking' },
  { href: '/ilimitado', label: 'Modo ilimitado' },
  { href: '/practica', label: 'Práctica (días anteriores)' },
  { href: '/como-se-juega', label: 'Cómo se juega' },
];

function MenuButton() {
  const [open, setOpen] = useState(false);
  const { status, account } = useAccount();
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);

  // Se cierra al tocar afuera o con Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items = status === 'disabled' ? MENU : [...MENU, { href: '/cuenta', label: account ? `Mi cuenta (${account.username})` : 'Entrar o crear cuenta' }];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Menú"
        aria-expanded={open}
        aria-controls="menu-principal"
        onClick={() => setOpen((o) => !o)}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-dust hover:bg-white/5 hover:text-bone"
      >
        <svg {...ICON}>
          {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {open && (
        <ul
          id="menu-principal"
          className="absolute right-0 top-11 z-30 w-60 overflow-hidden rounded-2xl border border-seam bg-coal py-1.5 text-sm shadow-xl shadow-black/60"
        >
          {items.map((it) => (
            <li key={it.href}>
              <Link
                href={it.href}
                onClick={() => setOpen(false)}
                aria-current={pathname === it.href ? 'page' : undefined}
                className="block truncate px-4 py-2.5 font-semibold text-bone hover:bg-white/5 aria-[current=page]:text-lamp"
              >
                {it.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
