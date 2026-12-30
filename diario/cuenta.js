"use strict";
/* Copia en la nube, que se abre con una palabra. El dispositivo guarda siempre todo; la nube es una segunda copia.
   Cada entrada lleva: mod (última modificación), del (0 visible, 1 papelera),
   up (el mod que la nube confirmó) y mup (partes del archivo que la nube confirmó). */
const PART = 3.5 * 1024 * 1024;
const LS = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let owner = LS.get("mi-diario-cuenta");
if (owner && !owner.key) { owner = null; LS.set("mi-diario-cuenta", null); } // cuenta de la primera versión, sin cifrar: lo del dispositivo se sube de nuevo con la palabra
let why = ""; // qué falló al subir, si no fue la conexión
let prog = ""; // avance del video que se está subiendo
let cloud = owner ? "wait" : "none", busy = null, again = false, timer, wait = 15e3, lastPull = 0;
// cloud: none | wait | sync | ok | offline | expired | full | other

const ERR = {
  "no-es": "Esa no es la palabra. Probá de nuevo.",
  "muchos-intentos": "Hubo demasiados intentos. Esperá 15 minutos y probá de nuevo.", "sin-sesion": "Tocá Cargar de nuevo.", red: "No hay conexión. Probá de nuevo en un rato.",
};
const say = e => ERR[e.code] || "El servidor no respondió bien. Probá de nuevo en un rato.";

async function api(method, a, { q = "", body, headers = {}, raw } = {}) {
  let r;
  try {
    r = await fetch(`/api?a=${a}${q}`, { method, body, headers: { "x-diario": "1", ...(owner && !["load", "create"].includes(a) ? { "x-uid": owner.uid } : {}), ...headers }, signal: AbortSignal.timeout(a === "media" ? 240e3 : 60e3) });
    if (r.ok) return raw ? { bytes: await r.arrayBuffer(), sha: r.headers.get("x-sha256") } : await r.json();
  } catch (e) { throw Object.assign(Error("red"), { code: "red" }); }
  const o = await r.json().catch(() => ({}));
  throw Object.assign(Error(o.error || r.status), { code: o.error || "servidor", status: r.status });
}
const hex = async b => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map(x => x.toString(16).padStart(2, "0")).join("");
const pending = () => all.filter(e => e.up !== e.mod).length;

/* ---------- Cifrado: AES-GCM de 256 bits, en el dispositivo ----------
   La clave del diario es al azar y no sale nunca sin cifrar. A la nube va cifrada con la palabra. */
const enc = new TextEncoder(), b64 = u => btoa(String.fromCharCode(...u)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const toHex = u => [...u].map(x => x.toString(16).padStart(2, "0")).join("");
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const aes = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
async function seal(k, data, tag) { const iv = rnd(12), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(tag) }, k, data)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o; }
const unseal = async (k, data, tag) => { const u = new Uint8Array(data); return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12), additionalData: enc.encode(tag) }, k, u.subarray(12)); };
let dk = null; const diaryKey = () => dk ??= aes(unb64(owner.key));
async function fromWord(word) {
  const k = await crypto.subtle.importKey("raw", enc.encode(word), "PBKDF2", false, ["deriveBits"]);
  const u = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: enc.encode("mi-diario|palabra") }, k, 512));
  return { auth: toHex(u.subarray(0, 32)), kek: await aes(u.subarray(32)) };
}
const wrap = async (raw, kek) => b64(await seal(kek, raw, "clave")), unwrap = async (w, kek) => new Uint8Array(await unseal(kek, unb64(w), "clave"));

/* ---------- Cupo mensual ----------
   El plan gratis corta el acceso 30 días si se pasan 2000 operaciones por mes. Acá se frena antes y se sigue solo. */
const MONTH = 1500;
const opsLeft = () => { const o = LS.get("mi-diario-ops") || {}, from = key(new Date(Date.now() - 31 * 864e5)); return MONTH - Object.entries(o).reduce((n, [d, c]) => n + (d > from ? c : 0), 0); };
function spend() {
  if (opsLeft() <= 0) throw Object.assign(Error("mes"), { status: 507, code: "mes" });
  const o = LS.get("mi-diario-ops") || {}, d = key(new Date()), from = key(new Date(Date.now() - 31 * 864e5));
  o[d] = (o[d] || 0) + 1; LS.set("mi-diario-ops", Object.fromEntries(Object.entries(o).filter(([x]) => x > from)));
}

/* ---------- Subir y bajar ---------- */
const mark = (id, more) => { const c = all.find(x => x.id === id); if (!c) return; Object.assign(c, more); return store(c); };

async function pushOne(e) {
  const mod = e.mod; let n = e.mup || 0;
  if (e.del === 2) return mark(e.id, { up: mod }); // borrado definitivo de una versión anterior: queda solo acá
  if (e.type !== "text" && e.del !== 2 && !n) {
    const b = await read("media", e.id); if (!b) throw Error("falta el archivo"); // sin archivo no se confirma nada
    const u = LS.get("mi-diario-uso"); if (u && u.used + b.size > u.max) throw Object.assign(Error("sin-espacio"), { status: 507, code: "sin-espacio" });
    e.mime = b.type; n = Math.ceil(b.size / PART);
    // Un archivo grande sigue desde la última parte confirmada.
    try { for (let i = Math.min(e.mnext || 0, n); i < n; i++) { if (n > 1) { prog = ` ${Math.round(i / n * 100)}%`; drawCloud(); } const p = await seal(await diaryKey(), await b.slice(i * PART, (i + 1) * PART).arrayBuffer(), `m|${e.id}|${i}`); spend(); await api("PUT", "media", { q: `&id=${e.id}&p=${i}`, body: p, headers: { "x-sha256": await hex(p) } }); if (n > 1) await mark(e.id, { mnext: i + 1 }); } } finally { prog = ""; }
    await mark(e.id, { mup: n, mime: b.type });
  }
  const o = { id: e.id, type: e.type, date: e.date, created: e.created, text: e.text, mod, del: e.del || 0 };
  if (e.dur) o.dur = e.dur; if (n) Object.assign(o, { parts: n, mime: e.mime });
  if (e.thumb) { if (typeof e.thumb !== "string") throw Error("miniatura"); o.thumb = e.thumb; }
  const sealed = await seal(await diaryKey(), enc.encode(JSON.stringify(o)), `e|${o.id}|${mod}-${o.del}`);
  spend(); await api("PUT", "entry", { q: `&id=${o.id}&v=${mod}-${o.del}`, body: sealed });
  await mark(e.id, { up: mod });
}
/* Sube todo lo pendiente. Si una entrada es rechazada sigue con las demás y devuelve el primer rechazo. */
const RANK = { text: 0, voice: 1, photo: 1, video: 2 };
async function push() {
  let bad = null;
  for (const id of all.filter(e => e.up !== e.mod).sort((a, b) => RANK[a.type] - RANK[b.type]).map(e => e.id)) { // primero lo liviano
    const e = all.find(x => x.id === id); if (!e) continue;
    try { await pushOne(e); } catch (x) { if (x.code && ![400, 413, 422, 507].includes(x.status)) throw x; if (!x.code) console.error(x); bad ??= x; }
    drawCloud();
  }
  return bad;
}

async function pull() {
  spend(); const s = await api("GET", "sync"); let changed = false, heal = false;
  LS.set("mi-diario-uso", { used: s.used, max: s.max });
  // Lo que este dispositivo cree subido pero la nube no tiene se vuelve a subir.
  for (const e of all) {
    const c = s.e[e.id], lost = e.up && (!c || c[0] < e.up), noFile = e.mup && e.del !== 2 && !(c && c[1] === 2) && (s.m[e.id] || 0) < e.mup;
    if (lost || noFile) { await mark(e.id, { up: 0, ...(noFile ? { mup: 0, mnext: 0 } : {}) }); heal = true; }
  }
  for (const [id, [mod, st]] of Object.entries(s.e)) {
    const mine = all.find(x => x.id === id);
    if (mine && mine.mod >= mod) continue;
    const { bytes } = await api("GET", "entry", { q: `&id=${id}&v=${mod}-${st}`, raw: true });
    const o = JSON.parse(new TextDecoder().decode(await unseal(await diaryKey(), bytes, `e|${id}|${mod}-${st}`)));
    if (o.id !== id) throw Error("entrada cambiada");
    const e = { ...clean(o), mod, del: st, up: mod, mup: Number(o.parts) || 0, mime: String(o.mime || "") };
    const now = all.find(x => x.id === id); if (now && now.mod >= mod) continue; // se editó mientras bajaba
    all = all.filter(x => x.id !== id); all.push(e); dropUrls(id); changed = true;
    if (st === 2) await write((en, me) => { en.put(e); me.delete(id); }); else await store(e);
  }
  if (changed) { index(); drawKeep(); }
  lastPull = Date.now(); LS.set("mi-diario-visto", lastPull);
  return heal ? push() : null;
}
/* Trae un archivo que está en la nube y todavía no en este dispositivo. */
const getting = new Map();
function fetchMedia(id) {
  if (!getting.has(id)) getting.set(id, (async () => {
    const e = all.find(x => x.id === id); if (!e?.mup || !owner) throw Error("sin archivo");
    const parts = [];
    for (let i = 0; i < e.mup; i++) { const r = await api("GET", "media", { q: `&id=${id}&p=${i}`, raw: true }); if (await hex(r.bytes) !== r.sha) throw Error("llegó dañado"); parts.push(await unseal(await diaryKey(), r.bytes, `m|${id}|${i}`)); }
    const b = new Blob(parts, { type: /^(image|audio|video)\//.test(e.mime) ? e.mime : { photo: "image/jpeg", video: "video/mp4" }[e.type] || "audio/mp4" });
    await write((_, me) => me.put(b, id)); return b;
  })().finally(() => getting.delete(id)));
  return getting.get(id);
}
async function fillMedia() { // los videos se bajan recién al abrirlos
  const db = await open(), have = new Set(await new Promise((ok, no) => { const r = db.transaction("media").objectStore("media").getAllKeys(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  for (const e of all.filter(e => e.type !== "text" && e.type !== "video" && !e.del && e.mup && !have.has(e.id))) await fetchMedia(e.id);
}

function sync(full) {
  if (!owner || cloud === "expired" || cloud === "other") return Promise.resolve();
  if (busy) { again = again || (full ? "full" : "push"); return busy; }
  clearTimeout(timer); cloud = "sync"; drawCloud();
  const who = owner.uid;
  busy = (async () => {
    let ok = false;
    try {
      let bad = await push();
      if (full || Date.now() - lastPull > 10 * 60e3) { bad = await pull() || bad; await fillMedia(); }
      if (bad) throw bad;
      ok = true; wait = 15e3; if (owner?.uid === who) cloud = "ok";
    } catch (e) {
      if (owner?.uid !== who) return;
      why = e.code === "red" ? "" : String(e.code || e.message || e.name).slice(0, 80);
      cloud = e.code === "mes" ? "month" : { 401: "expired", 409: "other", 507: "full" }[e.status] || "offline";
      if (["offline", "full", "month"].includes(cloud)) { if (e.code !== "red") console.error(e); timer = setTimeout(() => sync(), wait); wait = Math.min(wait * 2, 15 * 60e3); }
    } finally {
      busy = null; drawCloud(); drawKeep(); const a = again; again = false;
      if (ok && a) sync(a === "full");
    }
  })();
  return busy;
}
addEventListener("online", () => { wait = 15e3; sync(); });
document.addEventListener("visibilitychange", () => sync());

/* Vuelve a dibujar sin cortar lo que se está escuchando o editando. */
function drawKeep() { drawCal(); drawMem(); if (!au && !editing) drawSheet(); }

/* ---------- Estado a la vista ---------- */
function status() {
  const n = pending(), left = `${pl(n, "cosa", "cosas")} sin subir`;
  return {
    none: ["Cargar", "Escribí tu palabra y se cargan todos tus recuerdos."],
    wait: ["Cargando…", "Cargando tus recuerdos…"],
    sync: [n ? `Subiendo ${n}…${prog}` : "Cargando…", "Comparando este dispositivo con la nube…"],
    ok: n ? [left, `Hay ${left}.`] : ["Todo guardado", "Todos tus recuerdos están guardados en la nube."],
    offline: why ? [n ? left : "Reintentando", `Algo falló al subir (${why}). ${n ? `Hay ${left}: está guardado en este dispositivo.` : ""} Se reintenta solo.`] : [n ? left : "Sin conexión", `No se pudo llegar a la nube. ${n ? `Hay ${left}: está guardado en este dispositivo y se sube solo cuando vuelva la conexión.` : "Se reintenta solo."}`],
    expired: ["Cargar", "Escribí tu palabra para seguir guardando en la nube. Mientras tanto todo queda en este dispositivo."],
    other: ["Cargar", "Escribí tu palabra para seguir guardando en la nube. Mientras tanto todo queda en este dispositivo."],
    month: [n ? left : "Todo guardado", `Subiste muchísimo este mes. ${n ? `Hay ${left}: está en este dispositivo y se sigue subiendo solo en los próximos días.` : "La próxima comprobación es en los próximos días."}`],
    full: ["Nube llena", `No queda espacio en la nube. ${n ? `Hay ${left}: está solo en este dispositivo. Descargá una copia.` : ""}`],
  }[cloud];
}
function drawCloud() {
  const [short, long] = status(), out = !owner || cloud === "expired" || cloud === "other";
  $("acc").textContent = short; $("acc").className = ["ok", "sync", "wait"].includes(cloud) && !(cloud === "ok" && pending()) ? "" : "warn";
  $("cst").textContent = long; $("cin").hidden = !out; $("cout").hidden = out; $("check").textContent = pending() ? "Subir ahora" : "Comprobar ahora";
  const u = LS.get("mi-diario-uso"); $("use").textContent = u ? `Usás ${Math.max(1, Math.round(u.used / 1048576))} de ${Math.round(u.max / 1048576)} MB en la nube.` : "";
  const t = all.filter(e => e.del === 1).length; $("trash").textContent = `Papelera (${t})`;
  document.querySelectorAll("[data-up]").forEach(x => { x.textContent = where(all.find(e => e.id === x.dataset.up)); });
}
const where = e => !e ? "" : owner && e.up === e.mod ? " · en la nube" : owner ? " · falta subir" : " · solo en este dispositivo";

/* ---------- Cargar ---------- */
const plain = w => norm(w).trim().replace(/\s+/g, " ");
const post = (a, o) => api("POST", a, { body: JSON.stringify(o) });
function enter(o) { owner = o; dk = null; LS.set("mi-diario-cuenta", owner); cloud = "wait"; lastPull = 0; persist(); }
async function load(w) { const p = await fromWord(w), r = await post("load", { auth: p.auth }); return { uid: r.uid, key: b64(await unwrap(r.wp, p.kek)) }; }
async function create(w) { // solo si en la nube no hay nada
  const p = await fromWord(w), raw = rnd(32), r = await post("create", { auth: p.auth, wp: await wrap(raw, p.kek) });
  all.forEach(e => { e.up = 0; e.mup = 0; e.mnext = 0; }); await write(en => all.forEach(e => en.put(e))); // se sube todo
  return { uid: r.uid, key: b64(raw) };
}
$("acc").onclick = () => { drawCloud(); $("dacc").showModal(); };
$("cin").onsubmit = async ev => {
  ev.preventDefault(); $("cgo").disabled = true; $("cmsg").textContent = "Un momento…";
  try {
    if (busy) await busy;
    const w = plain($("cword").value);
    enter(await load(w).catch(e => { if (e.code === "vacio") return create(w); throw e; }));
    $("cword").value = $("cmsg").textContent = ""; drawSheet(); sync(true);
  } catch (e) { $("cmsg").textContent = say(e); }
  finally { $("cgo").disabled = false; drawCloud(); }
};
$("check").onclick = async () => { await sync(true); if (cloud === "ok" && !pending()) $("cst").textContent = `Comprobado recién: tus ${all.filter(e => !e.del).length} recuerdos están en la nube.`; };

/* ---------- Papelera ---------- */
const NAMES = { text: "Texto", photo: "Foto", video: "Video", voice: "Nota de voz" };
function drawTrash() {
  const t = all.filter(e => e.del === 1).sort((a, b) => b.mod - a.mod);
  $("tlist").innerHTML = t.map(e => `<article class="e"><p><b>${NAMES[e.type]} del ${esc(long(e.date))}</b></p>${e.thumb ? `<img class="tt" src="${thumb(e)}" alt="">` : ""}${e.text ? `<p>${esc(e.text)}</p>` : ""}<div class="add"><button data-r="${esc(e.id)}">Recuperar</button></div></article>`).join("") || "<p>La papelera está vacía.</p>";
}
$("trash").onclick = () => { drawTrash(); $("dtrash").showModal(); };
$("tlist").onclick = async ev => {
  const b = ev.target.closest("button"); if (!b) return;
  const e = all.find(x => x.id === b.dataset.r); if (!e) return;
  try { await add({ ...e, del: 0 }); drawTrash(); } catch (x) { fail("No se pudo completar la acción.", x); }
};

/* ---------- Inicio (lo llama diario.js cuando ya leyó la base local) ---------- */
async function startCloud() {
  drawCloud();
  if (!all.length) LS.set("mi-diario-visto", null);
  lastPull = LS.get("mi-diario-visto") || 0; // al reabrir seguido no hace falta comparar todo otra vez
  sync();
}
