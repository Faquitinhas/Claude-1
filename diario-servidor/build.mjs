// Genera .vercel/output (Build Output API): la app estática más la función /api.
import { build } from "esbuild";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const here = import.meta.dirname, out = resolve(process.argv[2] || ".", ".vercel/output"), fn = out + "/functions/api.func";
await rm(out, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
await cp(here + "/../diario", out + "/static", { recursive: true });
await build({ entryPoints: [here + "/index.mjs"], outfile: fn + "/index.mjs", bundle: true, platform: "node", target: "node22", format: "esm", banner: { js: 'import{createRequire}from"node:module";const require=createRequire(import.meta.url);' } });
await writeFile(fn + "/.vc-config.json", JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 60 }));
const headers = {
  "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; media-src blob:; connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "permissions-policy": "microphone=(self)",
};
await writeFile(out + "/config.json", JSON.stringify({ version: 3, routes: [{ src: "/.*", headers, continue: true }, { handle: "filesystem" }] }));
console.log("Listo:", out);
