'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { AccountInfo, MePayload } from '@/lib/api-types';
import { api } from './api';

/**
 * La cuenta del lado del navegador. La sesión de verdad es una cookie httpOnly
 * (el navegador no la puede leer); acá guardamos solo el nombre, para pintar el
 * menú al toque, y lo confirmamos con el servidor una vez por pestaña.
 */
const KEY = 'loraro:account:v1';

export type AccountStatus = 'unknown' | 'disabled' | 'out' | 'in';

interface Snapshot {
  status: AccountStatus;
  account: AccountInfo | null;
}

let current: Snapshot = { status: 'unknown', account: null };
let loaded = false;
let checked: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function loadLocal() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as AccountInfo) : null;
    if (parsed && typeof parsed.username === 'string') current = { status: 'in', account: parsed };
  } catch {
    /* nada guardado */
  }
}

/** Anota la cuenta (o su ausencia) después de entrar, salir o consultar. */
export function setAccount(account: AccountInfo | null, enabled = true) {
  current = { status: !enabled ? 'disabled' : account ? 'in' : 'out', account };
  try {
    if (account) window.localStorage.setItem(KEY, JSON.stringify(account));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* modo privado */
  }
  emit();
}

/** Pregunta al servidor (una vez por pestaña, salvo `force`). */
export function refreshAccount(force = false): Promise<void> {
  if (checked && !force) return checked;
  checked = api<MePayload>('/api/cuenta')
    .then((me) => setAccount(me.account, me.enabled))
    .catch(() => {
      // Sin red: nos quedamos con lo que había.
      checked = null;
    });
  return checked;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function getSnapshot(): Snapshot {
  loadLocal();
  return current;
}

const SERVER: Snapshot = { status: 'unknown', account: null };

/** Estado de la cuenta para los componentes (se confirma con el servidor al montar). */
export function useAccount(): Snapshot {
  const snap = useSyncExternalStore(subscribe, getSnapshot, () => SERVER);
  useEffect(() => {
    void refreshAccount();
  }, []);
  return snap;
}
