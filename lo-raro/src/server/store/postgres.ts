import postgres from 'postgres';
import type { DaySet } from '@/lib/bank-types';
import type { DayKey } from '@/lib/time';
import type {
  AnswerRow,
  DayStats,
  NewAnswer,
  PlayCounts,
  PlayRow,
  PlayTx,
  RejectedRow,
  ScoreSummary,
  Store,
} from './types';
import { SCHEMA_SQL, SCHEMA_TABLES } from './schema';

type Sql = postgres.Sql;

interface PlayDb {
  id: string;
  player_id: string;
  day: string;
  current_index: number;
  served_at: Date | null;
  score: number;
  started_at: Date;
  finished_at: Date | null;
}

interface AnswerDb {
  q_index: number;
  raw_answer: string;
  answer_id: string | null;
  level: number;
  points: number;
  rarity: number | null;
  timed_out: boolean;
  fuzzy: boolean;
  served_at: Date;
  answered_at: Date;
}

const PLAY_COLUMNS = 'id, player_id, day::text as day, current_index, served_at, score, started_at, finished_at';

function toPlay(r: PlayDb): PlayRow {
  return {
    id: String(r.id),
    playerId: r.player_id,
    day: r.day,
    currentIndex: Number(r.current_index),
    servedAt: r.served_at,
    score: Number(r.score),
    startedAt: r.started_at,
    finishedAt: r.finished_at,
  };
}

function toAnswer(r: AnswerDb): AnswerRow {
  return {
    qIndex: Number(r.q_index),
    rawAnswer: r.raw_answer,
    answerId: r.answer_id,
    level: Number(r.level),
    points: Number(r.points),
    rarity: r.rarity === null ? null : Number(r.rarity),
    timedOut: r.timed_out,
    fuzzy: r.fuzzy,
    servedAt: r.served_at,
    answeredAt: r.answered_at,
  };
}

/**
 * Parámetros de la URL que son del cliente (libpq, Prisma, Supabase) y no del
 * servidor. postgres.js le manda a Postgres todo lo que no conoce, y Postgres
 * corta la conexión con «unrecognized configuration parameter». Las URLs que
 * inyectan Neon y Supabase en Vercel traen algunos (channel_binding, supa).
 */
const CLIENT_ONLY_PARAMS = ['channel_binding', 'supa', 'pgbouncer', 'connection_limit', 'pool_timeout', 'schema'];

export function cleanDatabaseUrl(url: string): string {
  if (!url.includes('?')) return url;
  try {
    const u = new URL(url);
    for (const p of CLIENT_ONLY_PARAMS) u.searchParams.delete(p);
    return u.toString();
  } catch {
    return url; // formatos raros (varios hosts, socket): que los lea postgres.js tal cual
  }
}

export function createSql(rawUrl: string): Sql {
  const url = cleanDatabaseUrl(rawUrl);
  const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url) || url.includes('host=/');
  const hasSslMode = /[?&]sslmode=/.test(url);
  return postgres(url, {
    // El pooler de Supabase en modo transacción (puerto 6543) no soporta prepared statements.
    prepare: false,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: hasSslMode ? undefined : isLocal ? false : 'require',
    onnotice: () => {},
  });
}

/** Clave del candado que evita que dos instancias apliquen el esquema a la vez. */
const SCHEMA_LOCK_KEY = 7_248_617_320;

/** Aplica db/schema.sql (es idempotente), con candado y en una transacción. */
export async function applySchema(sql: Sql): Promise<void> {
  await sql.begin(async (tx) => {
    await tx.unsafe(`select pg_advisory_xact_lock(${SCHEMA_LOCK_KEY})`);
    await tx.unsafe(SCHEMA_SQL);
  });
}

/**
 * Crea las tablas si falta alguna; si ya están todas no toca nada (así no se
 * piden candados en cada arranque). Devuelve true si aplicó el esquema.
 */
export async function ensureSchema(sql: Sql): Promise<boolean> {
  const names = SCHEMA_TABLES.map((t) => `('${t}')`).join(', ');
  const [row] = await sql.unsafe<{ missing: number }[]>(
    `select count(*)::int as missing from (values ${names}) as t(name) where to_regclass(t.name) is null`,
  );
  if (!row || row.missing === 0) return false;
  await applySchema(sql);
  return true;
}

export class PostgresStore implements Store {
  readonly kind = 'postgres' as const;

  constructor(private readonly sql: Sql) {}

  async getPlay(playerId: string, day: DayKey): Promise<PlayRow | null> {
    const rows = await this.sql.unsafe<PlayDb[]>(
      `select ${PLAY_COLUMNS} from plays where player_id = $1 and day = $2::date`,
      [playerId, day],
    );
    return rows[0] ? toPlay(rows[0]) : null;
  }

  async createPlay(playerId: string, day: DayKey, ipHash: string | null): Promise<PlayRow> {
    const inserted = await this.sql.unsafe<PlayDb[]>(
      `insert into plays (player_id, day, ip_hash) values ($1, $2::date, $3)
       on conflict (player_id, day) do nothing
       returning ${PLAY_COLUMNS}`,
      [playerId, day, ipHash],
    );
    if (inserted[0]) return toPlay(inserted[0]);
    const existing = await this.getPlay(playerId, day);
    if (!existing) throw new Error('No se pudo crear la partida');
    return existing;
  }

  async getPlayAnswers(playId: string): Promise<AnswerRow[]> {
    const rows = await this.sql<AnswerDb[]>`
      select q_index, raw_answer, answer_id, level, points, rarity, timed_out, fuzzy, served_at, answered_at
      from play_answers where play_id = ${playId} order by q_index`;
    return rows.map(toAnswer);
  }

  async withPlayLock<T>(playId: string, fn: (tx: PlayTx) => Promise<T>): Promise<T> {
    const result = await this.sql.begin(async (sql) => {
      const rows = await sql.unsafe<PlayDb[]>(
        `select ${PLAY_COLUMNS} from plays where id = $1 for update`,
        [playId],
      );
      if (!rows[0]) throw new Error('Partida inexistente');
      const play = toPlay(rows[0]);
      const tx: PlayTx = {
        play,
        getCounts: async (q, answerId) => {
          const [t] = await sql<{ players: number }[]>`
            select players from question_totals where day = ${play.day}::date and q_index = ${q}`;
          let count = 0;
          if (answerId) {
            const [c] = await sql<{ count: number }[]>`
              select count from answer_counts
              where day = ${play.day}::date and q_index = ${q} and answer_id = ${answerId}`;
            count = c ? Number(c.count) : 0;
          }
          return { players: t ? Number(t.players) : 0, count };
        },
        getAnswer: async (q) => {
          const [r] = await sql<AnswerDb[]>`
            select q_index, raw_answer, answer_id, level, points, rarity, timed_out, fuzzy, served_at, answered_at
            from play_answers where play_id = ${playId} and q_index = ${q}`;
          return r ? toAnswer(r) : null;
        },
        markServed: async (at) => {
          await sql`update plays set served_at = ${at} where id = ${playId}`;
        },
        noteRejected: async (q, normalized) => {
          if (!normalized) return;
          await sql`
            insert into rejected_answers (day, q_index, normalized, count)
            values (${play.day}::date, ${q}, ${normalized.slice(0, 80)}, 1)
            on conflict (day, q_index, normalized) do update set count = rejected_answers.count + 1`;
        },
        recordAnswer: async (a: NewAnswer, next) => {
          const ins = await sql`
            insert into play_answers
              (play_id, q_index, raw_answer, answer_id, level, points, rarity, timed_out, fuzzy, served_at, answered_at)
            values
              (${playId}, ${a.qIndex}, ${a.rawAnswer}, ${a.answerId}, ${a.level}, ${a.points},
               ${a.rarity}, ${a.timedOut}, ${a.fuzzy}, ${a.servedAt}, ${a.answeredAt})
            on conflict (play_id, q_index) do nothing
            returning q_index`;
          if (ins.length === 0) return;
          await sql`
            insert into question_totals (day, q_index, players) values (${play.day}::date, ${a.qIndex}, 1)
            on conflict (day, q_index) do update set players = question_totals.players + 1`;
          if (a.answerId) {
            await sql`
              insert into answer_counts (day, q_index, answer_id, count)
              values (${play.day}::date, ${a.qIndex}, ${a.answerId}, 1)
              on conflict (day, q_index, answer_id) do update set count = answer_counts.count + 1`;
          } else if (a.normalized) {
            await sql`
              insert into rejected_answers (day, q_index, normalized, count)
              values (${play.day}::date, ${a.qIndex}, ${a.normalized.slice(0, 80)}, 1)
              on conflict (day, q_index, normalized) do update set count = rejected_answers.count + 1`;
          }
          await sql`
            update plays set
              current_index = ${next.currentIndex},
              score = ${next.score},
              served_at = null,
              finished_at = ${next.finished ? sql`now()` : null}
            where id = ${playId}`;
        },
      };
      return { value: await fn(tx) };
    });
    return (result as { value: T }).value;
  }

  async getDayStats(day: DayKey): Promise<DayStats> {
    const [totals, counts] = await Promise.all([
      this.sql<{ q_index: number; players: number }[]>`
        select q_index, players from question_totals where day = ${day}::date`,
      this.sql<{ q_index: number; answer_id: string; count: number }[]>`
        select q_index, answer_id, count from answer_counts where day = ${day}::date`,
    ]);
    const players = new Map<number, number>();
    for (const t of totals) players.set(Number(t.q_index), Number(t.players));
    const byQ = new Map<number, Map<string, number>>();
    for (const c of counts) {
      const q = Number(c.q_index);
      let m = byQ.get(q);
      if (!m) byQ.set(q, (m = new Map()));
      m.set(c.answer_id, Number(c.count));
    }
    return { players, counts: byQ };
  }

  async getScoreSummary(day: DayKey, score: number): Promise<ScoreSummary> {
    const [r] = await this.sql<{ finished: number; below: number; avg: number }[]>`
      select count(*)::int as finished,
             count(*) filter (where score < ${score})::int as below,
             coalesce(avg(score), 0)::float8 as avg
      from plays where day = ${day}::date and finished_at is not null`;
    return { finished: Number(r.finished), below: Number(r.below), avgScore: Number(r.avg) };
  }

  async getCustomDay(day: DayKey): Promise<DaySet | null> {
    const [r] = await this.sql<{ payload: DaySet }[]>`
      select payload from custom_days where day = ${day}::date`;
    return r ? (typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload) : null;
  }

  async listCustomDays(from: DayKey, to: DayKey) {
    const rows = await this.sql<{ day: string; updated_at: Date }[]>`
      select day::text as day, updated_at from custom_days
      where day between ${from}::date and ${to}::date order by day`;
    return rows.map((r) => ({ day: r.day, updatedAt: r.updated_at }));
  }

  async putCustomDay(day: DayKey, set: DaySet): Promise<void> {
    const payload = this.sql.json(JSON.parse(JSON.stringify(set)));
    await this.sql`
      insert into custom_days (day, payload, updated_at) values (${day}::date, ${payload}, now())
      on conflict (day) do update set payload = excluded.payload, updated_at = now()`;
  }

  async deleteCustomDay(day: DayKey): Promise<void> {
    await this.sql`delete from custom_days where day = ${day}::date`;
  }

  async countPlays(from: DayKey, to: DayKey): Promise<Map<DayKey, PlayCounts>> {
    const rows = await this.sql<{ day: string; started: number; finished: number }[]>`
      select day::text as day, count(*)::int as started, count(finished_at)::int as finished
      from plays where day between ${from}::date and ${to}::date group by day`;
    return new Map(rows.map((r) => [r.day, { started: Number(r.started), finished: Number(r.finished) }]));
  }

  async getRejected(day: DayKey, limitPerQuestion: number): Promise<RejectedRow[]> {
    const rows = await this.sql<{ q_index: number; normalized: string; count: number }[]>`
      select q_index, normalized, count from (
        select q_index, normalized, count,
               row_number() over (partition by q_index order by count desc, normalized) as rn
        from rejected_answers where day = ${day}::date
      ) t where rn <= ${limitPerQuestion}
      order by q_index, count desc`;
    return rows.map((r) => ({ qIndex: Number(r.q_index), normalized: r.normalized, count: Number(r.count) }));
  }

  async hitRateLimit(key: string, windowSec: number, now: Date): Promise<number> {
    const windowStart = new Date(Math.floor(now.getTime() / 1000 / windowSec) * windowSec * 1000);
    const [r] = await this.sql<{ count: number }[]>`
      insert into rate_limits (key, window_start, count) values (${key}, ${windowStart}, 1)
      on conflict (key, window_start) do update set count = rate_limits.count + 1
      returning count`;
    if (Math.random() < 0.01) {
      // Limpieza ocasional de ventanas viejas.
      // Las ventanas largas (claves «long:», de hasta 30 días) se guardan más tiempo.
      this.sql`
        delete from rate_limits
        where (window_start < now() - interval '1 day' and key not like 'long:%')
           or window_start < now() - interval '40 days'`.catch(() => {});
    }
    return Number(r.count);
  }
}
