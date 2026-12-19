import 'server-only';
import { RANKING, RULES } from '@/config';
import type { AccountInfo, RankingKind, RankingPayload, RankingRow } from '@/lib/api-types';
import { addDays, dayNumber, isDayKey, todayKey, weekStart, type DayKey } from '@/lib/time';
import { accountInfo, accountsEnabled } from './accounts';
import { HttpError } from './http';
import type { Store } from './store';
import type { AccountRow, RankingEntry } from './store/types';

export const RANKING_KINDS: RankingKind[] = ['dia', 'semana', 'historico', 'rachas', 'ilimitado'];

export function isRankingKind(v: unknown): v is RankingKind {
  return typeof v === 'string' && (RANKING_KINDS as string[]).includes(v);
}

/** Rango de días de cada ranking, visto desde hoy. */
export function rankingRange(kind: RankingKind, today: DayKey, day?: DayKey | null): { from: DayKey; to: DayKey } {
  switch (kind) {
    case 'dia': {
      const d = day ?? today;
      return { from: d, to: d };
    }
    case 'semana':
      return { from: weekStart(today), to: today };
    case 'historico':
    case 'ilimitado':
      return { from: RULES.launchDate < today ? RULES.launchDate : today, to: today };
    case 'rachas':
      return { from: today, to: today };
  }
}

export async function getRanking(
  store: Store,
  opts: { kind: unknown; day?: unknown; account: AccountRow | null; now?: Date },
): Promise<RankingPayload> {
  const kind: RankingKind = isRankingKind(opts.kind) ? opts.kind : 'dia';
  const today = todayKey(opts.now ?? new Date());
  let day: DayKey | null = null;
  if (kind === 'dia' && opts.day !== undefined && opts.day !== null && opts.day !== '') {
    if (!isDayKey(opts.day) || opts.day > today || opts.day < addDays(RULES.launchDate, -60)) {
      throw new HttpError(400, 'bad_day', 'Ese día no tiene ranking.');
    }
    day = opts.day;
  }
  const { from, to } = rankingRange(kind, today, day);
  const info: AccountInfo | null = opts.account ? accountInfo(opts.account) : null;
  const base = {
    kind,
    from: kind === 'rachas' ? null : from,
    to,
    dayNumber: kind === 'dia' ? dayNumber(from) : null,
    today,
    account: info,
  };
  if (!accountsEnabled()) return { ...base, enabled: false, total: 0, rows: [], me: null };

  const me = opts.account?.id ?? null;
  const result = await store.getRanking({ kind, from, to, limit: RANKING.size, me });
  const row = (e: RankingEntry): RankingRow => ({
    rank: e.rank,
    username: e.username,
    value: e.value,
    days: e.days,
    rounds: e.rounds,
    best: e.best,
    me: e.accountId === me,
  });
  const rows = result.rows.map(row);
  return { ...base, enabled: true, total: result.total, rows, me: result.me ? row(result.me) : null };
}
