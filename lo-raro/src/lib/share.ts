import { GAME, MAX_DEPTH, MAX_SCORE } from '@/config';
import { formatInt } from './format';
import { levelById, pointsToMeters } from './levels';

export interface ShareInput {
  dayNumber: number;
  score: number;
  levels: number[];
  streak?: number;
  practice?: boolean;
}

/** Texto para compartir, sin spoilers (solo emojis por nivel). */
export function buildShareText({ dayNumber, score, levels, streak, practice }: ShareInput): string {
  const meters = pointsToMeters(score);
  const squares = levels.map((l) => levelById(l).emoji).join('');
  const host = GAME.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const lines = [
    `${GAME.name} #${dayNumber}${practice ? ' (práctica)' : ''} ⛏️`,
    `Bajé ${formatInt(meters)} m de ${formatInt(MAX_DEPTH)} (${score}/${MAX_SCORE})`,
    squares,
  ];
  if (streak && streak > 1 && !practice) lines.push(`🔥 ${streak} días seguidos`);
  lines.push(host);
  return lines.join('\n');
}
