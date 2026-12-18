import 'server-only';
import { randomUUID } from 'node:crypto';
import { RATE_LIMITS } from '@/config';
import { checkPassword, checkUsername, usernameKey } from '@/lib/account-rules';
import type { AuthPayload } from '@/lib/api-types';
import { accountInfo, burnTime, hashSecret, newRecoveryCode, verifyRecoveryCode, verifySecret } from './accounts';
import { HttpError } from './http';
import { enforceRateLimit } from './ratelimit';
import type { AuthResult } from './route-helpers';
import type { Store } from './store';
import type { AccountRow } from './store/types';

/**
 * Lo que hace cada botón de la cuenta. Las rutas de /api/cuenta solo leen el
 * cuerpo y llaman a estas funciones (así se prueban sin servidor).
 */
export interface AuthInput {
  username?: unknown;
  password?: unknown;
  newPassword?: unknown;
  code?: unknown;
}

interface Ctx {
  store: Store;
  /** Jugador anónimo de este navegador (sus partidas pasan a la cuenta). */
  anonId: string;
  /** Cuenta con la sesión abierta, si hay. */
  account: AccountRow | null;
  ipHash: string | null;
}

type Result = AuthResult<AuthPayload>;

const str = (v: unknown) => (typeof v === 'string' ? v : '');

function mustBeOut(account: AccountRow | null) {
  if (account) {
    throw new HttpError(409, 'already_in', `Ya entraste como ${account.username}. Salí primero para usar otra cuenta.`);
  }
}

function mustBeIn(account: AccountRow | null): AccountRow {
  if (!account) throw new HttpError(401, 'logged_out', 'Tu sesión se cerró. Entrá de nuevo.');
  return account;
}

function bad(code: string, message: string): never {
  throw new HttpError(400, code, message);
}

export async function signup(input: AuthInput, ctx: Ctx): Promise<Result> {
  mustBeOut(ctx.account);
  const name = checkUsername(input.username);
  if (!name.ok) bad('bad_username', name.message);
  const password = str(input.password);
  const pw = checkPassword(password, name.username);
  if (!pw.ok) bad('bad_password', pw.message);

  const [passwordHash, recovery] = await Promise.all([hashSecret(password), newRecoveryCode()]);
  const id = randomUUID();
  const created = await ctx.store.createAccount({
    id,
    username: name.username,
    usernameKey: name.key,
    passwordHash,
    recoveryHash: recovery.hash,
    pass: {},
    ipHash: ctx.ipHash,
  });
  if (!created) throw new HttpError(409, 'taken', 'Ese nombre ya lo tiene otro minero. Probá con otro.');
  const adopted = await ctx.store.adoptPlays(ctx.anonId, id);
  const account = (await ctx.store.getAccount(id))!;
  return { body: { account: accountInfo(account), recoveryCode: recovery.code, adopted }, login: account };
}

const BAD_LOGIN = 'El nombre o la contraseña no coinciden.';

export async function login(input: AuthInput, ctx: Ctx): Promise<Result> {
  mustBeOut(ctx.account);
  const key = usernameKey(str(input.username).trim()).slice(0, 40);
  const password = str(input.password).slice(0, 200);
  if (!key || !password) bad('missing', 'Poné tu nombre y tu contraseña.');
  await enforceRateLimit(ctx.store, `loginPerName:${key}`, RATE_LIMITS.loginPerName);
  const account = await ctx.store.findAccount(key);
  if (!account) {
    await burnTime(password);
    throw new HttpError(401, 'bad_login', BAD_LOGIN);
  }
  if (!(await verifySecret(password, account.passwordHash))) throw new HttpError(401, 'bad_login', BAD_LOGIN);
  const adopted = await ctx.store.adoptPlays(ctx.anonId, account.id);
  return { body: { account: accountInfo(account), adopted }, login: account };
}

export async function recover(input: AuthInput, ctx: Ctx): Promise<Result> {
  mustBeOut(ctx.account);
  const key = usernameKey(str(input.username).trim()).slice(0, 40);
  if (!key || !str(input.code)) bad('missing', 'Poné tu nombre y el código de recuperación.');
  await enforceRateLimit(ctx.store, `recoverPerName:${key}`, RATE_LIMITS.recoverPerName);
  const account = await ctx.store.findAccount(key);
  const ok = account ? await verifyRecoveryCode(input.code, account.recoveryHash) : (await burnTime('x'), false);
  if (!account || !ok) throw new HttpError(401, 'bad_code', 'El nombre o el código no coinciden.');
  const password = str(input.newPassword);
  const pw = checkPassword(password, account.username);
  if (!pw.ok) bad('bad_password', pw.message);

  const [passwordHash, recovery] = await Promise.all([hashSecret(password), newRecoveryCode()]);
  const updated = await ctx.store.updateAccount(account.id, {
    passwordHash,
    recoveryHash: recovery.hash,
    bumpSession: true,
  });
  if (!updated) throw new HttpError(404, 'gone', 'Esa cuenta ya no existe.');
  const adopted = await ctx.store.adoptPlays(ctx.anonId, updated.id);
  return { body: { account: accountInfo(updated), recoveryCode: recovery.code, adopted }, login: updated };
}

/** Pide la contraseña actual (y cuenta los intentos como si fuera un login). */
async function confirmPassword(account: AccountRow, input: AuthInput, store: Store): Promise<void> {
  await enforceRateLimit(store, `loginPerName:${account.usernameKey}`, RATE_LIMITS.loginPerName);
  const password = str(input.password).slice(0, 200);
  if (!password || !(await verifySecret(password, account.passwordHash))) {
    throw new HttpError(401, 'bad_password', 'La contraseña actual no es esa.');
  }
}

export async function changePassword(input: AuthInput, ctx: Ctx): Promise<Result> {
  const account = mustBeIn(ctx.account);
  await confirmPassword(account, input, ctx.store);
  const password = str(input.newPassword);
  const pw = checkPassword(password, account.username);
  if (!pw.ok) bad('bad_new_password', pw.message);
  if (await verifySecret(password, account.passwordHash)) bad('same_password', 'Es la misma contraseña de antes.');
  const updated = await ctx.store.updateAccount(account.id, {
    passwordHash: await hashSecret(password),
    bumpSession: true,
  });
  if (!updated) throw new HttpError(404, 'gone', 'Esa cuenta ya no existe.');
  return { body: { account: accountInfo(updated) }, renew: updated };
}

export async function newCode(input: AuthInput, ctx: Ctx): Promise<Result> {
  const account = mustBeIn(ctx.account);
  await confirmPassword(account, input, ctx.store);
  const recovery = await newRecoveryCode();
  const updated = await ctx.store.updateAccount(account.id, { recoveryHash: recovery.hash });
  if (!updated) throw new HttpError(404, 'gone', 'Esa cuenta ya no existe.');
  return { body: { account: accountInfo(updated), recoveryCode: recovery.code } };
}

export async function deleteAccount(input: AuthInput, ctx: Ctx): Promise<Result> {
  const account = mustBeIn(ctx.account);
  await confirmPassword(account, input, ctx.store);
  await ctx.store.deleteAccount(account.id);
  return { body: { account: null }, deleted: true };
}

export async function logout(): Promise<Result> {
  return { body: { account: null }, logout: true };
}
