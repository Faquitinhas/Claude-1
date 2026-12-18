import { GAME } from '@/config';

/** Marca: un pico cruzado sobre una geoda. El texto sale de GAME.name (config). */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      {/* geoda */}
      <path d="M31 60 10 33l9-13h24l9 13Z" fill="#b981ff" stroke="#2a0f4a" strokeWidth="2" strokeLinejoin="round" />
      <path d="M19 20 25 33h12l6-13Z" fill="rgb(255 255 255 / 0.35)" />
      <path d="M10 33 31 60 25 33Z" fill="rgb(0 0 0 / 0.2)" />
      <path d="M10 33h42" stroke="#2a0f4a" strokeWidth="1.6" />
      {/* mango del pico */}
      <path d="M13 52 47 12" stroke="#5b3a22" strokeWidth="7" strokeLinecap="round" />
      <path d="M13 52 47 12" stroke="#a0714f" strokeWidth="4" strokeLinecap="round" />
      {/* cabeza del pico */}
      <path
        d="M26 9.5c9-4.6 21.6-3.2 32 6.2l-3 2.6c-8.4-5.6-17.8-7.4-26.2-4.8Z"
        fill="#d9d2c7"
        stroke="#2b2420"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M43 7.5 51 17" stroke="#2b2420" strokeWidth="2.4" />
      <circle cx="47" cy="12" r="3.6" fill="#ffc93d" stroke="#2b2420" strokeWidth="1.8" />
    </svg>
  );
}

export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const mark = size === 'lg' ? 64 : size === 'md' ? 38 : 30;
  // En pantallas angostas el md achica la letra para que entre todo el menú.
  // (y en las muy angostas, menos de 360 px, queda solo el dibujo).
  const text =
    size === 'lg'
      ? 'text-5xl'
      : size === 'md'
        ? 'text-xl max-[359px]:sr-only min-[400px]:text-2xl'
        : 'text-lg';
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={mark} className="drop-shadow-[0_3px_0_rgb(0_0_0/0.5)]" />
      <span className={`font-display ${text} leading-none text-bone emboss`}>{GAME.name}</span>
    </span>
  );
}
