import 'server-only';
import { getMemoryStore } from './memory';
import { createSql, ensureSchema, PostgresStore } from './postgres';
import type { Store } from './types';

let store: Store | undefined;

/**
 * La URL de la base. DATABASE_URL es la nuestra (y la que inyecta Neon desde
 * Vercel); POSTGRES_URL es la que inyecta la integración de Supabase.
 */
export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

/**
 * Devuelve el almacenamiento:
 * - Con DATABASE_URL (o POSTGRES_URL) → Postgres. Las tablas se crean solas la
 *   primera vez (DATABASE_AUTO_SCHEMA=0 lo apaga).
 * - Sin base en desarrollo → memoria (se borra al reiniciar).
 * - Sin base en producción → error, salvo ALLOW_MEMORY_STORE=1 (solo para pruebas).
 */
export function getStore(): Store {
  if (store) return store;
  const url = databaseUrl();
  if (url) {
    const g = globalThis as unknown as { __loRaroPg?: Store };
    g.__loRaroPg ??= createPostgresStore(url);
    store = g.__loRaroPg;
  } else if (process.env.NODE_ENV !== 'production' || process.env.ALLOW_MEMORY_STORE === '1') {
    store = getMemoryStore();
  } else {
    throw new Error('Falta la variable de entorno DATABASE_URL (o conectá una base en Vercel → Storage).');
  }
  return store;
}

function createPostgresStore(url: string): Store {
  const sql = createSql(url);
  const pg = new PostgresStore(sql);
  if (process.env.DATABASE_AUTO_SCHEMA === '0') return pg;

  // Antes de la primera consulta de cada instancia, nos aseguramos de que estén
  // las tablas. Si falla (base caída), se reintenta en la próxima llamada.
  let ready: Promise<unknown> | null = null;
  const init = () =>
    (ready ??= ensureSchema(sql).catch((err: unknown) => {
      ready = null;
      throw err;
    }));

  return new Proxy(pg, {
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function') return value;
      return async (...args: unknown[]) => {
        await init();
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

export type { Store } from './types';
