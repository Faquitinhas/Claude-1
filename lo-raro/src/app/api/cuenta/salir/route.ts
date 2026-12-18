import type { NextRequest } from 'next/server';
import { logout } from '@/server/account-service';
import { authRoute } from '@/server/route-helpers';

/** Cerrar la sesión en este navegador. */
export async function POST(req: NextRequest) {
  return authRoute(req, 'account', () => logout());
}
