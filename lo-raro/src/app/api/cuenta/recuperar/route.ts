import type { NextRequest } from 'next/server';
import { recover, type AuthInput } from '@/server/account-service';
import { readJson } from '@/server/http';
import { authRoute } from '@/server/route-helpers';

/** Recuperar la cuenta con el código: contraseña nueva y código nuevo. */
export async function POST(req: NextRequest) {
  return authRoute(req, 'recover', async ({ store, anon, account, ipHash }) =>
    recover(await readJson<AuthInput>(req, 4_000), { store, anonId: anon.id, account, ipHash }),
  );
}
