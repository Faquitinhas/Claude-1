// Servidor local con almacenamiento en memoria: node probar.mjs [puerto]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { makeHandler, LIMITS } from "./api.mjs";
export function memStore() {
  const m = new Map();
  return { m, async get(p) { return m.get(p) || null; }, async put(p, d, t, over) { if (!over && m.has(p)) throw Object.assign(Error("existe"), { exists: true }); m.set(p, Buffer.from(d)); },
    async list(pre) { return [...m].filter(([p]) => p.startsWith(pre)).map(([path, b]) => ({ path, size: b.length })); }, async del(ps) { ps.forEach(p => m.delete(p)); } };
}
const MIME = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", png: "image/png", webmanifest: "application/manifest+json" };
export function serve(port, limits = {}) {
  const store = memStore(), api = makeHandler(store, "secreto-local", { ...LIMITS, ...limits }), state = { down: false, api, dir: import.meta.dirname + "/../diario/" };
  const s = createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api") return state.down ? req.destroy() : state.api(req, res);
    const f = u.pathname === "/" ? "index.html" : u.pathname.slice(1).replace(/\.\./g, "");
    try { const b = await readFile(state.dir + f); res.setHeader("content-type", MIME[f.split(".").pop()] || "application/octet-stream"); res.end(b); } catch { res.statusCode = 404; res.end(); }
  });
  return new Promise(ok => s.listen(port, () => ok({ store, state, close: () => { s.closeAllConnections(); s.close(); } })));
}
if (process.argv[1] === import.meta.filename) { const p = +process.argv[2] || 8123; await serve(p); console.log("http://localhost:" + p); }
