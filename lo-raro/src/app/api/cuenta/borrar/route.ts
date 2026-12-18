import type { NextRequest } from 'next/server';
import { deleteAccount, type AuthInput } from '@/server/account-service';
import { readJson } from '@/server/http';
import { authRoute } from '@/server/route-helpers';

/** Borrar la cuenta (pide la contraseña). */
export async function POST(req: NextRequest) {
  return authRoute(req, 'account', async ({ store, anon, account, ipHash }) =>
    deleteAccount(await readJson<AuthInput>(req, 4_000), { store, anonId: anon.id, account, ipHash }),
  );
}
