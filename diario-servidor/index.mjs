import { put, get, list, del, BlobNotFoundError } from "@vercel/blob";
import { makeHandler } from "./api.mjs";

const token = process.env.BLOB_READ_WRITE_TOKEN;
const store = {
  async get(path) {
    try {
      const r = await get(path, { access: "private", useCache: false, token });
      return r && Buffer.from(await new Response(r.stream).arrayBuffer());
    } catch (e) { if (e instanceof BlobNotFoundError) return null; throw e; }
  },
  async put(path, data, contentType, allowOverwrite) {
    try { await put(path, data, { access: "private", token, contentType, allowOverwrite, addRandomSuffix: false }); }
    catch (e) { if (/already exists/i.test(e.message)) e.exists = true; throw e; }
  },
  async list(prefix) {
    const out = []; let cursor;
    do { const r = await list({ prefix, cursor, limit: 1000, token }); for (const b of r.blobs) out.push({ path: b.pathname, size: b.size }); cursor = r.hasMore ? r.cursor : null; } while (cursor);
    return out;
  },
  async del(paths) { for (let i = 0; i < paths.length; i += 100) await del(paths.slice(i, i + 100), { token }); },
};
export default makeHandler(store, token);
