import type { NextRequest } from 'next/server';
import { changePassword, type AuthInput } from '@/server/account-service';
import { readJson } from '@/server/http';
import { authRoute } from '@/server/route-helpers';

/** Cambiar la contraseña (cierra la sesión en los demás dispositivos). */
export async function POST(req: NextRequest) {
  return authRoute(req, 'account', async ({ store, anon, account, ipHash }) =>
    changePassword(await readJson<AuthInput>(req, 4_000), { store, anonId: anon.id, account, ipHash }),
  );
}
