import type { NextRequest } from 'next/server';
import { usernameKey } from '@/lib/account-rules';
import { accountsEnabled } from '@/server/accounts';
import { HttpError, readJson } from '@/server/http';
import { adminRoute } from '@/server/route-helpers';

/** Cuentas (las últimas, o las que empiezan con ?q=). */
export async function GET(req: NextRequest) {
  const q = usernameKey((req.nextUrl.searchParams.get('q') ?? '').trim()).slice(0, 20);
  return adminRoute(req, async ({ store }) => {
    if (!accountsEnabled()) return { enabled: false, accounts: [] };
    const rows = await store.listAccounts(q, 50);
    return {
      enabled: true,
      accounts: rows.map((r) => ({ ...r, createdAt: r.createdAt.getTime() })),
    };
  });
}

/** Ocultar (o volver a mostrar) una cuenta en los rankings. */
export async function POST(req: NextRequest) {
  return adminRoute(req, async ({ store }) => {
    const body = await readJson<{ id?: unknown; hidden?: unknown }>(req, 2_000);
    if (typeof body.id !== 'string' || typeof body.hidden !== 'boolean') {
      throw new HttpError(400, 'bad_request', 'Falta la cuenta o el estado.');
    }
    const updated = await store.updateAccount(body.id, { hidden: body.hidden });
    if (!updated) throw new HttpError(404, 'not_found', 'No existe esa cuenta.');
    return { ok: true, hidden: updated.hidden };
  });
}
