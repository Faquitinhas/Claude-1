import { GAME, MAX_DEPTH, MAX_SCORE } from '@/config';
import { formatInt } from './format';
import { levelById, pointsToMeters } from './levels';

export interface ShareInput {
  dayNumber: number;
  score: number;
  levels: number[];
  streak?: number;
  practice?: boolean;
  /** Partida del modo ilimitado (número de partida). */
  unlimitedRound?: number;
}

/** Texto para compartir, sin spoilers (solo emojis por nivel). */
export function buildShareText({ dayNumber, score, levels, streak, practice, unlimitedRound }: ShareInput): string {
  const meters = pointsToMeters(score);
  const squares = levels.map((l) => levelById(l).emoji).join('');
  const host = GAME.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const title =
    unlimitedRound !== undefined
      ? `${GAME.name} · modo ilimitado, partida ${unlimitedRound} ⛏️`
      : `${GAME.name} #${dayNumber}${practice ? ' (práctica)' : ''} ⛏️`;
  const lines = [
    title,
    `Bajé ${formatInt(meters)} m de ${formatInt(MAX_DEPTH)} (${formatInt(score)}/${formatInt(MAX_SCORE)} pts)`,
    squares,
  ];
  if (streak && streak > 1 && !practice && unlimitedRound === undefined) lines.push(`🔥 ${streak} días seguidos`);
  lines.push(host);
  return lines.join('\n');
}
