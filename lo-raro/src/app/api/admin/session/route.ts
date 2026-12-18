import { connection, type NextRequest } from 'next/server';
import { RATE_LIMITS } from '@/config';
import { adminEnabled, checkPassword, clearAdminSession, isAdmin, setAdminSession } from '@/server/admin';
import { clientIp, errorResponse, HttpError, json, readJson } from '@/server/http';
import { enforceRateLimit } from '@/server/ratelimit';
import { hashIp } from '@/server/secret';
import { getStore } from '@/server/store';

/** ¿Está prendido el panel? ¿Hay sesión? */
export async function GET(req: NextRequest) {
  await connection();
  return json({ enabled: adminEnabled(), loggedIn: isAdmin(req) });
}

/** Login con la contraseña de ADMIN_PASSWORD. */
export async function POST(req: NextRequest) {
  await connection();
  try {
    if (!adminEnabled()) {
      throw new HttpError(503, 'admin_disabled', 'El panel está apagado: configurá ADMIN_PASSWORD (8+ caracteres).');
    }
    const store = getStore();
    await enforceRateLimit(store, `adminlogin:ip:${hashIp(clientIp(req))}`, RATE_LIMITS.adminLogin);
    const body = await readJson<{ password?: unknown }>(req, 1_000);
    if (!checkPassword(body.password)) throw new HttpError(401, 'bad_password', 'Contraseña incorrecta.');
    return setAdminSession(json({ ok: true }));
  } catch (err) {
    return errorResponse(err);
  }
}

/** Logout. */
export async function DELETE() {
  await connection();
  return clearAdminSession(json({ ok: true }));
}
