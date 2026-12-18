import type { NextRequest } from 'next/server';
import type { MePayload } from '@/lib/api-types';
import { accountInfo, accountsEnabled } from '@/server/accounts';
import { playerRoute } from '@/server/route-helpers';

/** ¿Hay sesión abierta? (y si las cuentas están habilitadas). */
export async function GET(req: NextRequest) {
  return playerRoute(
    req,
    'account',
    async ({ account }): Promise<MePayload> => ({
      enabled: accountsEnabled(),
      account: account ? accountInfo(account) : null,
    }),
  );
}
