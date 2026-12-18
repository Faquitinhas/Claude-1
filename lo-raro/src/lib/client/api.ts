/**
 * Cliente de la API para el navegador.
 *
 * Guarda el token anónimo del jugador en localStorage y lo manda en el header
 * `x-lr-player` (además de la cookie httpOnly que pone el servidor). Así, si el
 * navegador borra la cookie, el jugador sigue siendo el mismo.
 */
const TOKEN_KEY = 'loraro:player:v1';
const PLAYER_HEADER = 'x-lr-player';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function readToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string): void {
  try {
    if (readToken() !== token) window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* modo privado: alcanza con la cookie */
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const token = readToken();
  if (token) headers[PLAYER_HEADER] = token;

  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'network', 'Se cortó la conexión con la mina. Revisá internet y probá de nuevo.');
  }

  const data = (await res.json().catch(() => null)) as (T & { player?: string; error?: string; message?: string }) | null;
  if (!res.ok || !data) {
    throw new ApiError(res.status, data?.error ?? 'error', data?.message ?? 'Algo se trancó. Probá de nuevo.');
  }
  if (typeof data.player === 'string') writeToken(data.player);
  return data;
}
