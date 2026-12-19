import postgres from 'postgres';
import { LEVELS } from '@/config';
import type { DaySet } from '@/lib/bank-types';
import type { DayKey } from '@/lib/time';
import { SQL_ORDER } from './ranking-order';
import type {
  AccountListRow,
  AccountPatch,
  AccountRow,
  AnswerRow,
  DayStats,
  NewAccount,
  NewAnswer,
  PlayCounts,
  PlayRow,
  PlayTx,
  RejectedRow,
  RankingQuery,
  RankingResult,
  NewRound,
  RoundPatch,
  RoundRecord,
  RoundRow,
  RoundTx,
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

interface AccountDb {
  id: string;
  username: string;
  username_key: string;
  password_hash: string;
  recovery_hash: string;
  session_version: number;
  pass_ts: string | number | null;
  pass_tx: string | null;
  pass_pa: string | number | null;
  hidden: boolean;
  created_at: Date;
}

const ACCOUNT_COLUMNS =
  'id::text as id, username, username_key, password_hash, recovery_hash, session_version, pass_ts, pass_tx, pass_pa, hidden, created_at';

function toAccount(r: AccountDb): AccountRow {
  const pass: AccountRow['pass'] = {};
  if (r.pass_ts !== null) pass.ts = Number(r.pass_ts);
  if (r.pass_tx !== null) pass.tx = r.pass_tx;
  if (r.pass_pa !== null) pass.pa = Number(r.pass_pa);
  return {
    id: r.id,
    username: r.username,
    usernameKey: r.username_key,
    passwordHash: r.password_hash,
    recoveryHash: r.recovery_hash,
    sessionVersion: Number(r.session_version),
    pass,
    hidden: r.hidden,
    createdAt: r.created_at,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface RoundDb {
  id: string;
  player_id: string;
  day: string;
  questions: unknown;
  current_index: number;
  served_at: Date | null;
  score: number;
  levels: unknown;
  started_at: Date;
  finished_at: Date | null;
}

const ROUND_COLUMNS =
  'id::text as id, player_id::text as player_id, day::text as day, questions, current_index, served_at, score, levels, started_at, finished_at';

/** jsonb llega ya parseado, salvo con algunos poolers que lo mandan como texto. */
function jsonArray<T>(v: unknown): T[] {
  const parsed = typeof v === 'string' ? (JSON.parse(v) as unknown) : v;
  return Array.isArray(parsed) ? (parsed as T[]) : [];
}

function toRound(r: RoundDb): RoundRow {
  return {
    id: r.id,
    playerId: r.player_id,
    day: r.day,
    questions: jsonArray<string>(r.questions).map(String),
    currentIndex: Number(r.current_index),
    servedAt: r.served_at,
    score: Number(r.score),
    levels: jsonArray<number>(r.levels).map(Number),
    startedAt: r.started_at,
    finishedAt: r.finished_at,
  };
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
  const options: postgres.Options<Record<string, postgres.PostgresType>> = {
    // El pooler de Supabase en modo transacción (puerto 6543) no soporta prepared statements.
    prepare: false,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
  };
  // Si la URL trae sslmode, que mande ella. Ojo: postgres.js mira si la clave
  // `ssl` existe, no su valor, así que `ssl: undefined` lo conecta sin cifrar
  // (y Neon lo rechaza). Por eso la clave se pone solo cuando hace falta.
  if (!hasSslMode) options.ssl = isLocal ? false : 'require';
  return postgres(url, options);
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

/** Los puntos de cada nivel, en orden ("10,15,30,60,85,100"). */
export const POINTS_SCALE = LEVELS.map((l) => l.points).join(',');

/**
 * Si los puntos por nivel de config.ts cambiaron desde la última vez (o nunca
 * se anotaron), recalcula los puntajes guardados a partir del nivel de cada
 * respuesta: así los rankings no mezclan partidas de escalas distintas. Los
 * puntos de una respuesta son siempre los de su nivel (0 si no tiene), así que
 * el resultado es exacto. Devuelve true si recalculó.
 */
export async function rescoreIfNeeded(sql: Sql): Promise<boolean> {
  const read = async (q: Sql | postgres.TransactionSql) =>
    (await q.unsafe<{ value: string }[]>(`select value from app_meta where key = 'points_scale'`))[0]?.value;
  if ((await read(sql)) === POINTS_SCALE) return false;

  const byLevel = (col: string) =>
    `case ${col} ${LEVELS.map((l) => `when ${Number(l.id)} then ${Number(l.points)}`).join(' ')} else 0 end`;
  return sql.begin(async (tx) => {
    await tx.unsafe(`select pg_advisory_xact_lock(${SCHEMA_LOCK_KEY})`);
    if ((await read(tx)) === POINTS_SCALE) return false; // otra instancia ya lo hizo
    await tx.unsafe(`update play_answers set points = ${byLevel('level')} where points <> ${byLevel('level')}`);
    await tx.unsafe(
      `update plays p set score = s.total
         from (select play_id, sum(points)::int as total from play_answers group by play_id) s
        where s.play_id = p.id and p.score <> s.total`,
    );
    await tx.unsafe(
      `update unlimited_rounds r set score = s.total
         from (select r2.id, coalesce(sum(${byLevel('x.lvl::int')}), 0)::int as total
                 from unlimited_rounds r2
                 left join lateral jsonb_array_elements_text(r2.levels) as x(lvl) on true
                group by r2.id) s
        where s.id = r.id and r.score <> s.total`,
    );
    await tx.unsafe(
      `insert into app_meta (key, value) values ('points_scale', $1)
       on conflict (key) do update set value = excluded.value`,
      [POINTS_SCALE],
    );
    return true;
  });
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

  /* ───────────── modo ilimitado ───────────── */

  async createRound(r: NewRound): Promise<RoundRow> {
    const rows = await this.sql.begin(async (sql) => {
      // Las que dejó abiertas: sin responder se borran; el resto queda terminada.
      await sql.unsafe(
        'delete from unlimited_rounds where player_id = $1::uuid and finished_at is null and current_index = 0',
        [r.playerId],
      );
      await sql.unsafe(
        `update unlimited_rounds set finished_at = $2, served_at = null
         where player_id = $1::uuid and finished_at is null`,
        [r.playerId, r.startedAt],
      );
      return sql.unsafe<RoundDb[]>(
        `insert into unlimited_rounds (id, player_id, day, questions, started_at)
         values ($1::uuid, $2::uuid, $3::date, $4::jsonb, $5)
         returning ${ROUND_COLUMNS}`,
        [r.id, r.playerId, r.day, JSON.stringify(r.questions), r.startedAt],
      );
    });
    if (Math.random() < 0.02) {
      // Limpieza ocasional: partidas abandonadas sin ninguna respuesta (con el reloj de la partida, no el de la base).
      this.sql`
        delete from unlimited_rounds
        where current_index = 0 and started_at < ${r.startedAt}::timestamptz - interval '1 day'`.catch(() => {});
    }
    return toRound((rows as unknown as RoundDb[])[0]);
  }

  async getRound(id: string): Promise<RoundRow | null> {
    if (!UUID_RE.test(id)) return null;
    const rows = await this.sql.unsafe<RoundDb[]>(
      `select ${ROUND_COLUMNS} from unlimited_rounds where id = $1::uuid`,
      [id],
    );
    return rows[0] ? toRound(rows[0]) : null;
  }

  async withRoundLock<T>(id: string, fn: (tx: RoundTx) => Promise<T>): Promise<T> {
    const result = await this.sql.begin(async (sql) => {
      const rows = await sql.unsafe<RoundDb[]>(
        `select ${ROUND_COLUMNS} from unlimited_rounds where id = $1::uuid for update`,
        [id],
      );
      if (!rows[0]) throw new Error('Partida inexistente');
      const tx: RoundTx = {
        round: toRound(rows[0]),
        update: async (patch: RoundPatch) => {
          const has = (k: keyof RoundPatch) => patch[k] !== undefined;
          await sql.unsafe(
            `update unlimited_rounds set
               current_index = case when $2::boolean then $3::smallint else current_index end,
               served_at     = case when $4::boolean then $5::timestamptz else served_at end,
               score         = case when $6::boolean then $7::int else score end,
               levels        = case when $8::boolean then $9::jsonb else levels end,
               finished_at   = case when $10::boolean then $11::timestamptz else finished_at end
             where id = $1::uuid`,
            [
              id,
              has('currentIndex'),
              patch.currentIndex ?? null,
              has('servedAt'),
              patch.servedAt ?? null,
              has('score'),
              patch.score ?? null,
              has('levels'),
              patch.levels ? JSON.stringify(patch.levels) : null,
              has('finishedAt'),
              patch.finishedAt ?? null,
            ],
          );
        },
      };
      return { value: await fn(tx) };
    });
    return (result as { value: T }).value;
  }

  async recentRoundQuestions(playerId: string, rounds: number): Promise<string[]> {
    if (!UUID_RE.test(playerId)) return [];
    const rows = await this.sql.unsafe<{ questions: unknown }[]>(
      `select questions from unlimited_rounds where player_id = $1::uuid order by started_at desc limit $2`,
      [playerId, rounds],
    );
    return rows.flatMap((r) => jsonArray<string>(r.questions).map(String));
  }

  async roundRecord(playerId: string): Promise<RoundRecord> {
    if (!UUID_RE.test(playerId)) return { rounds: 0, best: 0 };
    const [r] = await this.sql.unsafe<{ rounds: number; best: number }[]>(
      `select count(*)::int as rounds, coalesce(max(score), 0)::int as best
       from unlimited_rounds where player_id = $1::uuid and current_index > 0`,
      [playerId],
    );
    return { rounds: Number(r?.rounds ?? 0), best: Number(r?.best ?? 0) };
  }

  /* ───────────── cuentas ───────────── */

  async createAccount(a: NewAccount): Promise<boolean> {
    const rows = await this.sql.unsafe(
      `insert into accounts
         (id, username, username_key, password_hash, recovery_hash, pass_ts, pass_tx, pass_pa, created_ip_hash)
       values ($1::uuid, $2, $3, $4, $5, $6::bigint, $7, $8::bigint, $9)
       on conflict do nothing
       returning id`,
      [
        a.id,
        a.username,
        a.usernameKey,
        a.passwordHash,
        a.recoveryHash,
        a.pass.ts ?? null,
        a.pass.tx ?? null,
        a.pass.pa ?? null,
        a.ipHash,
      ],
    );
    return rows.length > 0;
  }

  async getAccount(id: string): Promise<AccountRow | null> {
    if (!UUID_RE.test(id)) return null;
    const rows = await this.sql.unsafe<AccountDb[]>(
      `select ${ACCOUNT_COLUMNS} from accounts where id = $1::uuid`,
      [id],
    );
    return rows[0] ? toAccount(rows[0]) : null;
  }

  async findAccount(usernameKey: string): Promise<AccountRow | null> {
    const rows = await this.sql.unsafe<AccountDb[]>(
      `select ${ACCOUNT_COLUMNS} from accounts where username_key = $1`,
      [usernameKey],
    );
    return rows[0] ? toAccount(rows[0]) : null;
  }

  async updateAccount(id: string, patch: AccountPatch): Promise<AccountRow | null> {
    if (!UUID_RE.test(id)) return null;
    const hasPass = patch.pass !== undefined;
    const rows = await this.sql.unsafe<AccountDb[]>(
      `update accounts set
         password_hash   = coalesce($2, password_hash),
         recovery_hash   = coalesce($3, recovery_hash),
         session_version = session_version + $4::int,
         pass_ts = case when $5::boolean then $6::bigint else pass_ts end,
         pass_tx = case when $5::boolean then $7::text else pass_tx end,
         pass_pa = case when $5::boolean then $8::bigint else pass_pa end,
         hidden  = coalesce($9::boolean, hidden)
       where id = $1::uuid
       returning ${ACCOUNT_COLUMNS}`,
      [
        id,
        patch.passwordHash ?? null,
        patch.recoveryHash ?? null,
        patch.bumpSession ? 1 : 0,
        hasPass,
        patch.pass?.ts ?? null,
        patch.pass?.tx ?? null,
        patch.pass?.pa ?? null,
        patch.hidden ?? null,
      ],
    );
    return rows[0] ? toAccount(rows[0]) : null;
  }

  async deleteAccount(id: string): Promise<void> {
    if (!UUID_RE.test(id)) return;
    await this.sql.unsafe('delete from accounts where id = $1::uuid', [id]);
  }

  async adoptPlays(fromPlayerId: string, accountId: string): Promise<number> {
    if (fromPlayerId === accountId || !UUID_RE.test(fromPlayerId) || !UUID_RE.test(accountId)) return 0;
    // Las ilimitadas no chocan con nada: pasan todas.
    await this.sql.unsafe('update unlimited_rounds set player_id = $2::uuid where player_id = $1::uuid', [
      fromPlayerId,
      accountId,
    ]);
    try {
      const rows = await this.sql.unsafe(
        `update plays set player_id = $2::uuid
         where player_id = $1::uuid
           and day not in (select day from plays where player_id = $2::uuid)
         returning id`,
        [fromPlayerId, accountId],
      );
      return rows.length;
    } catch (err) {
      // Carrera rarísima: la cuenta empezó la partida de ese día justo ahora. No pasa nada.
      if ((err as { code?: string }).code === '23505') return 0;
      throw err;
    }
  }

  async getRanking(q: RankingQuery): Promise<RankingResult> {
    const me = q.me && UUID_RE.test(q.me) ? q.me : null;
    let agg: string;
    let params: (string | number | null)[];
    if (q.kind === 'rachas') {
      // Islas de días seguidos: día − número de fila es constante dentro de cada racha.
      agg = `
        with d as (
          select p.player_id as id, p.day from plays p join accounts a on a.id = p.player_id
          where p.finished_at is not null and not a.hidden and p.day <= $1::date
        ), g as (
          select id, day, day - (row_number() over (partition by id order by day))::int as grp from d
        ), islands as (
          select id, count(*)::int as len, max(day) as last from g group by id, grp
        ), agg as (
          select i.id, a.username, a.username_key,
                 coalesce(max(i.len) filter (where i.last >= $1::date - 1), 0)::int as value,
                 sum(i.len)::int as days,
                 0::int as rounds,
                 max(i.len)::int as best,
                 null::timestamptz as first_done
          from islands i join accounts a on a.id = i.id
          group by i.id, a.username, a.username_key
          having coalesce(max(i.len) filter (where i.last >= $1::date - 1), 0) > 0
        )`;
      params = [q.to, q.limit, me];
    } else if (q.kind === 'ilimitado') {
      agg = `
        with agg as (
          select a.id, a.username, a.username_key,
                 max(r.score)::int as value, 0::int as days, count(*)::int as rounds,
                 sum(r.score)::int as best, null::timestamptz as first_done
          from unlimited_rounds r join accounts a on a.id = r.player_id
          where r.current_index > 0 and not a.hidden and r.day between $1::date and $4::date
          group by a.id, a.username, a.username_key
        )`;
      params = [q.from, q.limit, me, q.to];
    } else {
      // El del día suma solo la excavación del día; semana e histórico, también las ilimitadas.
      const rounds =
        q.kind === 'dia'
          ? ''
          : `union all
             select r.player_id, r.score, false, null
             from unlimited_rounds r
             where r.current_index > 0 and r.day between $1::date and $4::date`;
      agg = `
        with games as (
          select p.player_id, p.score, true as daily, p.finished_at
          from plays p
          where p.finished_at is not null and p.day between $1::date and $4::date
          ${rounds}
        ), agg as (
          select a.id, a.username, a.username_key,
                 sum(g.score)::int as value,
                 count(*) filter (where g.daily)::int as days,
                 count(*) filter (where not g.daily)::int as rounds,
                 max(g.score)::int as best,
                 min(g.finished_at) as first_done
          from games g join accounts a on a.id = g.player_id
          where not a.hidden
          group by a.id, a.username, a.username_key
        )`;
      params = [q.from, q.limit, me, q.to];
    }
    const rows = await this.sql.unsafe<
      {
        id: string;
        username: string;
        value: number;
        days: number;
        rounds: number;
        best: number;
        rank: number;
        pos: number;
        total: number;
      }[]
    >(
      `${agg}, ranked as (
         select agg.*,
                rank() over (order by value desc)::int as rank,
                row_number() over (order by ${SQL_ORDER[q.kind]})::int as pos,
                count(*) over ()::int as total
         from agg
       )
       select id::text as id, username, value, days, rounds, best, rank, pos, total from ranked
       where pos <= $2 or id = $3::uuid
       order by pos`,
      params,
    );
    const entry = (r: (typeof rows)[number]) => ({
      rank: Number(r.rank),
      accountId: r.id,
      username: r.username,
      value: Number(r.value),
      days: Number(r.days),
      rounds: Number(r.rounds),
      best: Number(r.best),
    });
    const mine = me ? rows.find((r) => r.id === me) : undefined;
    return {
      rows: rows.filter((r) => Number(r.pos) <= q.limit).map(entry),
      me: mine ? entry(mine) : null,
      total: rows[0] ? Number(rows[0].total) : 0,
    };
  }

  async listAccounts(search: string, limit: number): Promise<AccountListRow[]> {
    const rows = await this.sql.unsafe<
      {
        id: string;
        username: string;
        created_at: Date;
        hidden: boolean;
        paid: boolean;
        plays: number;
        total: number;
        last_day: string | null;
      }[]
    >(
      `select a.id::text as id, a.username, a.created_at, a.hidden, (a.pass_tx is not null) as paid,
              count(p.id)::int as plays,
              coalesce(sum(p.score), 0)::int as total,
              max(p.day)::text as last_day
       from accounts a
       left join plays p on p.player_id = a.id and p.finished_at is not null
       where left(a.username_key, length($1)) = $1
       group by a.id
       order by a.created_at desc
       limit $2`,
      [search, limit],
    );
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      createdAt: r.created_at,
      hidden: r.hidden,
      paid: r.paid,
      plays: Number(r.plays),
      totalScore: Number(r.total),
      lastDay: r.last_day,
    }));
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
      // Con el mismo reloj que el contador (`now`), no el de la base.
      this.sql`
        delete from rate_limits
        where (window_start < ${now}::timestamptz - interval '1 day' and key not like 'long:%')
           or window_start < ${now}::timestamptz - interval '40 days'`.catch(() => {});
    }
    return Number(r.count);
  }
}
