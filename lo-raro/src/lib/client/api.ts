/**
 * Cliente de la API para el navegador.
 *
 * Guarda el token anónimo del jugador en localStorage y lo manda en el header
 * `x-lr-player` (además de la cookie httpOnly que pone el servidor). Así, si el
 * navegador borra la cookie, el jugador sigue siendo el mismo.
 */
const TOKEN_KEY = 'loraro:player:v1';
const PLAYER_HEADER = 'x-lr-player';
/** Pase del modo ilimitado (prueba / pago), firmado por el servidor. */
const PASS_KEY = 'loraro:pass:v1';
const PASS_HEADER = 'x-lr-pro';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    // Vacío = borrar (así el servidor saca el pase al cerrar la sesión).
    if (value === '') window.localStorage.removeItem(key);
    else if (read(key) !== value) window.localStorage.setItem(key, value);
  } catch {
    /* modo privado: alcanza con la cookie */
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const token = read(TOKEN_KEY);
  if (token) headers[PLAYER_HEADER] = token;
  const pass = read(PASS_KEY);
  if (pass) headers[PASS_HEADER] = pass;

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

  const data = (await res.json().catch(() => null)) as
    | (T & { player?: string; proPass?: string | null; error?: string; message?: string })
    | null;
  if (!res.ok || !data) {
    throw new ApiError(res.status, data?.error ?? 'error', data?.message ?? 'Algo se trancó. Probá de nuevo.');
  }
  if (typeof data.player === 'string') write(TOKEN_KEY, data.player);
  if (typeof data.proPass === 'string') write(PASS_KEY, data.proPass);
  return data;
}
