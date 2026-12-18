/**
 * Esquema de la base, embebido en el código para que el servidor lo aplique
 * solo la primera vez que se conecta (ver ensureSchema en postgres.ts).
 *
 * Es copia exacta de db/schema.sql (un test lo verifica): si cambiás uno,
 * cambiá el otro.
 */
export const SCHEMA_SQL = `-- ─────────────────────────────────────────────────────────────────────────────
--  Lo Raro — esquema de base de datos (PostgreSQL / Supabase)
--  Es idempotente: se puede correr más de una vez sin romper nada.
--  La app lo aplica sola la primera vez que se conecta (si falta alguna tabla).
--  También lo podés correr a mano: SQL Editor de tu base, o \`npm run db:migrate\`.
--  Si lo cambiás, cambiá también src/server/store/schema.ts (un test los compara).
-- ─────────────────────────────────────────────────────────────────────────────

-- Una partida por jugador y por día (fecha de Montevideo).
create table if not exists plays (
  id             bigserial primary key,
  player_id      uuid        not null,
  day            date        not null,
  current_index  smallint    not null default 0,   -- próxima pregunta a responder (0..7)
  served_at      timestamptz,                      -- cuándo se mostró la pregunta actual (null = todavía no)
  score          integer     not null default 0,
  ip_hash        text,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  unique (player_id, day)
);
create index if not exists plays_day_finished_idx on plays (day, score) where finished_at is not null;

-- Cada respuesta de cada partida.
create table if not exists play_answers (
  play_id      bigint      not null references plays (id) on delete cascade,
  q_index      smallint    not null,
  raw_answer   text        not null default '',
  answer_id    text,                    -- null = inválida / vacía
  level        smallint    not null default 0,
  points       integer     not null default 0,
  rarity       real,                    -- rareza estimada al responder (0..1)
  timed_out    boolean     not null default false,
  fuzzy        boolean     not null default false,
  served_at    timestamptz not null,
  answered_at  timestamptz not null default now(),
  primary key (play_id, q_index)
);

-- Denominador: cuántos jugadores respondieron cada pregunta de cada día.
create table if not exists question_totals (
  day      date     not null,
  q_index  smallint not null,
  players  integer  not null default 0,
  primary key (day, q_index)
);

-- Cuántas veces se dio cada respuesta válida en cada pregunta de cada día.
create table if not exists answer_counts (
  day        date     not null,
  q_index    smallint not null,
  answer_id  text     not null,
  count      integer  not null default 0,
  primary key (day, q_index, answer_id)
);

-- Respuestas rechazadas (normalizadas): sirven para descubrir alias que faltan.
create table if not exists rejected_answers (
  day         date     not null,
  q_index     smallint not null,
  normalized  text     not null,
  count       integer  not null default 0,
  primary key (day, q_index, normalized)
);

-- Días cargados desde el panel admin. Le ganan al banco de preguntas del repo.
create table if not exists custom_days (
  day         date        primary key,
  payload     jsonb       not null,
  updated_at  timestamptz not null default now()
);

-- Rate limiting con ventanas fijas.
create table if not exists rate_limits (
  key           text        not null,
  window_start  timestamptz not null,
  count         integer     not null default 0,
  primary key (key, window_start)
);

-- Supabase expone el esquema \`public\` por su API REST con la clave anónima.
-- Activamos RLS sin políticas para que NADIE pueda leer estas tablas por esa vía
-- (la app se conecta directo a Postgres con DATABASE_URL, que no pasa por RLS).
alter table plays            enable row level security;
alter table play_answers     enable row level security;
alter table question_totals  enable row level security;
alter table answer_counts    enable row level security;
alter table rejected_answers enable row level security;
alter table custom_days      enable row level security;
alter table rate_limits      enable row level security;
`;

/** Tablas que crea el esquema: si falta alguna, se aplica. */
export const SCHEMA_TABLES = [
  'plays',
  'play_answers',
  'question_totals',
  'answer_counts',
  'rejected_answers',
  'custom_days',
  'rate_limits',
];
