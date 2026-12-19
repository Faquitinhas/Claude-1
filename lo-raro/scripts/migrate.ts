/**
 * Crea las tablas en la base (idempotente) y, si cambiaron los puntos por
 * nivel, recalcula los puntajes guardados.
 *
 *   DATABASE_URL=postgres://… npm run db:migrate
 *
 * No hace falta en el uso normal: la app aplica el esquema sola la primera vez
 * que se conecta. Es lo mismo que pegar db/schema.sql en el SQL Editor.
 */
import { applySchema, createSql, rescoreIfNeeded } from '../src/server/store/postgres';

async function main() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    console.error('Falta DATABASE_URL (ver README).');
    process.exit(1);
  }
  const sql = createSql(url);
  try {
    await applySchema(sql);
    const rescored = await rescoreIfNeeded(sql);
    console.log(rescored ? 'Listo: esquema aplicado y puntajes recalculados.' : 'Listo: esquema aplicado.');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('No se pudo migrar:', err.message ?? err);
  process.exit(1);
});
