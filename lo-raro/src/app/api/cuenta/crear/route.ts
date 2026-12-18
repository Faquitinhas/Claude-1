import type { NextRequest } from 'next/server';
import { signup, type AuthInput } from '@/server/account-service';
import { readJson } from '@/server/http';
import { authRoute } from '@/server/route-helpers';

/** Crear cuenta: nombre + contraseña. Devuelve el código de recuperación (una sola vez). */
export async function POST(req: NextRequest) {
  return authRoute(req, 'signup', async ({ store, anon, account, ipHash }) =>
    signup(await readJson<AuthInput>(req, 4_000), { store, anonId: anon.id, account, ipHash }),
  );
}
