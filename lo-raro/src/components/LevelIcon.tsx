import { levelById } from '@/lib/levels';

/**
 * Ícono de cada nivel: no son todas gemas. El barro es barro, el pedregullo son
 * piedritas y recién abajo aparecen los minerales lindos.
 */
export function LevelIcon({
  level,
  size = 40,
  className,
  title,
}: {
  level: number;
  size?: number;
  className?: string;
  title?: string;
}) {
  const info = levelById(level);
  const c = info.color;
  const label = title ?? info.name;
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      {shape(info.key, c)}
    </svg>
  );
}

const HI = 'rgb(255 255 255 / 0.38)';
const LO = 'rgb(0 0 0 / 0.22)';
const EDGE = 'rgb(0 0 0 / 0.45)';

function Sparkle({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 -6 C0.8 -1.5 1.5 -0.8 6 0 C1.5 0.8 0.8 1.5 0 6 C-0.8 1.5 -1.5 0.8 -6 0 C-1.5 -0.8 -0.8 -1.5 0 -6Z"
      fill="#fff"
    />
  );
}

function shape(key: string, c: string) {
  switch (key) {
    case 'barro':
      return (
        <g>
          <path
            d="M7 31c-.5-7 5-12.5 12-12.5 3-5.5 12-6.5 16-1 5.5.5 8.8 5.6 7.4 10.6 2 5.4-2.2 10.4-8 10.4H27v4.2a2.3 2.3 0 0 1-4.6 0V38.5H15c-5 0-8-3-8-7.5Z"
            fill={c}
            stroke={EDGE}
            strokeWidth="1.2"
          />
          <path d="M12 34c4.5 2 10 2.2 15 .4M30 25.5c2.5 1 4 2.6 4.6 4.6" stroke={LO} strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <ellipse cx="18.5" cy="25" rx="3.2" ry="2" fill={HI} />
          <circle cx="29" cy="21" r="1.4" fill={HI} />
          <circle cx="37" cy="31" r="1.1" fill={LO} />
        </g>
      );
    case 'pedregullo':
      return (
        <g stroke={EDGE} strokeWidth="1.2">
          <ellipse cx="15" cy="33" rx="9" ry="6.5" fill="#9b948c" />
          <ellipse cx="32" cy="35" rx="10" ry="6.5" fill={c} />
          <ellipse cx="23.5" cy="22.5" rx="8.5" ry="6.5" fill="#cbc5bd" />
          <ellipse cx="20.5" cy="20" rx="3" ry="1.6" fill={HI} stroke="none" />
          <ellipse cx="29" cy="32.5" rx="3.2" ry="1.5" fill={HI} stroke="none" />
          <ellipse cx="12" cy="31" rx="2.4" ry="1.3" fill={HI} stroke="none" />
          <circle cx="39" cy="22" r="2.6" fill="#8a837c" />
        </g>
      );
    case 'cobre':
      return (
        <g>
          <path d="M8 29 15 13l15-4.5L41 17l-2 17.5L24 41l-12.5-4.5Z" fill={c} stroke={EDGE} strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M15 13 30 8.5 26 22Z" fill={HI} />
          <path d="M26 22 41 17l-2 17.5Z" fill={LO} />
          <path d="M8 29 26 22 24 41l-12.5-4.5Z" fill="rgb(0 0 0 / 0.1)" />
          <path d="M14 23c2-3.5 4.5-5.8 8-7" stroke="rgb(255 255 255 / 0.55)" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'cuarzo':
      return (
        <g stroke={EDGE} strokeWidth="1.1" strokeLinejoin="round">
          <path d="M5 43h38" stroke="rgb(0 0 0 / 0.5)" strokeWidth="3" strokeLinecap="round" />
          <path d="M9.5 42V25l5-7.5 5 7.5v17Z" fill={c} />
          <path d="M9.5 42V25l5-7.5V42Z" fill={HI} stroke="none" />
          <path d="M31 42V22.5l5.5-8.5 5.5 8.5V42Z" fill={c} />
          <path d="M36.5 42V14l5.5 8.5V42Z" fill={LO} stroke="none" />
          <path d="M18.5 42V15.5L25 5l6.5 10.5V42Z" fill={c} />
          <path d="M18.5 42V15.5L25 5v37Z" fill={HI} stroke="none" />
          <path d="M18.5 15.5h13" stroke="rgb(255 255 255 / 0.5)" strokeWidth="1" />
          <Sparkle x={38} y={8} s={0.7} />
        </g>
      );
    case 'oro':
      return (
        <g>
          <path
            d="M8 30.5c-1.2-9.5 7-17.5 16.5-17.5 9.2-.6 16.6 5.2 15.8 14.4-.4 8.4-7.6 13.4-16.6 13.4-8.4 0-14.8-3.3-15.7-10.3Z"
            fill={c}
            stroke="rgb(90 60 0 / 0.65)"
            strokeWidth="1.3"
          />
          <path d="M9.5 33c3.6 4.6 9.6 6.4 16 6 6-.4 11-3 13.4-7.5-3 2.2-7.6 3.6-13 3.6-6.4.2-12.2-.6-16.4-2.1Z" fill="rgb(150 90 0 / 0.35)" />
          <path d="M14.5 24c2-4.2 6.2-6.6 10.6-6.6" stroke="rgb(255 255 255 / 0.75)" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <circle cx="31" cy="21" r="1.6" fill="rgb(255 255 255 / 0.7)" />
          <Sparkle x={39} y={10} s={0.9} />
        </g>
      );
    case 'amatista':
      return (
        <g>
          <path d="M24 44 5.5 20.5 13.5 9h21l8 11.5Z" fill={c} stroke="rgb(40 10 80 / 0.7)" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M13.5 9 19 20.5h10L34.5 9Z" fill="rgb(255 255 255 / 0.32)" />
          <path d="M5.5 20.5 13.5 9 19 20.5Z" fill="rgb(255 255 255 / 0.14)" />
          <path d="M5.5 20.5 24 44 19 20.5Z" fill="rgb(0 0 0 / 0.18)" />
          <path d="M29 20.5 24 44l18.5-23.5Z" fill="rgb(255 255 255 / 0.1)" />
          <path d="M5.5 20.5h37" stroke="rgb(40 10 80 / 0.55)" strokeWidth="1" />
          <path d="M19 20.5 24 44l5-23.5" stroke="rgb(40 10 80 / 0.35)" strokeWidth="0.9" fill="none" />
          <Sparkle x={36} y={7} s={0.95} />
          <Sparkle x={10} y={33} s={0.5} />
        </g>
      );
    default:
      // Pozo seco
      return (
        <g>
          <ellipse cx="24" cy="33" rx="17" ry="7" fill="#17110d" stroke="#6d665f" strokeWidth="1.6" />
          <ellipse cx="24" cy="34.5" rx="11" ry="4" fill="#0b0806" />
          <g fill="#6d665f" opacity="0.75">
            <circle cx="11" cy="23" r="3.4" />
            <circle cx="15.5" cy="20" r="2.4" />
            <circle cx="35" cy="21.5" r="3" />
            <circle cx="39" cy="24.5" r="2" />
            <circle cx="25" cy="17" r="2.1" />
          </g>
          <path d="M20 9.5l8 8M28 9.5l-8 8" stroke="#8a827a" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
  }
}
