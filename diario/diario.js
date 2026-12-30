"use strict";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/* ---------- Fechas: siempre locales, con clave "AAAA-MM-DD" ---------- */
const MES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const DIA = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const cap = s => s[0].toUpperCase() + s.slice(1);
const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();
const long = k => { const d = parse(k); return `${DIA[d.getDay()]} ${d.getDate()} de ${MES[d.getMonth()]} de ${d.getFullYear()}`; };
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function ago(from, to) {
  const a = parse(from), b = parse(to);
  const days = Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate() && b.getDate() !== lastDay(b.getFullYear(), b.getMonth())) m--;
  if (m < 1) return "hace " + (days % 7 || !days ? pl(days, "día", "días") : pl(days / 7, "semana", "semanas"));
  const y = Math.floor(m / 12), r = m % 12;
  return "hace " + [y && pl(y, "año", "años"), r && pl(r, "mes", "meses")].filter(Boolean).join(" y ");
}

/* Días para recordar desde `k`: misma fecha de años anteriores y, si es hoy,
   también una semana, un mes, tres y seis meses atrás. */
function memoryDates(k, dates, isToday) {
  const d = parse(k), md = k.slice(5), out = new Set();
  const leapFix = md === "02-28" && lastDay(d.getFullYear(), 1) === 28;
  for (const x of dates) if (x < k && (x.slice(5) === md || (leapFix && x.slice(5) === "02-29"))) out.add(x);
  if (isToday) {
    out.add(key(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7)));
    for (const n of [1, 3, 6]) {
      const t = new Date(d.getFullYear(), d.getMonth() - n, 1);
      if (d.getDate() <= lastDay(t.getFullYear(), t.getMonth())) { t.setDate(d.getDate()); out.add(key(t)); }
    }
  }
  const has = new Set(dates);
  return [...out].filter(x => has.has(x)).sort();
}

/* ---------- Base local: "entries" (datos y miniatura), "media" (archivo) ---------- */
let dbp;
const open = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open("mi-diario", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("entries", { keyPath: "id" }); r.result.createObjectStore("media"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const read = async (store, id) => { const db = await open(); return new Promise((ok, no) => { const s = db.transaction(store).objectStore(store), r = id ? s.get(id) : s.getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const write = async fn => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction(["entries", "media"], "readwrite"); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); fn(t.objectStore("entries"), t.objectStore("media")); }); };
const store = (e, blob) => write((en, me) => { en.put(e); if (blob) me.put(blob, e.id); });

let all = [], byDay = new Map(), today = key(new Date()), sel = today, view = parse(today), editing = null;
const index = () => { all.sort((a, b) => a.created - b.created); byDay = all.filter(e => !e.del).reduce((m, e) => m.set(e.date, [...(m.get(e.date) || []), e]), new Map()); };
/* Toda modificación pasa por acá: primero al dispositivo y después, si hay cuenta, a la nube. */
const add = async (e, blob) => {
  const old = all.find(x => x.id === e.id);
  e = { ...e, up: old?.up, mup: blob ? 0 : old?.mup, mnext: blob ? 0 : old?.mnext, mime: old?.mime, del: e.del || 0, mod: Math.max(Date.now(), (old?.mod || 0) + 1) };
  // La memoria cambia antes de esperar a la base: así una subida en curso nunca escribe encima la versión vieja.
  all = all.filter(x => x.id !== e.id); all.push(e);
  try { await store(e, blob); } catch (x) { all = all.filter(y => y !== e); if (old) all.push(old); throw x; }
  index(); draw(); drawCloud(); sync();
};
const entry = (type, date, more) => ({ id: crypto.randomUUID?.() || Date.now() + "-" + Math.random().toString(36).slice(2), type, date, created: Date.now(), text: "", ...more });

const urls = new Map();
const thumb = e => { if (!urls.has(e.id)) urls.set(e.id, URL.createObjectURL(typeof e.thumb === "string" ? fromData(e.thumb, "image") : e.thumb || new Blob())); return urls.get(e.id); };
const dropUrls = id => { for (const m of [urls, full]) if (m.has(id)) { URL.revokeObjectURL(m.get(id)); m.delete(id); } };
const full = new Map();
async function mediaUrl(id) {
  if (!full.has(id)) { const b = await read("media", id) || await fetchMedia(id); full.set(id, URL.createObjectURL(b)); }
  return full.get(id);
}
function freeMedia() { stopAudio(); full.forEach(u => URL.revokeObjectURL(u)); full.clear(); }

/* ---------- Avisos ---------- */
let tt;
function toast(msg, undo) {
  const t = $("toast"), b = t.querySelector("button");
  t.querySelector("span").textContent = msg; b.hidden = !undo; t.hidden = false;
  b.onclick = () => { t.hidden = true; undo(); };
  clearTimeout(tt); tt = setTimeout(() => t.hidden = true, undo ? 8000 : 4500);
}
const fail = (what, err) => { console.error(err); toast(err?.name === "QuotaExceededError" ? "No queda espacio en el dispositivo." : what); };

/* ---------- Calendario ---------- */
$("mon").innerHTML = MES.map((m, i) => `<option value="${i}">${cap(m)}</option>`).join("");
function drawCal() {
  const y = view.getFullYear(), m = view.getMonth(), ty = parse(today).getFullYear();
  const first = Math.min(ty - 80, y);
  $("yr").innerHTML = Array.from({ length: Math.max(ty, y) - first + 1 }, (_, i) => `<option>${Math.max(ty, y) - i}</option>`).join("");
  $("yr").value = y; $("mon").value = m;
  const pre = key(new Date(y, m, 1)).slice(0, 8), n = lastDay(y, m);
  let h = "", used = 0;
  for (let d = 1; d <= n; d++) {
    const k = pre + String(d).padStart(2, "0"), es = byDay.get(k) || [], ph = es.find(e => e.type === "photo") || es.find(e => e.type === "video");
    if (es.length) used++;
    const types = [es.some(e => e.text) && "texto", es.some(e => e.type === "photo") && "foto", es.some(e => e.type === "video") && "video", es.some(e => e.type === "voice") && "voz"].filter(Boolean);
    h += `<button data-k="${k}" class="${es.length ? "has" : ""}${ph ? " ph" : ""}${k === today ? " now" : ""}" aria-pressed="${k === sel}"${k > today ? " disabled" : ""} aria-label="${long(k)}${types.length ? ": " + types.join(", ") : ""}" style="${d === 1 ? `grid-column:${(new Date(y, m, 1).getDay() + 6) % 7 + 1};` : ""}${ph ? `background-image:url(${thumb(ph)})` : ""}">${d}<span class="marks">${types.includes("texto") ? "<i></i>" : ""}${types.includes("voz") ? '<i class="v"></i>' : ""}</span></button>`;
  }
  $("days").innerHTML = h;
  $("next").disabled = pre.slice(0, 7) >= today.slice(0, 7);
  $("count").textContent = used ? `${pl(used, "día guardado", "días guardados")} este mes` : "Todavía no hay nada en este mes";
  $("today").hidden = sel === today && pre.slice(0, 7) === today.slice(0, 7);
}
function go(y, m) { const t = parse(today), d = new Date(y, m, 1); view = d > t ? new Date(t.getFullYear(), t.getMonth(), 1) : d; drawCal(); }
$("mon").onchange = $("yr").onchange = () => go(+$("yr").value, +$("mon").value);
$("prev").onclick = () => go(view.getFullYear(), view.getMonth() - 1);
$("next").onclick = () => go(view.getFullYear(), view.getMonth() + 1);
$("days").onclick = e => { const b = e.target.closest("button"); if (b) pick(b.dataset.k); };
$("today").onclick = () => pick(today, false);
function pick(k, scroll = true) {
  keepDraft(); sel = k; editing = null; const d = parse(k); view = new Date(d.getFullYear(), d.getMonth(), 1);
  freeMedia(); loadDraft(); draw();
  if (scroll && innerWidth < 900) $("sheet").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
}

/* ---------- Hoja del día ---------- */
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function drawSheet() {
  const d = parse(sel), now = sel === today;
  $("num").textContent = d.getDate(); $("wd").textContent = cap(DIA[d.getDay()]);
  $("my").textContent = `${cap(MES[d.getMonth()])} ${d.getFullYear()}`;
  $("ago").textContent = now ? "Hoy" : cap(ago(sel, today));
  $("ask").textContent = now ? "¿Qué hiciste hoy?" : "¿Qué hiciste ese día?";
  stopAudio();
  $("list").innerHTML = (byDay.get(sel) || []).map(e => {
    const c = new Date(e.created), t = c.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
    const body = e.type === "photo" ? `<button class="im" data-a="big" aria-label="Ver foto completa"><img data-full="${esc(e.id)}" src="${thumb(e)}" alt="${esc(e.text || "Foto del día")}"></button>`
      : e.type === "video" ? `<button class="im vi" data-a="video" aria-label="Ver video"><img src="${thumb(e)}" alt="${esc(e.text || "Video del día")}"><span>▶ ${e.dur ? clock(e.dur) : "Video"}</span></button>`
      : e.type === "voice" ? `<div class="au"><button data-a="play">Escuchar</button><input type="range" min="0" max="${Number(e.dur) || 1}" step="0.1" value="0" aria-label="Posición del audio"><span>${clock(e.dur || 0)}</span></div>` : "";
    const txt = editing?.id === e.id
      ? `<textarea id="edit" rows="3" aria-label="Editar texto">${esc(editing.text)}</textarea><div class="add"><button class="main" data-a="ok">Guardar cambios</button><button data-a="no">Cancelar</button></div>`
      : (e.text ? `<p>${esc(e.text)}</p>` : "");
    return `<article class="e" data-id="${esc(e.id)}">${body}${txt}<div class="meta"><span>${key(c) === e.date ? t : "Agregado el " + c.toLocaleDateString("es")}<span data-up="${esc(e.id)}">${where(e)}</span></span><button data-a="edit">${e.type === "text" || e.text ? "Editar" : "Agregar texto"}</button><button data-a="del">Borrar</button></div></article>`;
  }).join("");
  document.querySelectorAll("[data-full]").forEach(i => mediaUrl(i.dataset.full).then(u => i.src = u).catch(() => {}));
}
$("list").oninput = e => { if (e.target.id === "edit") editing.text = e.target.value; };
$("list").onclick = async ev => {
  const b = ev.target.closest("[data-a]"); if (!b) return;
  const id = b.closest(".e").dataset.id, e = all.find(x => x.id === id), a = b.dataset.a;
  try {
    if (a === "big") { $("big").src = await mediaUrl(id); $("big").alt = e.text || "Foto del día"; $("dpic").showModal(); }
    if (a === "video") await showVideo(e);
    if (a === "play") await play(e, b);
    if (a === "edit") { editing = { id, text: e.text }; drawSheet(); $("edit").focus(); }
    if (a === "no") { editing = null; drawSheet(); }
    if (a === "ok") {
      const text = editing.text.trim();
      if (!text && e.type === "text") return toast("La nota quedó vacía. Si no la querés, borrala.");
      await add({ ...e, text }); editing = null; drawSheet();
    }
    if (a === "del") {
      if (editing?.id === id) editing = null;
      await add({ ...e, del: 1 });
      toast("Pasó a la papelera.", () => add({ ...all.find(x => x.id === id), del: 0 }).catch(x => fail("No se pudo recuperar.", x)));
    }
  } catch (x) { fail(a === "play" ? "No se pudo reproducir el audio." : a === "video" ? "No se pudo abrir el video. Revisá la conexión y probá de nuevo." : "No se pudo completar la acción.", x); }
};

/* Texto, con borrador por día */
const DK = "mi-diario-borradores";
const drafts = () => { try { return JSON.parse(localStorage.getItem(DK)) || {}; } catch { return {}; } };
function keepDraft() { const d = drafts(), v = $("text").value; if (v.trim()) d[sel] = v; else delete d[sel]; try { localStorage.setItem(DK, JSON.stringify(d)); } catch {} }
const loadDraft = () => { $("text").value = drafts()[sel] || ""; };
$("text").oninput = keepDraft;
$("save").onclick = async () => {
  const text = $("text").value.trim(); if (!text) return $("text").focus();
  $("save").disabled = true;
  try { const e = entry("text", sel, { text }); await add(e); $("text").value = ""; keepDraft(); persist(); toast("Guardado."); }
  catch (x) { fail("No se pudo guardar. Tu texto sigue acá.", x); }
  $("save").disabled = false;
};

/* Fotos: se achican para que entren muchos años. Videos: van como están, con un tope de tamaño. */
const VMAX = 100 * 1048576;
$("pic").onclick = () => $("file").click();
const shrink = (img, max, q) => new Promise((ok, no) => {
  const s = Math.min(1, max / Math.max(img.naturalWidth || img.videoWidth, img.naturalHeight || img.videoHeight)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round((img.naturalWidth || img.videoWidth) * s)); c.height = Math.max(1, Math.round((img.naturalHeight || img.videoHeight) * s));
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  c.toBlob(b => b ? ok(b) : no(Error("foto")), "image/jpeg", q);
});
const isVideo = f => f.type.startsWith("video/") || (!f.type && /\.(mp4|mov|m4v|webm|3gp)$/i.test(f.name));
/* Miniatura y duración. Si el navegador no puede mostrar el video, se guarda igual con una imagen neutra. */
async function peek(f) {
  const v = document.createElement("video"), u = URL.createObjectURL(f); let dur = 0, thumb;
  const on = n => new Promise((ok, no) => { v.addEventListener(n, ok, { once: true }); v.addEventListener("error", () => no(Error("video")), { once: true }); setTimeout(() => no(Error("tarda")), 8000); });
  try {
    v.muted = v.playsInline = true; v.preload = "auto"; const meta = on("loadedmetadata"); v.src = u; v.load(); await meta;
    dur = Number.isFinite(v.duration) ? v.duration : 0;
    const seek = on("seeked"); v.currentTime = Math.min(.5, dur / 2 || .1); await seek;
    if (v.readyState < 2) { const data = on("loadeddata"); v.play().catch(() => {}); await data; v.pause(); }
    thumb = await shrink(v, 320, .75);
  } catch (x) {
    console.warn(x); const c = document.createElement("canvas"); c.width = 320; c.height = 180;
    const g = c.getContext("2d"); g.fillStyle = "#211413"; g.fillRect(0, 0, 320, 180); thumb = await new Promise(ok => c.toBlob(ok, "image/jpeg", .75));
  } finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(u); }
  return { dur, thumb: await toData(thumb) };
}
async function showVideo(e) {
  const v = $("vid"); if (!full.has(e.id) && !await read("media", e.id)) toast("Bajando el video…");
  const day = sel, u = await mediaUrl(e.id); if (day !== sel) return;
  $("toast").hidden = true; stopAudio(); v.src = u; $("dvid").showModal(); v.play().catch(() => {});
}
$("dvid").onclose = () => { $("vid").pause(); $("vid").removeAttribute("src"); $("vid").load(); };
$("file").onchange = async () => {
  const picked = [...$("file").files], date = sel, files = picked.filter(f => !isVideo(f) || f.size <= VMAX), big = picked.length - files.length; $("file").value = ""; let bad = 0, last;
  if (files.length) toast("Guardando…");
  for (const f of files) {
    if (isVideo(f)) { try { await add(entry("video", date, await peek(f)), f.type ? f : new Blob([f], { type: "video/mp4" })); } catch (x) { bad++; last = x; } continue; }
    const u = URL.createObjectURL(f);
    try { const i = new Image(); i.src = u; await i.decode(); await add(entry("photo", date, { thumb: await toData(await shrink(i, 320, .75)) }), await shrink(i, 1600, .8)); }
    catch (x) { bad++; last = x; } finally { URL.revokeObjectURL(u); }
  }
  if (bad) fail(`No se ${bad === 1 ? "pudo guardar 1 archivo" : `pudieron guardar ${bad} archivos`}.`, last);
  else if (big) toast(`${big === 1 ? "Un video pesa" : `${big} videos pesan`} más de 100 MB. Recortalo en la galería y probá de nuevo.`);
  else if (files.length) toast(files.length > 1 ? "Todo guardado en este dispositivo." : isVideo(files[0]) ? "Video guardado. Dejá la app abierta mientras se sube." : "Foto guardada.");
  persist();
};

/* Voz */
let rec = null;
$("rec").onclick = async () => {
  if (rec) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast("Este navegador no puede grabar audio.");
  rec = {}; $("rec").disabled = true; const date = sel;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream, { audioBitsPerSecond: 64000, ...(type && { mimeType: type }) }), parts = [], t0 = Date.now();
    stopAudio();
    rec = { r, keep: true };
    r.ondataavailable = e => e.data.size && parts.push(e.data);
    r.onstop = async () => {
      const dur = (Date.now() - t0) / 1000, keep = rec.keep;
      clearInterval(rec.iv); stream.getTracks().forEach(t => t.stop()); endRec();
      if (!keep) return toast("Grabación descartada.");
      if (!parts.length) return toast("No se grabó nada. Probá de nuevo.");
      try { await add(entry("voice", date, { dur }), new Blob(parts, { type: r.mimeType })); persist(); toast("Nota de voz guardada."); }
      catch (x) { fail("No se pudo guardar la grabación.", x); }
    };
    r.start(1000); $("rect").textContent = "0:00"; $("recbar").hidden = false;
    rec.iv = setInterval(() => $("rect").textContent = clock((Date.now() - t0) / 1000), 250);
  } catch (x) {
    endRec(); fail(x.name === "NotAllowedError" ? "Falta el permiso del micrófono. Activalo en los ajustes del navegador." : x.name === "NotFoundError" ? "No se encontró un micrófono." : "No se pudo empezar a grabar.", x);
  }
};
function endRec() { rec = null; $("recbar").hidden = true; $("rec").disabled = false; }
const stopRec = keep => { if (rec?.r?.state === "recording") { rec.keep = keep; rec.r.stop(); } };
$("recs").onclick = () => stopRec(true);
$("recx").onclick = () => stopRec(false);
addEventListener("beforeunload", e => { if (rec?.r) e.preventDefault(); });

let au = null;
function stopAudio() { if (au) { au.a.pause(); au.b.textContent = "Escuchar"; au = null; } }
async function play(e, b) {
  if (au?.id === e.id) { if (au.a.paused) { await au.a.play(); b.textContent = "Pausar"; } else { au.a.pause(); b.textContent = "Seguir"; } return; }
  stopAudio();
  const url = await mediaUrl(e.id); if (!b.isConnected) return;
  const a = new Audio(url), s = b.parentNode.querySelector("input"), t = b.parentNode.querySelector("span");
  au = { id: e.id, a, b };
  a.currentTime = +s.value >= e.dur - .2 ? 0 : +s.value;
  a.ontimeupdate = () => { s.value = a.currentTime; t.textContent = clock(a.currentTime); };
  a.onended = () => { stopAudio(); s.value = 0; t.textContent = clock(e.dur); };
  s.oninput = () => a.currentTime = +s.value;
  await a.play(); b.textContent = "Pausar";
}

/* ---------- Recuerdos ---------- */
const card = (k, title) => {
  const es = byDay.get(k), ph = es.find(e => e.type === "photo") || es.find(e => e.type === "video"), vd = es.filter(e => e.type === "video").length, v = es.filter(e => e.type === "voice").length, n = es.filter(e => e.type === "photo").length;
  const text = es.map(e => e.text).filter(Boolean).join(" · ");
  return `<button class="m" data-k="${esc(k)}"><strong>${esc(title)}</strong><small>${cap(long(k))}</small>${text ? `<p>${esc(text)}</p>` : ""}${v || n || vd ? `<small>${[n && pl(n, "foto", "fotos"), vd && pl(vd, "video", "videos"), v && pl(v, "nota de voz", "notas de voz")].filter(Boolean).join(", ")}</small>` : ""}${ph ? `<img src="${thumb(ph)}" alt="">` : ""}</button>`;
};
function drawMem() {
  const now = sel === today, d = parse(sel), days = [...byDay.keys()];
  const ks = memoryDates(sel, days, now), tk = now ? ks : memoryDates(today, days, true);
  $("memh").textContent = now ? "Un día como hoy" : `Otros ${d.getDate()} de ${MES[d.getMonth()]}`;
  $("mems").innerHTML = ks.map(k => card(k, cap(ago(k, today)))).join("") || `<p>${now ? "Todavía no hay recuerdos para hoy. Cuando un día guardado cumpla una semana, un mes o un año, aparece acá. También podés tocar un día viejo del calendario y cargar fotos de esa época." : "No hay nada guardado en esta fecha de años anteriores."}</p>`;
  $("rand").hidden = !days.some(k => k < today && k !== sel);
  $("memo").hidden = !tk.length;
  if (tk.length) $("memo").textContent = `${tk.length === 1 ? "Tenés 1 recuerdo" : `Tenés ${tk.length} recuerdos`} para hoy: ${tk.map(k => ago(k, today)).join(", ")}`;
}
$("mems").onclick = $("res").onclick = e => { const b = e.target.closest("[data-k]"); if (b) { $("dfind").close(); pick(b.dataset.k); if (innerWidth >= 900) scrollTo(0, 0); } };
$("memo").onclick = () => { if (sel !== today) pick(today, false); $("mem").scrollIntoView(); };
$("rand").onclick = () => { const ks = [...byDay.keys()].filter(k => k < today && k !== sel); pick(ks[Math.floor(Math.random() * ks.length)]); if (innerWidth >= 900) scrollTo(0, 0); };

/* ---------- Búsqueda ---------- */
const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
$("find").onclick = () => { $("dfind").showModal(); $("q").select(); search(); };
$("q").oninput = search;
function search() {
  const q = norm($("q").value.trim());
  if (!q) return $("res").innerHTML = "<p>Buscá por cualquier palabra que hayas escrito.</p>";
  const ks = [...byDay].filter(([, es]) => es.some(e => norm(e.text).includes(q))).map(([k]) => k).sort().reverse();
  $("res").innerHTML = ks.slice(0, 60).map(k => card(k, k === today ? "Hoy" : cap(ago(k, today)))).join("") || "<p>No se encontró nada.</p>";
}
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => b.closest("dialog").close());
document.querySelectorAll("dialog").forEach(d => d.onclick = e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });

/* ---------- Copia de seguridad: una línea JSON por entrada ---------- */
const persist = () => navigator.storage?.persist?.().catch(() => {});
const toData = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
function fromData(s, kind) {
  const m = /^data:((image|audio|video)\/[^,]*);base64,/.exec(String(s).slice(0, 200)); if (!m || m[2] !== kind) throw Error("archivo");
  const b = atob(s.slice(m[0].length)), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return new Blob([u], { type: m[1] });
}
/* Aviso mensual: esta copia es la única que no depende de la nube ni de este dispositivo. */
function drawCopy() {
  let t = 0; try { t = +localStorage.getItem("mi-diario-copia"); } catch {}
  const live = all.filter(e => !e.del), since = t || Math.min(...live.map(e => e.created));
  $("copy").hidden = !live.length || Date.now() - since < (t ? 30 : 7) * 864e5;
}
$("copy").onclick = () => { $("safe").click(); $("exp").click(); };
$("safe").onclick = () => { $("send").hidden = true; let t; try { t = +localStorage.getItem("mi-diario-copia"); } catch {} $("last").textContent = t ? `Última copia: ${long(key(new Date(t)))}.` : "Todavía no descargaste ninguna copia."; $("dsafe").showModal(); };
const download = (blob, name) => { const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 6e4); };
/* Valida una entrada que viene de un archivo o de la nube y deja solo los campos conocidos. */
function clean(o) {
  if (typeof o.id !== "string" || !/^[\w-]{8,64}$/.test(o.id) || !["text", "photo", "voice", "video"].includes(o.type) || !/^\d{4}-\d\d-\d\d$/.test(o.date) || key(parse(o.date)) !== o.date) throw Error("entrada");
  const e = { id: o.id, type: o.type, date: o.date, created: Number(o.created) || Date.now(), text: String(o.text ?? "") };
  if (o.type === "voice" || o.type === "video") e.dur = Number(o.dur) || 0;
  if ((o.type === "photo" || o.type === "video") && o.del !== 2) { fromData(o.thumb, "image"); e.thumb = o.thumb; }
  return e;
}
const CHUNK = 3 * 1048576;
$("exp").onclick = async () => {
  $("exp").disabled = true;
  try {
    const parts = [JSON.stringify({ app: "mi-diario", v: 1 }) + "\n"];
    for (const e of all.filter(e => !e.del)) {
      const { up, mup, mnext, mod, del, mime, ...o } = e, more = [];
      if (e.type !== "text") { const b = await read("media", e.id) || await fetchMedia(e.id); 
        // Los videos van en varias líneas, para no armar en memoria un texto enorme.
        if (e.type === "video") { o.chunks = Math.ceil(b.size / CHUNK); for (let i = 0; i < o.chunks; i++) more.push(new Blob([JSON.stringify({ of: e.id, i, data: await toData(b.slice(i * CHUNK, (i + 1) * CHUNK, b.type || "video/mp4")) }) + "\n"])); }
        else o.media = await toData(b); }
      parts.push(new Blob([JSON.stringify(o) + "\n"]), ...more);
    }
    const f = new File(parts, `mi-diario-${key(new Date())}.txt`, { type: "text/plain" });
    const done = () => { try { localStorage.setItem("mi-diario-copia", Date.now()); } catch {} drawCopy(); };
    if (matchMedia("(pointer:coarse)").matches && navigator.canShare?.({ files: [f] })) {
      // Compartir pide un toque propio: el archivo puede tardar en armarse.
      $("send").hidden = false; $("last").textContent = "La copia está lista. Mandala a Drive, a tu mail o a Archivos.";
      $("send").onclick = async () => { try { await navigator.share({ files: [f] }); done(); $("send").hidden = true; $("last").textContent = "Copia enviada."; } catch (x) { if (x.name !== "AbortError") { download(f, f.name); done(); } } };
    } else { download(f, f.name); done(); $("last").textContent = "Copia descargada. Guardala fuera de este dispositivo."; }
  } catch (x) { console.error(x); $("last").textContent = "No se pudo crear la copia."; }
  $("exp").disabled = false;
};
$("imp").onclick = () => $("impf").click();
async function* lines(file) {
  const r = file.stream().getReader(), dec = new TextDecoder(); let buf = [];
  for (;;) {
    const { done, value } = await r.read(), p = (done ? dec.decode() : dec.decode(value, { stream: true })).split("\n");
    buf.push(p[0]);
    for (let i = 1; i < p.length; i++) { yield buf.join(""); buf = [p[i]]; }
    if (done) { yield buf.join(""); return; }
  }
}
$("impf").onchange = async () => {
  const f = $("impf").files[0]; $("impf").value = ""; if (!f) return;
  $("imp").disabled = true; $("last").textContent = "Restaurando…"; let n = 0, head = false, vid = null;
  const have = new Set(all.filter(e => !e.del).map(e => e.id));
  try {
    for await (const l of lines(f)) {
      if (!l.trim()) continue;
      let o = JSON.parse(l);
      if (!head) { if (o.app !== "mi-diario") throw Error("formato"); head = true; continue; }
      let blob = null;
      if (o.of) {
        if (vid?.o.id !== o.of) continue; // de un video que ya estaba
        if (o.i !== vid.parts.length) throw Error("falta una parte");
        vid.parts.push(fromData(o.data, "video")); if (vid.parts.length < vid.o.chunks) continue;
        o = vid.o; blob = new Blob(vid.parts, { type: vid.parts[0].type }); vid = null;
      } else {
        if (vid) throw Error("video cortado");
        if (have.has(o.id)) continue;
        if (o.type === "video") { vid = { o, parts: [] }; continue; }
        if (o.type !== "text") blob = fromData(o.media, o.type === "photo" ? "image" : "audio");
      }
      const e = clean({ ...o, del: 0 }), old = all.find(x => x.id === e.id);
      Object.assign(e, { del: 0, up: old?.up, mup: 0, mod: Math.max(Date.now(), (old?.mod || 0) + 1) });
      await store(e, blob);
      have.add(e.id); all = all.filter(x => x.id !== e.id); all.push(e); n++;
    }
    if (!head) throw Error("vacío"); if (vid) throw Error("video cortado");
    $("last").textContent = n ? `Listo: se ${n === 1 ? "agregó 1 entrada" : `agregaron ${n} entradas`}. Lo que ya tenías sigue igual.` : "Ya tenías todo lo que había en esa copia.";
  } catch (x) { console.error(x); $("last").textContent = !head ? "Ese archivo no es una copia de Mi diario." : `La copia tiene un problema y se cortó. Entradas recuperadas: ${n}.`; }
  index(); draw(); drawCloud(); sync(); persist(); $("imp").disabled = false;
};

/* ---------- Inicio ---------- */
/* Safari no puede volver a leer un Blob de una entrada después de guardarla otra vez, y eso trababa la subida.
   Las miniaturas van como texto; las que quedaron como Blob se pasan al abrir. Si una no se lee, se rehace desde la foto. */
async function fixThumbs() {
  const done = [];
  for (const e of all.filter(e => e.type === "photo" && e.del !== 2 && typeof e.thumb !== "string")) {
    try {
      let t = null; try { t = await toData(e.thumb); fromData(t, "image"); } catch { t = null; }
      if (!t) {
        const u = URL.createObjectURL(await read("media", e.id));
        try { const i = new Image(); i.src = u; await i.decode(); t = await toData(await shrink(i, 320, .75)); } finally { URL.revokeObjectURL(u); }
      }
      e.thumb = t; done.push(e);
    } catch (x) { console.error(x); } // esa queda como estaba; las demás siguen
  }
  if (done.length) await write(en => done.forEach(e => en.put(e))).catch(console.error);
}
function draw() { drawCal(); drawSheet(); drawMem(); drawCopy(); }
function newDay() { const t = key(new Date()); if (t === today) return; const was = sel === today; today = t; if (was && !$("text").value.trim() && !editing) pick(t, false); else draw(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) newDay(); });
setInterval(newDay, 60000);
loadDraft(); draw();
new Promise(ok => addEventListener("DOMContentLoaded", ok)).then(() => read("entries")).then(async r => { all = r.map(e => ({ ...e, mod: e.mod || e.created, del: e.del || 0 })); await fixThumbs(); index(); draw(); startCloud(); }).catch(x => fail("Este navegador no deja guardar datos. ¿Estás en modo privado?", x));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);
