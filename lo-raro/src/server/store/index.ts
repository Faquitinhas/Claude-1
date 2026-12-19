import 'server-only';
import { getMemoryStore } from './memory';
import { createSql, ensureSchema, PostgresStore, rescoreIfNeeded } from './postgres';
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
 * - `postgres`: hay DATABASE_URL (o POSTGRES_URL). Las tablas se crean solas la
 *   primera vez (DATABASE_AUTO_SCHEMA=0 lo apaga).
 * - `memory`: desarrollo sin base, o ALLOW_MEMORY_STORE=1 (pruebas). Se borra al reiniciar.
 * - `cookie`: producción sin base. La partida de cada jugador viaja en una cookie
 *   cifrada (ver play-cookie.ts) y la rareza se cuenta solo en cada instancia.
 */
export type StoreMode = 'postgres' | 'memory' | 'cookie';

export function storeMode(): StoreMode {
  if (databaseUrl()) return 'postgres';
  if (process.env.NODE_ENV !== 'production' || process.env.ALLOW_MEMORY_STORE === '1') return 'memory';
  return 'cookie';
}

/** Devuelve el almacenamiento (Postgres o memoria, ver storeMode). */
export function getStore(): Store {
  if (store) return store;
  const url = databaseUrl();
  if (url) {
    const g = globalThis as unknown as { __loRaroPg?: Store };
    g.__loRaroPg ??= createPostgresStore(url);
    store = g.__loRaroPg;
  } else {
    store = getMemoryStore();
  }
  return store;
}

function createPostgresStore(url: string): Store {
  const sql = createSql(url);
  const pg = new PostgresStore(sql);
  if (process.env.DATABASE_AUTO_SCHEMA === '0') return pg;

  // Antes de la primera consulta de cada instancia, nos aseguramos de que estén
  // las tablas y de que los puntajes guardados usen los puntos por nivel de
  // config.ts. Si falla (base caída), se reintenta en la próxima llamada.
  let ready: Promise<unknown> | null = null;
  const init = () =>
    (ready ??= ensureSchema(sql).then(() => rescoreIfNeeded(sql)).catch((err: unknown) => {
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
