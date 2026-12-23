// Copia en la nube de Mi diario. Hay un solo diario y se abre con una palabra.
//
//   c/diario.json                         el diario: quién es y su clave, cifrada con la palabra
//   b/<hash>.json                         cuenta de la versión anterior, hasta que se elija la palabra
//   f/<uid>/e/<id>/<mod>-<estado>         cada versión de una entrada (nunca se pisa)
//   f/<uid>/m/<id>/<parte>                foto o audio, en partes
//
// Todo lo que hay en f/ llega cifrado desde el dispositivo: el servidor nunca ve la palabra
// ni la clave del diario, solo valores derivados de ellas.
// estado: 0 visible, 1 en la papelera, 2 borrada para siempre (queda solo la marca).
import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);
const MB = 1024 * 1024;
export const LIMITS = { max: 900 * MB, body: 4 * MB };
const YEAR = 365 * 864e5;
const ID = /^[\w-]{8,64}$/;

class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const need = (ok, status, code) => { if (!ok) throw new Fail(status, code); };
const sha = s => createHash("sha256").update(s).digest("hex");
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const slow = async (v, salt) => (await scrypt(v, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * MB })).toString("hex");
const ONE = "*"; // el único diario; no era un nombre de usuario válido en la versión anterior
const HEX = /^[0-9a-f]{64}$/, WRAP = /^[\w+/=]{60,200}$/;

export function makeHandler(store, secret, limits = LIMITS) {
  const key = createHmac("sha256", secret).update("mi-diario sesiones v1").digest();
  const sign = s => createHmac("sha256", key).update(s).digest("base64url");
  const userPath = u => u === ONE ? "c/diario.json" : `b/${sha(u)}.json`;
  const cache = new Map();   // cuenta leída hace menos de un minuto
  const tries = new Map();   // intentos por IP y por usuario
  let usage = null;          // espacio usado, se recuenta cada hora

  // Leer gasta cupo del almacenamiento. El diario encontrado no cambia más, así que se recuerda; lo demás, un minuto y con tope.
  let reads = { n: 0, until: 0 };
  async function loadUser(u, fresh) {
    const hit = cache.get(u); if (!fresh && hit && (hit.t > Date.now() - 60e3 || (hit.acc && u === ONE))) return hit.acc;
    if (reads.until < Date.now()) reads = { n: 0, until: Date.now() + 3600e3 };
    need(fresh || ++reads.n <= 60, 429, "muchos-intentos");
    const b = await store.get(userPath(u)), acc = b && JSON.parse(b.toString());
    if (cache.size > 500) cache.clear();
    cache.set(u, { t: Date.now(), acc }); return acc;
  }
  // Cuenta de la versión anterior que todavía no eligió su palabra.
  let before;
  const legacy = async () => before ??= (await store.list("b/"))[0]?.path;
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
    // La firma ya es válida: si no coincide con lo recordado, puede ser esta instancia la que está atrasada.
    const fits = a => a && a.uid === s.i && a.tv === s.v; let acc = await loadUser(s.u);
    if (!fits(acc)) acc = await loadUser(s.u, true);
    need(fits(acc), 401, "sin-sesion");
    // El cliente dice de quién es el diario que tiene abierto: así nunca se mezclan dos cuentas.
    const want = req.headers["x-uid"];
    need(!want || want === acc.uid, 409, "otra-cuenta");
    return acc;
  }

  async function room(uid, bytes) {
    if (!usage || usage.t < Date.now() - 3600e3) usage = { t: Date.now(), total: (await store.list("f/")).reduce((n, b) => n + b.size, 0) };
    need(usage.total + bytes <= limits.max, 507, "sin-espacio");
    usage.total += bytes;
  }

  async function body(req) {
    if (Buffer.isBuffer(req.body)) return req.body;
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; need(n <= limits.body, 413, "muy-grande"); parts.push(c); }
    return Buffer.concat(parts);
  }
  const json = async req => { try { const o = JSON.parse(await body(req)); need(o && typeof o === "object", 400, "datos"); return o; } catch (e) { throw e instanceof Fail ? e : new Fail(400, "datos"); } };
  const hexed = v => { need(HEX.test(v), 400, "datos"); return v; };
  const wrapped = v => { need(WRAP.test(v), 400, "datos"); return v; };
  // Además del tope por IP hay uno general: la palabra puede ser corta y no se puede dejar probar sin fin.
  function guess(req) { throttle("i" + ip(req), 15); need((tries.get("mal")?.until || 0) < Date.now() || tries.get("mal").n < 60, 429, "muchos-intentos"); }
  async function check(acc, field, v) { if (HEX.test(v) && same(await slow(v, acc.salt), acc[field])) return; throttle("mal", 1e9); throw new Fail(403, "no-es"); }
  const ip = req => String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "?").split(",")[0];
  const open = acc => ({ uid: acc.uid });

  async function save(acc, res) {
    try { await saveUser(acc, true); } catch (e) { throw e.exists ? new Fail(409, "ya-hay") : e; }
    session(acc, res); return open(acc);
  }

  const routes = {
    // auth sale de la palabra; wp es la clave del diario cifrada con la palabra.
    async "POST load"(req, res) {
      const o = await json(req); guess(req);
      const acc = await loadUser(ONE);
      if (!acc) throw new Fail(404, await legacy() ? "falta-elegir" : "vacio");
      await check(acc, "hash", o.auth); session(acc, res); return { ...open(acc), wp: acc.wp };
    },
    async "POST create"(req, res) {
      const o = await json(req); throttle("s" + ip(req), 10);
      need(!(await loadUser(ONE, true)), 409, "ya-hay"); need(!(await legacy()), 409, "falta-elegir");
      const salt = randomBytes(16).toString("hex");
      return save({ uid: randomBytes(12).toString("hex"), user: ONE, salt, hash: await slow(hexed(o.auth), salt), wp: wrapped(o.wp), tv: 1, created: Date.now() }, res);
    },
    // Paso desde la versión anterior: mismo diario y mismos archivos, ahora con palabra.
    async "POST choose"(req, res) {
      const old = await auth(req), o = await json(req); need(old.user !== ONE, 409, "ya-hay");
      const salt = randomBytes(16).toString("hex");
      const out = await save({ uid: old.uid, user: ONE, salt, hash: await slow(hexed(o.auth), salt), wp: wrapped(o.wp), tv: 1, created: old.created }, res);
      await store.del([userPath(old.user)]).catch(console.error); cache.delete(old.user); before = undefined; return out;
    },
    async "POST oldcode"(req, res) {
      const o = await json(req); guess(req); const path = await legacy(); need(path, 404, "no-es");
      const acc = JSON.parse((await store.get(path)).toString()); await check(acc, "code", o.code); session(acc, res); return { ...open(acc), wc: acc.wc };
    },

    // Qué hay guardado: última versión de cada entrada y tamaño de cada archivo.
    async "GET sync"(req) {
      const acc = await auth(req), e = {}, m = {}; let used = 0;
      for (const b of await store.list(`f/${acc.uid}/`)) {
        used += b.size; const [, , kind, id, last] = b.path.split("/");
        if (kind === "m") { m[id] = (m[id] || 0) + 1; continue; }
        const [mod, st] = last.split("-").map(Number);
        if (!e[id] || e[id][0] < mod) e[id] = [mod, st];
      }
      usage = { t: Date.now(), total: used };
      return { e, m, used, max: limits.max };
    },
    async "PUT entry"(req, res, q) {
      const acc = await auth(req), id = q.get("id"), v = q.get("v"), raw = await body(req);
      need(ID.test(id) && /^[1-9]\d{0,15}-[012]$/.test(v) && raw.length > 28, 400, "datos");
      need(raw.length <= MB, 413, "muy-grande");
      const gone = v.endsWith("-2"), path = `f/${acc.uid}/e/${id}/${v}`;
      if (!gone) await room(acc.uid, raw.length);
      try { await store.put(path, raw, "application/octet-stream", false); } catch (e) { if (!e.exists) throw e; }
      if (gone) {
        const old = [...await store.list(`f/${acc.uid}/e/${id}/`), ...await store.list(`f/${acc.uid}/m/${id}/`)].map(b => b.path).filter(p => p !== path);
        await store.del(old); usage = null;
      }
      return { ok: true };
    },
    async "GET entry"(req, res, q) {
      const acc = await auth(req); need(ID.test(q.get("id")) && /^\d+-[012]$/.test(q.get("v")), 400, "datos");
      const b = await store.get(`f/${acc.uid}/e/${q.get("id")}/${q.get("v")}`); need(b, 404, "no-esta"); return b;
    },
    async "PUT media"(req, res, q) {
      const acc = await auth(req), p = q.get("p"); need(ID.test(q.get("id")) && /^\d{1,3}$/.test(p), 400, "datos");
      const raw = await body(req);
      need(raw.length && sha(raw) === req.headers["x-sha256"], 422, "llego-mal"); // se comprueba antes de guardar
      await room(acc.uid, raw.length);
      await store.put(`f/${acc.uid}/m/${q.get("id")}/${p}`, raw, "application/octet-stream", true); return { ok: true };
    },
    async "GET media"(req, res, q) {
      const acc = await auth(req), p = q.get("p"); need(ID.test(q.get("id")) && /^\d{1,3}$/.test(p), 400, "datos");
      const b = await store.get(`f/${acc.uid}/m/${q.get("id")}/${p}`); need(b, 404, "no-esta");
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
