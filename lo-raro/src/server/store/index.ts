import 'server-only';
import { getMemoryStore } from './memory';
import { createSql, PostgresStore } from './postgres';
import type { Store } from './types';

let store: Store | undefined;

/**
 * Devuelve el almacenamiento:
 * - Con DATABASE_URL → Postgres (Supabase).
 * - Sin DATABASE_URL en desarrollo → memoria (se borra al reiniciar).
 * - Sin DATABASE_URL en producción → error, salvo ALLOW_MEMORY_STORE=1 (solo para pruebas).
 */
export function getStore(): Store {
  if (store) return store;
  const url = process.env.DATABASE_URL;
  if (url) {
    const g = globalThis as unknown as { __loRaroPg?: PostgresStore };
    g.__loRaroPg ??= new PostgresStore(createSql(url));
    store = g.__loRaroPg;
  } else if (process.env.NODE_ENV !== 'production' || process.env.ALLOW_MEMORY_STORE === '1') {
    store = getMemoryStore();
  } else {
    throw new Error('Falta la variable de entorno DATABASE_URL.');
  }
  return store;
}

export type { Store } from './types';
