// Cuentas y copia en la nube de Mi diario.
//
//   a/<hash del usuario>.json                  cuenta
//   d/<uid>/e/<id>/<mod>-<estado>.json         cada versión de una entrada (nunca se pisa)
//   d/<uid>/m/<id>/<parte>                     foto o audio, en partes
//
// estado: 0 visible, 1 en la papelera, 2 borrada para siempre (queda solo la marca).
import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);
const MB = 1024 * 1024;
export const LIMITS = { accounts: 20, perUser: 400 * MB, total: 900 * MB, body: 4 * MB };
const YEAR = 365 * 864e5;
const ID = /^[\w-]{8,64}$/;

class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const need = (ok, status, code) => { if (!ok) throw new Fail(status, code); };
const sha = s => createHash("sha256").update(s).digest("hex");
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const hashPass = async (pass, salt) => (await scrypt(pass.normalize("NFKC"), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * MB })).toString("hex");
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 símbolos, sin I, O, 0 ni 1
const newCode = () => [...randomBytes(20)].map(b => ABC[b % 32]).join("").replace(/(.{5})(?=.)/g, "$1-");
const plainCode = c => String(c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function makeHandler(store, secret, limits = LIMITS) {
  const key = createHmac("sha256", secret).update("mi-diario sesiones v1").digest();
  const sign = s => createHmac("sha256", key).update(s).digest("base64url");
  const userPath = u => `a/${sha(u)}.json`;
  const cache = new Map();   // cuenta leída hace menos de un minuto
  const tries = new Map();   // intentos por IP y por usuario
  let usage = null;          // espacio usado, se recuenta cada hora

  const loadUser = async u => { const b = await store.get(userPath(u)); return b && JSON.parse(b.toString()); };
  const saveUser = async (acc, fresh) => { await store.put(userPath(acc.user), JSON.stringify(acc), "application/json", !fresh); cache.delete(acc.user); };

  function throttle(k, max) {
    const now = Date.now();
    if (tries.size > 5000) tries.clear();
    const t = tries.get(k);
    if (!t || t.until < now) { tries.set(k, { n: 1, until: now + 15 * 60e3 }); return; }
    need(++t.n <= max, 429, "muchos-intentos");
  }

  function session(acc, res) {
    const body = Buffer.from(JSON.stringify({ u: acc.user, i: acc.uid, v: acc.tv, x: Date.now() + YEAR })).toString("base64url");
    res.setHeader("set-cookie", `__Host-diario=${body}.${sign(body)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${YEAR / 1000}`);
  }
  async function auth(req) {
    const c = /(?:^|;\s*)__Host-diario=([\w-]+)\.([\w-]+)/.exec(req.headers.cookie || "");
    need(c && same(sign(c[1]), c[2]), 401, "sin-sesion");
    const s = JSON.parse(Buffer.from(c[1], "base64url"));
    need(s.x > Date.now(), 401, "sin-sesion");
    let hit = cache.get(s.u);
    if (!hit || hit.t < Date.now() - 60e3) {
      if (cache.size > 500) cache.clear();
      cache.set(s.u, hit = { t: Date.now(), acc: await loadUser(s.u) });
    }
    need(hit.acc && hit.acc.uid === s.i && hit.acc.tv === s.v, 401, "sin-sesion");
    // El cliente dice de quién es el diario que tiene abierto: así nunca se mezclan dos cuentas.
    const want = req.headers["x-uid"];
    need(!want || want === hit.acc.uid, 409, "otra-cuenta");
    return hit.acc;
  }

  async function room(uid, bytes) {
    if (!usage || usage.t < Date.now() - 3600e3) {
      const u = { t: Date.now(), total: 0, by: new Map() };
      for (const b of await store.list("d/")) { const id = b.path.split("/")[1]; u.total += b.size; u.by.set(id, (u.by.get(id) || 0) + b.size); }
      usage = u;
    }
    const mine = usage.by.get(uid) || 0;
    need(mine + bytes <= limits.perUser && usage.total + bytes <= limits.total, 507, "sin-espacio");
    usage.by.set(uid, mine + bytes); usage.total += bytes;
  }

  async function body(req) {
    if (Buffer.isBuffer(req.body)) return req.body;
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; need(n <= limits.body, 413, "muy-grande"); parts.push(c); }
    return Buffer.concat(parts);
  }
  const json = async req => { try { const o = JSON.parse(await body(req)); need(o && typeof o === "object", 400, "datos"); return o; } catch (e) { throw e instanceof Fail ? e : new Fail(400, "datos"); } };
  const cleanUser = u => { u = String(u ?? "").trim().toLowerCase(); need(/^[a-z0-9._@+-]{3,60}$/.test(u), 400, "usuario-invalido"); return u; };
  const cleanPass = p => { need(typeof p === "string" && p.length >= 8 && p.length <= 200, 400, "clave-corta"); return p; };
  const ip = req => String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "?").split(",")[0];
  const open = acc => ({ uid: acc.uid, user: acc.user });

  const routes = {
    async "POST signup"(req, res) {
      const o = await json(req), user = cleanUser(o.user), pass = cleanPass(o.pass);
      throttle("s" + ip(req), 5);
      need(!(await loadUser(user)), 409, "usuario-existe");
      need((await store.list("a/")).length < limits.accounts, 403, "sin-cupo");
      const salt = randomBytes(16).toString("hex"), code = newCode();
      const acc = { uid: randomBytes(12).toString("hex"), user, salt, hash: await hashPass(pass, salt), code: sha(plainCode(code)), tv: 1, created: Date.now() };
      try { await saveUser(acc, true); } catch (e) { throw e.exists ? new Fail(409, "usuario-existe") : e; }
      session(acc, res); return { ...open(acc), code };
    },
    async "POST login"(req, res) {
      const o = await json(req), user = cleanUser(o.user);
      throttle("i" + ip(req), 20); throttle("u" + user, 10);
      const acc = await loadUser(user);
      const h = await hashPass(String(o.pass ?? "").slice(0, 200), acc?.salt || "00");
      need(acc && same(h, acc.hash), 403, "datos-incorrectos");
      tries.delete("u" + user); session(acc, res); return open(acc);
    },
    async "POST reset"(req, res) {
      const o = await json(req), user = cleanUser(o.user), pass = cleanPass(o.pass);
      throttle("i" + ip(req), 20); throttle("r" + user, 10);
      const acc = await loadUser(user);
      need(acc && same(sha(plainCode(o.code)), acc.code), 403, "codigo-incorrecto");
      const code = newCode(); acc.salt = randomBytes(16).toString("hex"); acc.hash = await hashPass(pass, acc.salt); acc.code = sha(plainCode(code)); acc.tv++;
      await saveUser(acc); session(acc, res); return { ...open(acc), code };
    },
    async "POST newcode"(req) {
      const acc = { ...await auth(req) }, o = await json(req);
      throttle("u" + acc.user, 10);
      need(same(await hashPass(String(o.pass ?? "").slice(0, 200), acc.salt), acc.hash), 403, "datos-incorrectos");
      const code = newCode(); acc.code = sha(plainCode(code)); await saveUser(acc); return { code };
    },
    async "POST logout"(req, res) { res.setHeader("set-cookie", "__Host-diario=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"); return {}; },
    async "POST remove"(req, res) {
      const acc = await auth(req), o = await json(req);
      throttle("u" + acc.user, 10);
      need(same(await hashPass(String(o.pass ?? "").slice(0, 200), acc.salt), acc.hash), 403, "datos-incorrectos");
      await store.del((await store.list(`d/${acc.uid}/`)).map(b => b.path));
      await store.del([userPath(acc.user)]); cache.delete(acc.user); usage = null;
      return routes["POST logout"](req, res);
    },
    async "GET me"(req) { return open(await auth(req)); },

    // Qué hay guardado: última versión de cada entrada y tamaño de cada archivo.
    async "GET sync"(req) {
      const acc = await auth(req), e = {}, m = {}; let used = 0;
      for (const b of await store.list(`d/${acc.uid}/`)) {
        used += b.size; const [, , kind, id, last] = b.path.split("/");
        if (kind === "m") { m[id] = (m[id] || 0) + 1; continue; }
        const [mod, st] = last.replace(".json", "").split("-").map(Number);
        if (!e[id] || e[id][0] < mod) e[id] = [mod, st];
      }
      return { e, m, used, max: limits.perUser };
    },
    async "PUT entry"(req) {
      const acc = await auth(req), raw = await body(req); let o; try { o = JSON.parse(raw); } catch { throw new Fail(400, "datos"); }
      need(o && ID.test(o.id) && Number.isSafeInteger(o.mod) && o.mod > 0 && [0, 1, 2].includes(o.del), 400, "datos");
      need(raw.length <= MB, 413, "muy-grande");
      if (o.del !== 2) await room(acc.uid, raw.length);
      const path = `d/${acc.uid}/e/${o.id}/${o.mod}-${o.del}.json`;
      try { await store.put(path, raw, "application/json", false); } catch (e) { if (!e.exists) throw e; }
      if (o.del === 2) {
        const old = [...await store.list(`d/${acc.uid}/e/${o.id}/`), ...await store.list(`d/${acc.uid}/m/${o.id}/`)].map(b => b.path).filter(p => p !== path);
        await store.del(old); usage = null;
      }
      return { ok: true };
    },
    async "GET entry"(req, res, q) {
      const acc = await auth(req); need(ID.test(q.get("id")) && /^\d+-[012]$/.test(q.get("v")), 400, "datos");
      const b = await store.get(`d/${acc.uid}/e/${q.get("id")}/${q.get("v")}.json`); need(b, 404, "no-esta"); return b;
    },
    async "PUT media"(req, res, q) {
      const acc = await auth(req), p = q.get("p"); need(ID.test(q.get("id")) && /^\d{1,3}$/.test(p), 400, "datos");
      const raw = await body(req);
      need(raw.length && sha(raw) === req.headers["x-sha256"], 422, "llego-mal"); // se comprueba antes de guardar
      await room(acc.uid, raw.length);
      await store.put(`d/${acc.uid}/m/${q.get("id")}/${p}`, raw, "application/octet-stream", true); return { ok: true };
    },
    async "GET media"(req, res, q) {
      const acc = await auth(req), p = q.get("p"); need(ID.test(q.get("id")) && /^\d{1,3}$/.test(p), 400, "datos");
      const b = await store.get(`d/${acc.uid}/m/${q.get("id")}/${p}`); need(b, 404, "no-esta");
      res.setHeader("x-sha256", sha(b)); return b;
    },
  };

  return async (req, res) => {
    res.setHeader("cache-control", "no-store"); res.setHeader("x-content-type-options", "nosniff");
    let out;
    try {
      const q = new URL(req.url, "http://x").searchParams, fn = Object.hasOwn(routes, `${req.method} ${q.get("a")}`) && routes[`${req.method} ${q.get("a")}`];
      need(fn, 404, "no-existe");
      need(req.method === "GET" || req.headers["x-diario"] === "1", 403, "origen");
      out = await fn(req, res, q);
    } catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      res.statusCode = e.status && e instanceof Fail ? e.status : 503; out = { error: e instanceof Fail ? e.code : "servidor" };
    }
    const raw = Buffer.isBuffer(out);
    res.setHeader("content-type", raw ? "application/octet-stream" : "application/json");
    res.end(raw ? out : JSON.stringify(out));
  };
}
