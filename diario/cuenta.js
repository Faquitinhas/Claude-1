"use strict";
/* Cuenta y copia en la nube. El dispositivo guarda siempre todo; la nube es una segunda copia.
   Cada entrada lleva: mod (última modificación), del (0 visible, 1 papelera, 2 borrada),
   up (el mod que la nube confirmó) y mup (partes del archivo que la nube confirmó). */
const PART = 3.5 * 1024 * 1024;
const LS = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let owner = LS.get("mi-diario-cuenta"), cloud = owner ? "wait" : "none", busy = null, again = false, timer, wait = 15e3, lastPull = 0;
/* La primera versión guardaba sin cifrar: esas cuentas se dejan y todo se vuelve a subir cifrado. */
const old1 = owner && !owner.key; if (old1) { owner = null; cloud = "none"; LS.set("mi-diario-cuenta", null); }
// cloud: none | wait | sync | ok | offline | expired | full | other

const ERR = {
  "clave-duenio": "La clave de dueño no es correcta.", "cerrado": "La cuenta de este diario ya está creada. Entrá con ella.", "usuario-invalido": "El usuario tiene que tener al menos 3 letras o números, sin espacios. También podés usar tu mail.",
  "clave-corta": "La contraseña tiene que tener al menos 10 caracteres.", "datos-incorrectos": "El usuario o la contraseña no coinciden.", "codigo-incorrecto": "El usuario o el código no coinciden.",
  "muchos-intentos": "Hubo demasiados intentos. Esperá 15 minutos y probá de nuevo.", "sin-sesion": "Se cerró la sesión. Entrá de nuevo.", red: "No hay conexión. Probá de nuevo en un rato.",
};
const say = e => ERR[e.code] || "El servidor no respondió bien. Probá de nuevo en un rato.";

async function api(method, a, { q = "", body, headers = {}, raw } = {}) {
  let r;
  try {
    r = await fetch(`/api?a=${a}${q}`, { method, body, headers: { "x-diario": "1", ...(owner && !["login", "signup", "reset", "unlock"].includes(a) ? { "x-uid": owner.uid } : {}), ...headers }, signal: AbortSignal.timeout(60e3) });
    if (r.ok) return raw ? { bytes: await r.arrayBuffer(), sha: r.headers.get("x-sha256") } : await r.json();
  } catch (e) { throw Object.assign(Error("red"), { code: "red" }); }
  const o = await r.json().catch(() => ({}));
  throw Object.assign(Error(o.error || r.status), { code: o.error || "servidor", status: r.status });
}
const hex = async b => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map(x => x.toString(16).padStart(2, "0")).join("");
const pending = () => all.filter(e => e.up !== e.mod).length;

/* ---------- Cifrado: AES-GCM de 256 bits, en el dispositivo ----------
   La clave del diario es al azar y no sale nunca sin cifrar. A la nube va envuelta dos veces:
   con la contraseña y con el código de recuperación. */
const enc = new TextEncoder(), b64 = u => btoa(String.fromCharCode(...u)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const toHex = u => [...u].map(x => x.toString(16).padStart(2, "0")).join("");
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const aes = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
async function seal(k, data, tag) { const iv = rnd(12), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(tag) }, k, data)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o; }
const unseal = async (k, data, tag) => { const u = new Uint8Array(data); return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12), additionalData: enc.encode(tag) }, k, u.subarray(12)); };
let dk = null; const diaryKey = () => dk ??= aes(unb64(owner.key));
async function fromPass(user, pass) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pass.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const u = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: enc.encode("mi-diario|" + user) }, k, 512));
  return { auth: toHex(u.subarray(0, 32)), kek: await aes(u.subarray(32)) };
}
async function fromCode(code) {
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, ""), h = async t => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`mi-diario|${t}|${c}`)));
  return { auth: toHex(await h("entrar")), kek: await aes(await h("clave")) };
}
const newCode = () => [...rnd(20)].map(b => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("").replace(/(.{5})(?=.)/g, "$1-");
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
  if (e.type !== "text" && e.del !== 2 && !n) {
    const b = await read("media", e.id); if (!b) return;   // sin archivo no se confirma nada
    e.mime = b.type; n = Math.ceil(b.size / PART);
    for (let i = 0; i < n; i++) { const p = await seal(await diaryKey(), await b.slice(i * PART, (i + 1) * PART).arrayBuffer(), `m|${e.id}|${i}`); spend(); await api("PUT", "media", { q: `&id=${e.id}&p=${i}`, body: p, headers: { "x-sha256": await hex(p) } }); }
    await mark(e.id, { mup: n, mime: b.type });
  }
  const o = { id: e.id, type: e.type, date: e.date, created: e.created, text: e.text, mod, del: e.del || 0 };
  if (e.dur) o.dur = e.dur; if (n) Object.assign(o, { parts: n, mime: e.mime });
  if (e.thumb) o.thumb = await toData(e.thumb);
  const sealed = await seal(await diaryKey(), enc.encode(JSON.stringify(o)), `e|${o.id}|${mod}-${o.del}`);
  spend(); await api("PUT", "entry", { q: `&id=${o.id}&v=${mod}-${o.del}`, body: sealed });
  await mark(e.id, { up: mod });
}
/* Sube todo lo pendiente. Si una entrada es rechazada sigue con las demás y devuelve el primer rechazo. */
async function push() {
  let bad = null;
  for (const id of all.filter(e => e.up !== e.mod).sort((a, b) => (a.type !== "text") - (b.type !== "text")).map(e => e.id)) { // primero los textos
    const e = all.find(x => x.id === id); if (!e) continue;
    try { await pushOne(e); } catch (x) { if (![400, 413, 422, 507].includes(x.status)) throw x; bad ??= x; }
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
    if (lost || noFile) { await mark(e.id, { up: 0, ...(noFile ? { mup: 0 } : {}) }); heal = true; }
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
    const b = new Blob(parts, { type: /^(image|audio)\//.test(e.mime) ? e.mime : e.type === "photo" ? "image/jpeg" : "audio/mp4" });
    await write((_, me) => me.put(b, id)); return b;
  })().finally(() => getting.delete(id)));
  return getting.get(id);
}
async function fillMedia() {
  const db = await open(), have = new Set(await new Promise((ok, no) => { const r = db.transaction("media").objectStore("media").getAllKeys(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  for (const e of all.filter(e => e.type !== "text" && !e.del && e.mup && !have.has(e.id))) await fetchMedia(e.id);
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
    none: [invite ? "Crear cuenta" : "Entrar", "Tu diario está guardado solo en este dispositivo."],
    wait: ["Conectando…", "Conectando con tu cuenta…"],
    sync: [n ? `Subiendo ${n}…` : "Comprobando…", "Comparando este dispositivo con tu cuenta…"],
    ok: n ? [left, `Hay ${left}.`] : ["Todo guardado", "Todo tu diario está en este dispositivo y en tu cuenta."],
    offline: [n ? left : "Sin conexión", `No se pudo llegar a la nube. ${n ? `Hay ${left}: está guardado en este dispositivo y se sube solo cuando vuelva la conexión.` : "Se reintenta solo."}`],
    expired: ["Entrar de nuevo", "Se cerró la sesión. Lo que escribas queda en este dispositivo y se sube cuando entres de nuevo."],
    other: ["Entrar de nuevo", "La sesión abierta es de otra cuenta. Entrá con la tuya para seguir subiendo."],
    month: [n ? left : "Todo guardado", `Subiste muchísimo este mes. ${n ? `Hay ${left}: está en este dispositivo y se sigue subiendo solo en los próximos días.` : "La próxima comprobación es en los próximos días."}`],
    full: ["Nube llena", `No queda espacio en la nube. ${n ? `Hay ${left}: está solo en este dispositivo. Descargá una copia.` : ""}`],
  }[cloud];
}
function drawCloud() {
  const [short, long] = status(), out = !owner || cloud === "expired" || cloud === "other";
  $("acc").textContent = short; $("acc").className = ["ok", "sync", "wait"].includes(cloud) && !(cloud === "ok" && pending()) ? "" : "warn";
  $("cst").textContent = long;
  $("cin").hidden = !out || !$("ccode").hidden; $("cout").hidden = out || !$("ccode").hidden;
  if (owner) $("who").textContent = `Cuenta: ${owner.user}`;
  $("who").hidden = !owner;
  const u = LS.get("mi-diario-uso"); $("use").textContent = owner && u ? `Usás ${Math.max(1, Math.round(u.used / 1048576))} de ${Math.round(u.max / 1048576)} MB en la nube.` : "";
  $("merge").hidden = !!owner || !all.some(e => !e.del);
  const t = all.filter(e => e.del === 1).length; $("trash").textContent = `Papelera (${t})`;
  document.querySelectorAll("[data-up]").forEach(x => { x.textContent = where(all.find(e => e.id === x.dataset.up)); });
}
const where = e => !e ? "" : owner && e.up === e.mod ? " · en tu cuenta" : owner ? " · falta subir" : " · solo en este dispositivo";

/* ---------- Pantalla de cuenta ---------- */
let mode = "login";
const invite = /^#duenio=([\w-]+)$/.exec(location.hash)?.[1];
if (invite) { $("cowner").value = invite; history.replaceState(null, "", location.pathname); }
function setMode(m) {
  mode = m; $("cmsg").textContent = "";
  $("ch").textContent = { signup: "Crear mi cuenta", login: "Entrar", reset: "Recuperar la cuenta" }[m];
  $("cgo").textContent = { signup: "Crear mi cuenta", login: "Entrar", reset: "Cambiar contraseña y entrar" }[m];
  $("fcode").hidden = m !== "reset"; $("fowner").hidden = m !== "signup"; $("cpass").minLength = m === "login" ? 1 : 10; $("lpass").textContent = m === "reset" ? "Contraseña nueva" : "Contraseña";
  $("cpass").autocomplete = m === "login" ? "current-password" : "new-password";
  $("tosign").hidden = m === "signup"; $("tolog").hidden = m === "login"; $("toreset").hidden = m === "reset";
}
$("tosign").onclick = () => setMode("signup"); $("tolog").onclick = () => setMode("login"); $("toreset").onclick = () => setMode("reset");
$("acc").onclick = () => { if (owner && $("cin").hidden === false) { setMode("login"); $("cuser").value = owner.user; } drawCloud(); $("dacc").showModal(); };
$("see").onchange = e => $("cpass").type = e.target.checked ? "text" : "password";
$("cin").onsubmit = async ev => {
  ev.preventDefault(); $("cgo").disabled = true; $("cmsg").textContent = "Un momento…";
  try {
    const user = $("cuser").value.trim().toLowerCase();
    // Este dispositivo tiene el diario de una cuenta: no se mezcla con el de otra.
    if (owner && user !== owner.user) { $("cmsg").textContent = `En este dispositivo está el diario de ${owner.user}. Entrá con esa cuenta.`; return; }
    if (busy) await busy;
    const p = await fromPass(user, $("cpass").value), code = mode === "login" ? null : newCode(), c = code && await fromCode(code);
    let r, raw;
    if (mode === "login") { r = await api("POST", "login", { body: JSON.stringify({ user, auth: p.auth }) }); raw = await unwrap(r.wp, p.kek); }
    else {
      const was = mode === "reset" && await fromCode($("ccodein").value);
      raw = was ? await unwrap((await api("POST", "unlock", { body: JSON.stringify({ user, code: was.auth }) })).wc, was.kek) : rnd(32);
      const o = { user, auth: p.auth, wp: await wrap(raw, p.kek), wc: await wrap(raw, c.kek), ...(was ? { code: was.auth, newcode: c.auth } : { code: c.auth, owner: $("cowner").value }) };
      r = await api("POST", mode, { body: JSON.stringify(o) });
    }
    owner = { uid: r.uid, user: r.user, key: b64(raw) }; dk = null; LS.set("mi-diario-cuenta", owner); cloud = "wait"; lastPull = 0;
    $("cpass").value = $("ccodein").value = $("cmsg").textContent = "";
    if (code) showCode(code);
    persist(); drawCloud(); drawSheet(); sync(true);
  } catch (e) { $("cmsg").textContent = say(e); }
  finally { $("cgo").disabled = false; }
};
function showCode(c) { $("code").textContent = c; $("ccode").hidden = false; $("cok").checked = false; $("cdone").disabled = true; drawCloud(); }
$("cok").onchange = e => $("cdone").disabled = !e.target.checked;
$("cdone").onclick = () => { $("ccode").hidden = true; $("code").textContent = ""; drawCloud(); };
$("dacc").addEventListener("cancel", e => { if (!$("ccode").hidden) e.preventDefault(); });
$("ccopy").onclick = async () => { try { await navigator.clipboard.writeText($("code").textContent); toast("Código copiado."); $("ccopy").textContent = "Copiado"; } catch { getSelection().selectAllChildren($("code")); } };
$("cfile").onclick = () => download(new Blob([`Mi diario (${location.host})\nUsuario: ${owner.user}\nCódigo de recuperación: ${$("code").textContent}\n\nSirve para cambiar la contraseña si te la olvidás. No lo compartas.\n`], { type: "text/plain" }), "mi-diario-codigo.txt");
$("check").onclick = async () => { await sync(true); if (cloud === "ok" && !pending()) $("cst").textContent = `Comprobado recién: las ${all.filter(e => !e.del).length} entradas están en tu cuenta.`; };
$("ncode").onclick = async () => { try { const code = newCode(), c = await fromCode(code); await api("POST", "newcode", { body: JSON.stringify({ auth: (await fromPass(owner.user, $("opass").value)).auth, code: c.auth, wc: await wrap(unb64(owner.key), c.kek) }) }); showCode(code); $("opass").value = $("omsg").textContent = ""; } catch (e) { $("omsg").textContent = e.code === "datos-incorrectos" ? "La contraseña no coincide." : say(e); } };

/* Dejar el dispositivo sin datos solo si la nube ya confirmó todo. */
async function wipe() { await write((en, me) => { en.clear(); me.clear(); }); all = []; ["mi-diario-borradores", "mi-diario-uso", "mi-diario-copia", "mi-diario-visto"].forEach(k => LS.set(k, null)); $("text").value = ""; urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); }
function forget() { owner = null; dk = null; LS.set("mi-diario-visto", null); LS.set("mi-diario-cuenta", null); cloud = "none"; lastPull = 0; clearTimeout(timer); $("exit").textContent = "Cerrar sesión"; }
$("exit").onclick = async () => {
  const sure = $("exit").dataset.sure === "1"; $("omsg").textContent = "";
  await sync(true);
  if (!sure && (pending() || cloud !== "ok")) { $("omsg").textContent = `${cloud === "ok" || pending() ? `Hay ${pl(pending(), "cosa que no está", "cosas que no están")} en la nube` : "No se pudo comprobar la nube"}. Si salís ahora se puede perder. Descargá una copia antes.`; $("exit").textContent = "Salir y borrar igual de este dispositivo"; $("exit").dataset.sure = "1"; return; }
  delete $("exit").dataset.sure;
  try { await api("POST", "logout"); } catch (e) { if (e.code === "red") return $("omsg").textContent = "Para cerrar sesión hace falta conexión."; }
  await wipe(); forget(); index(); draw(); drawCloud(); toast("Sesión cerrada. Tu diario sigue en tu cuenta.");
};
$("erase").onclick = async () => {
  if ($("erase").dataset.sure !== "1") { $("erase").dataset.sure = "1"; $("erase").textContent = "Sí, borrar la cuenta de la nube"; $("omsg").textContent = "Se borra todo lo que hay en la nube y no se puede deshacer. Lo de este dispositivo queda. Escribí tu contraseña arriba y confirmá."; return; }
  try {
    if (busy) await busy;
    await fillMedia();
    await api("POST", "remove", { body: JSON.stringify({ auth: (await fromPass(owner.user, $("opass").value)).auth }) }); forget(); $("opass").value = "";
    await write(en => all.forEach(e => { delete e.up; delete e.mup; en.put(e); })); draw(); drawCloud(); toast("Cuenta borrada. Tu diario sigue en este dispositivo.");
    $("omsg").textContent = "";
  } catch (e) { $("omsg").textContent = e.code === "datos-incorrectos" ? "La contraseña no coincide." : say(e); }
  delete $("erase").dataset.sure; $("erase").textContent = "Borrar mi cuenta";
};

/* ---------- Papelera ---------- */
const NAMES = { text: "Texto", photo: "Foto", voice: "Nota de voz" };
function drawTrash() {
  const t = all.filter(e => e.del === 1).sort((a, b) => b.mod - a.mod);
  $("tlist").innerHTML = t.map(e => `<article class="e"><p><b>${NAMES[e.type]} del ${esc(long(e.date))}</b></p>${e.thumb ? `<img class="tt" src="${thumb(e)}" alt="">` : ""}${e.text ? `<p>${esc(e.text)}</p>` : ""}<div class="add"><button data-r="${esc(e.id)}">Recuperar</button><button data-x="${esc(e.id)}">Borrar para siempre</button></div></article>`).join("") || "<p>La papelera está vacía.</p>";
}
$("trash").onclick = () => { drawTrash(); $("dtrash").showModal(); };
$("tlist").onclick = async ev => {
  const b = ev.target.closest("button"); if (!b) return;
  const e = all.find(x => x.id === (b.dataset.r || b.dataset.x)); if (!e) return;
  try {
    if (b.dataset.r) await add({ ...e, del: 0 });
    else if (b.dataset.sure) await purge(e);
    else { b.dataset.sure = "1"; b.textContent = "Tocá otra vez para confirmar"; return; }
    drawTrash();
  } catch (x) { fail("No se pudo completar la acción.", x); }
};
async function purge(e) {
  const o = { id: e.id, type: e.type, date: e.date, created: e.created, text: "", mod: Math.max(Date.now(), e.mod + 1), del: 2, up: 0 };
  all = all.filter(x => x.id !== e.id); all.push(o); await write((en, me) => { en.put(o); me.delete(e.id); }); dropUrls(e.id); index(); draw(); drawCloud(); sync();
}

/* ---------- Inicio (lo llama diario.js cuando ya leyó la base local) ---------- */
async function startCloud() {
  if (old1) await write(en => all.forEach(e => { delete e.up; delete e.mup; en.put(e); }));
  setMode(invite ? "signup" : "login"); drawCloud(); if (invite && !owner) $("dacc").showModal();
  if (!all.length) LS.set("mi-diario-visto", null);
  lastPull = LS.get("mi-diario-visto") || 0; // al reabrir seguido no hace falta comparar todo otra vez
  sync();
}
