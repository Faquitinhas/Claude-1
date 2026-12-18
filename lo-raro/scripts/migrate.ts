/**
 * Crea las tablas en la base (idempotente).
 *
 *   DATABASE_URL=postgres://… npm run db:migrate
 *
 * No hace falta en el uso normal: la app aplica el esquema sola la primera vez
 * que se conecta. Es lo mismo que pegar db/schema.sql en el SQL Editor.
 */
import { applySchema, createSql } from '../src/server/store/postgres';

async function main() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    console.error('Falta DATABASE_URL (ver README).');
    process.exit(1);
  }
  const sql = createSql(url);
  try {
    await applySchema(sql);
    console.log('Listo: esquema aplicado.');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('No se pudo migrar:', err.message ?? err);
  process.exit(1);
});
