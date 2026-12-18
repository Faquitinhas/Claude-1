import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? '0.0.0.0';
}

export function json<T>(data: T, init?: ResponseInit): NextResponse<T> {
  const res = NextResponse.json(data, init);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    const res = json({ error: err.code, message: err.message }, { status: err.status });
    for (const [k, v] of Object.entries(err.headers ?? {})) res.headers.set(k, v);
    return res;
  }
  console.error('[api] error inesperado', err);
  return json({ error: 'server_error', message: 'Se nos derrumbó un túnel. Probá de nuevo.' }, { status: 500 });
}

/** Lee el cuerpo JSON con un tope de tamaño. */
export async function readJson<T = Record<string, unknown>>(req: NextRequest, maxBytes = 64_000): Promise<T> {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, 'too_large', 'El pedido es demasiado grande.');
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, 'bad_json', 'JSON inválido.');
  }
}
