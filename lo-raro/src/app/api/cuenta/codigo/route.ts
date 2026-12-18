import type { NextRequest } from 'next/server';
import { newCode, type AuthInput } from '@/server/account-service';
import { readJson } from '@/server/http';
import { authRoute } from '@/server/route-helpers';

/** Código de recuperación nuevo (el anterior deja de servir). */
export async function POST(req: NextRequest) {
  return authRoute(req, 'account', async ({ store, anon, account, ipHash }) =>
    newCode(await readJson<AuthInput>(req, 4_000), { store, anonId: anon.id, account, ipHash }),
  );
}
