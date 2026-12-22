// Primero la red (así siempre llega la última versión) y, sin conexión, lo guardado.
const C = "mi-diario-v3";
const FILES = ["./", "diario.css", "diario.js", "cuenta.js", "manifest.webmanifest", "icon-192.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("mi-diario-") && k !== C).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== "GET" || u.pathname.startsWith("/api") || !(font || u.origin === location.origin)) return;
  const net = () => fetch(e.request).then(r => { if (r.ok || r.type === "opaque") { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; });
  e.respondWith(font ? caches.match(e.request).then(r => r || net())
    : net().catch(async () => await caches.match(e.request) || (e.request.mode === "navigate" && await caches.match("./")) || Response.error()));
});
