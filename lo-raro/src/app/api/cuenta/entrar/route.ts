import type { NextRequest } from 'next/server';
import { login, type AuthInput } from '@/server/account-service';
import { readJson } from '@/server/http';
import { authRoute } from '@/server/route-helpers';

/** Entrar con nombre y contraseña. Las partidas anónimas de este navegador pasan a la cuenta. */
export async function POST(req: NextRequest) {
  return authRoute(req, 'login', async ({ store, anon, account, ipHash }) =>
    login(await readJson<AuthInput>(req, 4_000), { store, anonId: anon.id, account, ipHash }),
  );
}
