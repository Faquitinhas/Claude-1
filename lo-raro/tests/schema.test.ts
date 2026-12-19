import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { SCHEMA_SQL, SCHEMA_TABLES } from '@/server/store/schema';
import { LEVELS } from '@/config';
import { cleanDatabaseUrl, createSql, ensureSchema, POINTS_SCALE, rescoreIfNeeded } from '@/server/store/postgres';

describe('esquema embebido', () => {
  it('es copia exacta de db/schema.sql', () => {
    const file = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
    expect(SCHEMA_SQL).toBe(file);
  });

  it('lista todas las tablas que crea', () => {
    const created = [...SCHEMA_SQL.matchAll(/create table if not exists (\w+)/g)].map((m) => m[1]);
    expect(SCHEMA_TABLES).toEqual(created);
  });
});

describe('URL de la base', () => {
  it('saca los parámetros que Postgres no entiende (Neon, Supabase)', () => {
    expect(
      cleanDatabaseUrl('postgresql://u:p%40ss@ep-x-pooler.neon.tech/neondb?sslmode=require&channel_binding=require'),
    ).toBe('postgresql://u:p%40ss@ep-x-pooler.neon.tech/neondb?sslmode=require');
    expect(
      cleanDatabaseUrl('postgres://u:p@aws-0.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x'),
    ).toBe('postgres://u:p@aws-0.pooler.supabase.com:6543/postgres?sslmode=require');
  });

  it('deja tal cual las URLs sin parámetros', () => {
    const url = 'postgres://postgres:postgres@localhost:5432/loraro';
    expect(cleanDatabaseUrl(url)).toBe(url);
  });

  it('cifra la conexión a bases remotas (Neon exige SSL)', async () => {
    const cases: [string, unknown][] = [
      ['postgresql://u:p@ep-x-pooler.neon.tech/neondb?sslmode=require&channel_binding=require', 'require'],
      ['postgresql://u:p@ep-x.neon.tech/neondb?sslmode=verify-full', 'verify-full'],
      ['postgres://u:p@db.example.com:5432/app', 'require'],
      ['postgres://u:p@db.example.com:5432/app?sslmode=disable', false],
      ['postgres://postgres:postgres@localhost:5432/loraro', false],
    ];
    for (const [url, ssl] of cases) {
      const sql = createSql(url); // no abre conexiones hasta la primera consulta
      expect(sql.options.ssl, url).toBe(ssl);
      await sql.end();
    }
  });
});

/**
 * Contra Postgres (si hay TEST_DATABASE_URL): crea un esquema vacío aparte,
 * comprueba que ensureSchema crea todas las tablas y que la segunda vez no
 * hace nada.
 */
const PG_URL = process.env.TEST_DATABASE_URL;
describe.runIf(PG_URL)('creación automática de tablas (postgres)', () => {
  const schema = `lr_auto_${process.pid}`;
  const admin = PG_URL ? createSql(PG_URL) : null;
  const scoped = PG_URL
    ? createSql(`${PG_URL}${PG_URL.includes('?') ? '&' : '?'}search_path=${schema}`)
    : null;

  afterAll(async () => {
    await admin?.unsafe(`drop schema if exists ${schema} cascade`);
    await scoped?.end();
    await admin?.end();
  });

  it('crea las tablas que faltan y después no toca nada', async () => {
    await admin!.unsafe(`drop schema if exists ${schema} cascade; create schema ${schema}`);
    expect(await ensureSchema(scoped!)).toBe(true);

    const rows = await admin!.unsafe<{ tablename: string }[]>(
      `select tablename from pg_tables where schemaname = '${schema}' order by tablename`,
    );
    expect(rows.map((r) => r.tablename)).toEqual([...SCHEMA_TABLES].sort());

    expect(await ensureSchema(scoped!)).toBe(false);
    // Dos instancias en paralelo sobre una base vacía no se pisan.
    await admin!.unsafe(`drop schema ${schema} cascade; create schema ${schema}`);
    const both = await Promise.all([ensureSchema(scoped!), ensureSchema(scoped!)]);
    expect(both.some(Boolean)).toBe(true);
    const again = await admin!.unsafe<{ n: number }[]>(
      `select count(*)::int as n from pg_tables where schemaname = '${schema}'`,
    );
    expect(again[0].n).toBe(SCHEMA_TABLES.length);
  });

  it('recalcula los puntajes guardados con otra escala de puntos, una sola vez', async () => {
    await admin!.unsafe(`drop schema if exists ${schema} cascade; create schema ${schema}`);
    await ensureSchema(scoped!);
    expect(await rescoreIfNeeded(scoped!)).toBe(true); // base nueva: anota la escala
    expect(await rescoreIfNeeded(scoped!)).toBe(false);

    // Partidas guardadas con la escala grande (5/15/50/150/400/1000).
    const pid = '00000000-0000-4000-8000-000000000001';
    const [play] = await scoped!.unsafe<{ id: string }[]>(
      `insert into plays (player_id, day, current_index, score) values ($1, '2026-12-18', 3, 1150) returning id`,
      [pid],
    );
    for (const [q, level, points] of [[0, 6, 1000], [1, 4, 150], [2, 0, 0]]) {
      await scoped!.unsafe(
        `insert into play_answers (play_id, q_index, level, points, served_at) values ($1, $2, $3, $4, now())`,
        [play.id, q, level, points],
      );
    }
    await scoped!.unsafe(
      `insert into unlimited_rounds (id, player_id, day, questions, current_index, score, levels)
       values ('00000000-0000-4000-8000-0000000000aa', $1, '2026-12-18', '[]', 3, 1405, '[6, 5, 1]')`,
      [pid],
    );
    await scoped!.unsafe(`update app_meta set value = '5,15,50,150,400,1000' where key = 'points_scale'`);

    expect(await rescoreIfNeeded(scoped!)).toBe(true);
    const pts = (id: number) => LEVELS.find((l) => l.id === id)!.points;
    const answers = await scoped!.unsafe<{ points: number }[]>(`select points from play_answers order by q_index`);
    expect(answers.map((a) => a.points)).toEqual([pts(6), pts(4), 0]);
    const [p] = await scoped!.unsafe<{ score: number }[]>(`select score from plays`);
    expect(p.score).toBe(pts(6) + pts(4));
    const [r] = await scoped!.unsafe<{ score: number }[]>(`select score from unlimited_rounds`);
    expect(r.score).toBe(pts(6) + pts(5) + pts(1));
    const [meta] = await scoped!.unsafe<{ value: string }[]>(`select value from app_meta where key = 'points_scale'`);
    expect(meta.value).toBe(POINTS_SCALE);
    expect(await rescoreIfNeeded(scoped!)).toBe(false);
  });
});
