import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RATE_LIMITS } from '@/config';
import { checkPassword, checkUsername, cleanRecoveryCode, usernameKey } from '@/lib/account-rules';
import { weekStart } from '@/lib/time';
import {
  changePassword,
  deleteAccount,
  login,
  newCode,
  recover,
  signup,
  type AuthInput,
} from '@/server/account-service';
import { hashSecret, newRecoveryCode, readSession, signSession, verifyRecoveryCode, verifySecret } from '@/server/accounts';
import { HttpError } from '@/server/http';
import { getRanking, rankingRange } from '@/server/ranking';
import { streaksOf } from '@/server/store/ranking-order';
import { MemoryStore } from '@/server/store/memory';
import { applySchema, createSql, PostgresStore } from '@/server/store/postgres';
import type { AccountRow, Store } from '@/server/store/types';

/** Ids estables con forma de UUID. */
function uid(name: string): string {
  const h = createHash('sha1').update(name).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('nombres de usuario', () => {
  it('acepta nombres normales (con tildes, ñ, números y _.-)', () => {
    for (const ok of ['Minero', 'la_flaca', 'Pérez.10', 'ñandú', 'juan-p', 'abc', 'X3x']) {
      expect(checkUsername(ok), ok).toMatchObject({ ok: true });
    }
    expect(checkUsername('  Pérez  ')).toEqual({ ok: true, username: 'Pérez', key: 'perez' });
  });

  it('no se engaña con palabras inocentes que contienen insultos cortos', () => {
    for (const ok of ['computadora', 'pijama', 'Vergara', 'Gilberto', 'calculo', 'ortografia', 'pitufo']) {
      expect(checkUsername(ok), ok).toMatchObject({ ok: true });
    }
  });

  it('rechaza cortos, largos, espacios, símbolos y sin letras', () => {
    for (const bad of ['ab', 'a'.repeat(17), 'con espacio', 'hola!', '_hola', '1234', '', null, 42]) {
      expect(checkUsername(bad).ok, String(bad)).toBe(false);
    }
  });

  it('rechaza insultos, también disfrazados, y nombres reservados', () => {
    for (const bad of ['pelotudo', 'el_puto', 'PUT0', 'culo99', 'p3l0tud0', 'admin', 'Admin_1', 'LoRaro', 'lo.raro', 'capataz']) {
      expect(checkUsername(bad).ok, bad).toBe(false);
    }
  });

  it('la clave es en minúsculas y sin tildes', () => {
    expect(usernameKey('ÑanDÚ')).toBe('nandu');
  });
});

describe('contraseñas y códigos', () => {
  it('pide largo mínimo y no deja las obvias', () => {
    expect(checkPassword('corta').ok).toBe(false);
    expect(checkPassword('12345678').ok).toBe(false);
    expect(checkPassword('aaaaaaaaaa').ok).toBe(false);
    expect(checkPassword('Minero123', 'minero123').ok).toBe(false);
    expect(checkPassword('una frase larga').ok).toBe(true);
  });

  it('scrypt: verifica la buena y no la mala', async () => {
    const h = await hashSecret('una frase larga');
    expect(h).toMatch(/^s1\$/);
    expect(h).not.toContain('una frase');
    expect(await verifySecret('una frase larga', h)).toBe(true);
    expect(await verifySecret('una frase larg', h)).toBe(false);
    expect(await verifySecret('x', 'cualquier-cosa')).toBe(false);
  });

  it('el código de recuperación se acepta con o sin guiones y en minúsculas', async () => {
    const { code, hash } = await newRecoveryCode();
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(await verifyRecoveryCode(code.toLowerCase().replace(/-/g, ' '), hash)).toBe(true);
    expect(await verifyRecoveryCode('AAAA-BBBB-CCCC', hash)).toBe(false);
    expect(await verifyRecoveryCode('corto', hash)).toBe(false);
    expect(cleanRecoveryCode(' ab-cd ')).toBe('ABCD');
  });
});

describe('sesión', () => {
  const id = uid('sesion');
  it('firma, vence y no se puede tocar', () => {
    const now = Date.now();
    const token = signSession(id, 3, now);
    expect(readSession(token, now)).toMatchObject({ id, version: 3 });
    expect(readSession(token, now + 181 * 86_400_000)).toBeNull();
    expect(readSession(token.replace('.3.', '.4.'), now)).toBeNull();
    expect(readSession(token.replace(id, uid('otro')), now)).toBeNull();
    expect(readSession('s1.basura', now)).toBeNull();
    expect(readSession(undefined, now)).toBeNull();
  });
});

describe('rachas', () => {
  it('cuenta la vigente si termina hoy o ayer', () => {
    expect(streaksOf(['2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-03')).toEqual({ current: 3, best: 3, total: 3 });
    expect(streaksOf(['2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-04')).toEqual({ current: 3, best: 3, total: 3 });
    expect(streaksOf(['2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-05')).toEqual({ current: 0, best: 3, total: 3 });
    expect(streaksOf(['2026-12-01', '2026-12-03', '2026-12-04'], '2026-12-04')).toEqual({ current: 2, best: 2, total: 3 });
    expect(streaksOf([], '2026-12-04')).toEqual({ current: 0, best: 0, total: 0 });
  });

  it('las semanas empiezan el lunes', () => {
    expect(weekStart('2026-12-18')).toBe('2026-12-14'); // viernes → lunes
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // domingo
    expect(rankingRange('semana', '2026-12-18')).toEqual({ from: '2026-12-14', to: '2026-12-18' });
  });
});

/* ───────────── contra los dos almacenamientos ───────────── */

const PG_URL = process.env.TEST_DATABASE_URL;
const schema = `lr_acc_${process.pid}`;
const pgAdmin = PG_URL ? createSql(PG_URL) : null;
const pgSql = PG_URL ? createSql(`${PG_URL}${PG_URL.includes('?') ? '&' : '?'}search_path=${schema}`) : null;

beforeAll(async () => {
  if (!pgAdmin || !pgSql) return;
  await pgAdmin.unsafe(`drop schema if exists ${schema} cascade; create schema ${schema}`);
  await applySchema(pgSql);
});
afterAll(async () => {
  await pgAdmin?.unsafe(`drop schema if exists ${schema} cascade`);
  await pgSql?.end();
  await pgAdmin?.end();
});

const backends: [string, () => Promise<Store>][] = [['memoria', async () => new MemoryStore()]];
if (pgSql) {
  backends.push([
    'postgres',
    async () => {
      await pgSql.unsafe(
        'truncate plays, play_answers, question_totals, answer_counts, rejected_answers, custom_days, rate_limits, accounts, unlimited_rounds restart identity cascade',
      );
      return new PostgresStore(pgSql);
    },
  ]);
}

/** Crea una partida y la termina con `score` puntos. */
async function finishPlay(store: Store, playerId: string, day: string, score: number) {
  const play = await store.createPlay(playerId, day, null);
  await store.withPlayLock(play.id, (tx) =>
    tx.recordAnswer(
      {
        qIndex: 0,
        rawAnswer: 'x',
        answerId: null,
        level: 0,
        points: score,
        rarity: null,
        timedOut: false,
        fuzzy: false,
        servedAt: new Date(),
        answeredAt: new Date(),
        normalized: 'x',
      },
      { currentIndex: 7, score, finished: true },
    ),
  );
}

/** Crea una partida ilimitada con `answered` preguntas respondidas y `score` puntos. */
async function playRound(store: Store, playerId: string, day: string, score: number, answered = 7) {
  const r = await store.createRound({
    id: uid(`ronda:${playerId}:${day}:${score}:${Math.random()}`),
    playerId,
    day,
    questions: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    startedAt: new Date(),
  });
  await store.withRoundLock(r.id, (tx) =>
    tx.update({
      currentIndex: answered,
      score,
      levels: Array.from({ length: answered }, () => 1),
      finishedAt: answered >= 7 ? new Date() : null,
    }),
  );
  return r.id;
}

async function makeAccount(store: Store, name: string): Promise<string> {
  const id = uid(`cuenta:${name}`);
  const ok = await store.createAccount({
    id,
    username: name,
    usernameKey: usernameKey(name),
    passwordHash: 'h',
    recoveryHash: 'r',
    pass: {},
    ipHash: null,
  });
  expect(ok).toBe(true);
  return id;
}

describe.each(backends)('cuentas y rankings: %s', (_name, makeStore) => {
  let store: Store;
  beforeEach(async () => {
    store = await makeStore();
  });

  it('crea, busca, actualiza y borra cuentas; el nombre no se repite', async () => {
    const id = await makeAccount(store, 'Pérez');
    expect(
      await store.createAccount({
        id: uid('otra'),
        username: 'perez',
        usernameKey: 'perez',
        passwordHash: 'h',
        recoveryHash: 'r',
        pass: {},
        ipHash: null,
      }),
    ).toBe(false);
    const a = (await store.findAccount('perez'))!;
    expect(a).toMatchObject({ id, username: 'Pérez', sessionVersion: 1, hidden: false, pass: {} });
    expect(await store.getAccount(id)).toMatchObject({ id });
    expect(await store.getAccount('no-es-uuid')).toBeNull();

    const u = (await store.updateAccount(id, {
      passwordHash: 'h2',
      bumpSession: true,
      pass: { ts: 1_700_000_000_000, tx: 'ABC123XYZ', pa: 1_700_000_100_000 },
    }))!;
    expect(u).toMatchObject({ passwordHash: 'h2', recoveryHash: 'r', sessionVersion: 2, hidden: false });
    expect(u.pass).toEqual({ ts: 1_700_000_000_000, tx: 'ABC123XYZ', pa: 1_700_000_100_000 });
    // Sin `pass` en el cambio, el pase queda como estaba.
    const v = (await store.updateAccount(id, { hidden: true }))!;
    expect(v.pass.tx).toBe('ABC123XYZ');
    expect(v.hidden).toBe(true);
    expect((await store.updateAccount(id, { pass: {} }))!.pass).toEqual({});

    await store.deleteAccount(id);
    expect(await store.getAccount(id)).toBeNull();
    expect(await store.findAccount('perez')).toBeNull();
    expect(await store.updateAccount(id, { hidden: false })).toBeNull();
  });

  it('pasa a la cuenta las partidas anónimas, menos las de días que ya jugó', async () => {
    const acc = await makeAccount(store, 'cuenta');
    const anon = uid('anon');
    await finishPlay(store, anon, '2026-12-16', 100);
    await finishPlay(store, anon, '2026-12-17', 200);
    await finishPlay(store, acc, '2026-12-17', 50);
    await store.createPlay(anon, '2026-12-18', null); // en curso: también pasa
    expect(await store.adoptPlays(anon, acc)).toBe(2);
    expect((await store.getPlay(acc, '2026-12-16'))?.score).toBe(100);
    expect((await store.getPlay(acc, '2026-12-17'))?.score).toBe(50);
    expect(await store.getPlay(acc, '2026-12-18')).not.toBeNull();
    expect(await store.getPlay(anon, '2026-12-16')).toBeNull();
    expect((await store.getPlay(anon, '2026-12-17'))?.score).toBe(200);
    expect(await store.adoptPlays(anon, acc)).toBe(0);
  });

  it('rankings del día, la semana, histórico y rachas', async () => {
    const ana = await makeAccount(store, 'ana');
    const beto = await makeAccount(store, 'Beto');
    const caro = await makeAccount(store, 'caro');
    const dani = await makeAccount(store, 'dani');
    const anon = uid('anonimo');
    // Semana del lunes 14 al domingo 20; hoy es el viernes 18.
    await finishPlay(store, ana, '2026-12-10', 900);
    await finishPlay(store, ana, '2026-12-16', 300);
    await finishPlay(store, ana, '2026-12-17', 300);
    await finishPlay(store, ana, '2026-12-18', 400);
    await finishPlay(store, beto, '2026-12-15', 500);
    await finishPlay(store, beto, '2026-12-18', 600);
    await sleep(5);
    await finishPlay(store, caro, '2026-12-18', 600); // empata con Beto, pero terminó después
    await finishPlay(store, caro, '2026-12-17', 100);
    await finishPlay(store, dani, '2026-12-01', 1000);
    await finishPlay(store, anon, '2026-12-18', 9999); // sin cuenta: no entra
    await store.createPlay(dani, '2026-12-18', null); // sin terminar: no entra

    const q = (kind: 'dia' | 'semana' | 'historico' | 'rachas', from: string, me: string | null = null, limit = 50) =>
      store.getRanking({ kind, from, to: '2026-12-18', limit, me });
    const names = (r: Awaited<ReturnType<typeof q>>) => r.rows.map((x) => `${x.rank}:${x.username}:${x.value}`);

    const dia = await q('dia', '2026-12-18');
    expect(names(dia)).toEqual(['1:Beto:600', '1:caro:600', '3:ana:400']);
    expect(dia.total).toBe(3);

    const semana = await q('semana', '2026-12-14');
    expect(names(semana)).toEqual(['1:Beto:1100', '2:ana:1000', '3:caro:700']);
    expect(semana.rows[1]).toMatchObject({ days: 3, best: 400 });

    const historico = await q('historico', '2026-12-01');
    expect(names(historico)).toEqual(['1:ana:1900', '2:Beto:1100', '3:dani:1000', '4:caro:700']);

    const rachas = await q('rachas', '2026-12-18');
    // ana: 16-17-18 (3, la mejor 3) · caro: 17-18 (2) · Beto: 18 (1, mejor 1) · dani: cortada.
    expect(names(rachas)).toEqual(['1:ana:3', '2:caro:2', '3:Beto:1']);
    expect(rachas.rows[0]).toMatchObject({ best: 3, days: 4 });

    // Tu fila aparte cuando no entrás en el top.
    const top1 = await q('historico', '2026-12-01', caro, 1);
    expect(names(top1)).toEqual(['1:ana:1900']);
    expect(top1.me).toMatchObject({ rank: 4, username: 'caro', value: 700 });
    expect(top1.total).toBe(4);
    expect((await q('dia', '2026-12-18', dani)).me).toBeNull();

    // Las cuentas ocultas no aparecen.
    await store.updateAccount(beto, { hidden: true });
    expect(names(await q('dia', '2026-12-18'))).toEqual(['1:caro:600', '2:ana:400']);

    // Sin partidas no hay ranking.
    const empty = await q('dia', '2026-12-19');
    expect(empty).toEqual({ rows: [], me: null, total: 0 });
  });

  it('el modo ilimitado suma en semana e histórico y tiene ranking propio', async () => {
    const ana = await makeAccount(store, 'ana');
    const beto = await makeAccount(store, 'Beto');
    const caro = await makeAccount(store, 'caro');
    const anon = uid('anonimo-ilimitado');
    await finishPlay(store, ana, '2026-12-18', 400);
    await playRound(store, ana, '2026-12-17', 1000);
    await playRound(store, ana, '2026-12-18', 50, 3); // a medias: lo que sumó, cuenta
    await playRound(store, beto, '2026-12-01', 5000);
    await playRound(store, beto, '2026-12-16', 2000);
    await playRound(store, caro, '2026-12-18', 0, 0); // empezada sin responder: no cuenta
    await playRound(store, anon, '2026-12-18', 7000); // sin cuenta: no entra

    const q = (kind: 'dia' | 'semana' | 'historico' | 'rachas' | 'ilimitado', from: string) =>
      store.getRanking({ kind, from, to: '2026-12-18', limit: 50, me: null });
    const names = (r: Awaited<ReturnType<typeof q>>) => r.rows.map((x) => `${x.rank}:${x.username}:${x.value}`);

    // El del día y las rachas son solo de la excavación del día.
    expect(names(await q('dia', '2026-12-18'))).toEqual(['1:ana:400']);
    expect(names(await q('rachas', '2026-12-18'))).toEqual(['1:ana:1']);

    const semana = await q('semana', '2026-12-14');
    expect(names(semana)).toEqual(['1:Beto:2000', '2:ana:1450']);
    expect(semana.rows[0]).toMatchObject({ days: 0, rounds: 1, best: 2000 });
    expect(semana.rows[1]).toMatchObject({ days: 1, rounds: 2, best: 1000 });

    expect(names(await q('historico', '2026-12-01'))).toEqual(['1:Beto:7000', '2:ana:1450']);

    const ilimitado = await q('ilimitado', '2026-12-01');
    expect(names(ilimitado)).toEqual(['1:Beto:5000', '2:ana:1000']);
    expect(ilimitado.rows[0]).toMatchObject({ rounds: 2, best: 7000, days: 0 });
    expect(ilimitado.rows[1]).toMatchObject({ rounds: 2, best: 1050 });

    // Al crear la cuenta, las partidas ilimitadas anónimas pasan a la cuenta.
    expect(await store.roundRecord(caro)).toEqual({ rounds: 0, best: 0 });
    await store.adoptPlays(anon, caro);
    expect(await store.roundRecord(caro)).toEqual({ rounds: 1, best: 7000 });
    expect(names(await q('ilimitado', '2026-12-01'))).toEqual(['1:caro:7000', '2:Beto:5000', '3:ana:1000']);

    // Las cuentas ocultas no aparecen.
    await store.updateAccount(beto, { hidden: true });
    expect(names(await q('semana', '2026-12-14'))).toEqual(['1:caro:7000', '2:ana:1450']);
  });

  it('listado del panel admin', async () => {
    const ana = await makeAccount(store, 'ana');
    await makeAccount(store, 'anibal');
    await makeAccount(store, 'beto');
    await finishPlay(store, ana, '2026-12-17', 300);
    await finishPlay(store, ana, '2026-12-18', 200);
    const rows = await store.listAccounts('an', 10);
    expect(rows.map((r) => r.username).sort()).toEqual(['ana', 'anibal']);
    expect(rows.find((r) => r.username === 'ana')).toMatchObject({ plays: 2, totalScore: 500, lastDay: '2026-12-18', paid: false });
    expect(await store.listAccounts('', 10)).toHaveLength(3);
  });

  describe('flujo de cuenta', () => {
    const anon = uid('navegador');
    const ctx = (account: AccountRow | null = null) => ({ store, anonId: anon, account, ipHash: null });
    async function expectHttp(p: Promise<unknown>, status: number, code?: string) {
      const err = await p.then(
        () => null,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(status);
      if (code) expect((err as HttpError).code).toBe(code);
    }

    it('crear, entrar, recuperar, cambiar contraseña, código nuevo y borrar', async () => {
      await finishPlay(store, anon, '2026-12-17', 250);

      const s = await signup({ username: 'Minera', password: 'una frase larga' }, ctx());
      expect(s.login).toBeDefined();
      expect(s.body.account?.username).toBe('Minera');
      expect(s.body.adopted).toBe(1);
      const code = s.body.recoveryCode!;
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      const id = s.login!.id;
      expect((await store.getPlay(id, '2026-12-17'))?.score).toBe(250);

      await expectHttp(signup({ username: 'minera', password: 'otra frase larga' }, ctx()), 409, 'taken');
      await expectHttp(signup({ username: 'Otro', password: 'una frase larga' }, ctx(s.login!)), 409, 'already_in');
      await expectHttp(signup({ username: 'pelotudo', password: 'una frase larga' }, ctx()), 400, 'bad_username');
      await expectHttp(signup({ username: 'Valido', password: '123' }, ctx()), 400, 'bad_password');

      await expectHttp(login({ username: 'MINERA', password: 'mala clave' }, ctx()), 401, 'bad_login');
      await expectHttp(login({ username: 'nadie', password: 'mala clave' }, ctx()), 401, 'bad_login');
      const l = await login({ username: ' MINERA ', password: 'una frase larga' }, ctx());
      expect(l.login?.id).toBe(id);

      // Recuperar: código viejo sirve una vez, después hay uno nuevo y se cierran las sesiones.
      await expectHttp(recover({ username: 'minera', code: 'AAAA-BBBB-CCCC', newPassword: 'clave nueva 1' }, ctx()), 401);
      const r = await recover({ username: 'minera', code: code.toLowerCase(), newPassword: 'clave nueva 1' }, ctx());
      expect(r.login?.sessionVersion).toBe(2);
      expect(r.body.recoveryCode).not.toBe(code);
      await expectHttp(recover({ username: 'minera', code, newPassword: 'clave nueva 2' }, ctx()), 401);
      await expectHttp(login({ username: 'minera', password: 'una frase larga' }, ctx()), 401);
      let acc = (await login({ username: 'minera', password: 'clave nueva 1' }, ctx())).login!;

      // Cambiar la contraseña pide la actual.
      await expectHttp(changePassword({ password: 'mala', newPassword: 'clave nueva 3' }, ctx(acc)), 401, 'bad_password');
      await expectHttp(changePassword({ password: 'clave nueva 1', newPassword: 'clave nueva 1' }, ctx(acc)), 400);
      await expectHttp(changePassword({ password: 'x', newPassword: 'y' }, ctx(null)), 401, 'logged_out');
      const c = await changePassword({ password: 'clave nueva 1', newPassword: 'clave nueva 3' }, ctx(acc));
      expect(c.renew?.sessionVersion).toBe(3);
      acc = c.renew!;

      const n = await newCode({ password: 'clave nueva 3' }, ctx(acc));
      expect(n.body.recoveryCode).toMatch(/^[A-Z2-9-]{14}$/);
      const again = await recover(
        { username: 'minera', code: n.body.recoveryCode, newPassword: 'clave nueva 4' } as AuthInput,
        ctx(),
      );
      acc = again.login!;

      await expectHttp(deleteAccount({ password: 'clave nueva 3' }, ctx(acc)), 401);
      const d = await deleteAccount({ password: 'clave nueva 4' }, ctx(acc));
      expect(d.deleted).toBe(true);
      expect(await store.findAccount('minera')).toBeNull();
    });

    it('frena a quien prueba contraseñas de una cuenta', async () => {
      await signup({ username: 'blanco', password: 'una frase larga' }, ctx());
      const tries = RATE_LIMITS.loginPerName.limit;
      for (let i = 0; i < tries; i++) {
        await expectHttp(login({ username: 'blanco', password: `mala ${i}` }, ctx()), 401);
      }
      await expectHttp(login({ username: 'blanco', password: 'una frase larga' }, ctx()), 429);
    });

    it('el ranking marca tu fila', async () => {
      const s = await signup({ username: 'yoyo', password: 'una frase larga' }, ctx());
      await finishPlay(store, s.login!.id, '2026-12-18', 120);
      const r = await getRanking(store, { kind: 'dia', account: s.login!, now: new Date('2026-12-18T15:00:00Z') });
      expect(r).toMatchObject({ enabled: true, kind: 'dia', from: '2026-12-18', dayNumber: 1, total: 1 });
      expect(r.rows[0]).toMatchObject({ rank: 1, username: 'yoyo', value: 120, me: true });
      expect(r.me).toMatchObject({ rank: 1, me: true });
      expect(JSON.stringify(r)).not.toContain(s.login!.id);
      await expectHttp(getRanking(store, { kind: 'dia', day: '2027-01-01', account: null, now: new Date('2026-12-18T15:00:00Z') }), 400);
    });
  });
});
