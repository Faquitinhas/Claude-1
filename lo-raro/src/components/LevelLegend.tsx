import { LEVELS, NO_LEVEL } from '@/config';
import { formatInt } from '@/lib/format';
import { pointsToMeters } from '@/lib/levels';
import { LevelIcon } from './LevelIcon';

/** "25 % o más", "12–25 %", …, "menos de 1 %" */
export function levelRange(index: number): string {
  const lvl = LEVELS[index];
  const upper = index > 0 ? LEVELS[index - 1].minPct : null;
  // Espacios duros para que "%" no quede solo en otra línea.
  if (upper === null) return `${lvl.minPct}\u00a0% o\u00a0más`;
  if (lvl.minPct === 0) return `menos de ${upper}\u00a0%`;
  return `${lvl.minPct}–${upper}\u00a0%`;
}

export function LevelLegend({ compact = false, showDry = false }: { compact?: boolean; showDry?: boolean }) {
  return (
    <ul className={`grid ${compact ? 'grid-cols-3 gap-2' : 'grid-cols-2 gap-2.5 sm:grid-cols-3'}`}>
      {LEVELS.map((l, i) => (
        <li
          key={l.key}
          className={`flex rounded-xl border ${compact ? 'flex-col items-center gap-1 px-1 py-2 text-center' : 'items-center gap-2 p-2 text-left'}`}
          style={{
            borderColor: `color-mix(in oklab, ${l.color} 40%, transparent)`,
            background: `color-mix(in oklab, ${l.color} 9%, transparent)`,
          }}
        >
          <LevelIcon level={l.id} size={compact ? 24 : 34} className="shrink-0" />
          <span className="min-w-0 leading-tight">
            <span className={`block font-display ${compact ? 'text-[10px]' : 'text-[13px]'}`} style={{ color: l.color }}>
              {l.name}
            </span>
            <span className="block text-[11px] text-dust tabular">
              {compact ? `+${l.points}` : `${levelRange(i)} · +${l.points} (${formatInt(pointsToMeters(l.points))} m)`}
            </span>
          </span>
        </li>
      ))}
      {showDry && (
        <li className="flex items-center gap-2 rounded-xl border border-seam p-2 text-left">
          <LevelIcon level={0} size={compact ? 28 : 34} className="shrink-0" />
          <span className="leading-tight">
            <span className="block font-display text-[13px] text-dust">{NO_LEVEL.name}</span>
            <span className="block text-[11px] text-dust">no vale o no llegó · 0</span>
          </span>
        </li>
      )}
    </ul>
  );
}
