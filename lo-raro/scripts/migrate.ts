/**
 * Crea las tablas en la base (idempotente).
 *
 *   DATABASE_URL=postgres://… npm run db:migrate
 *
 * Es lo mismo que pegar db/schema.sql en el SQL Editor de Supabase.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createSql } from '../src/server/store/postgres';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Falta DATABASE_URL (ver README).');
    process.exit(1);
  }
  const schema = fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
  const sql = createSql(url);
  try {
    await sql.unsafe(schema);
    console.log('Listo: esquema aplicado.');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('No se pudo migrar:', err.message ?? err);
  process.exit(1);
});
