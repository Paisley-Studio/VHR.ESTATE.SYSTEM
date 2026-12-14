// Zero-dependency preview server for the static site (no /api): `node tools/preview.mjs` → http://127.0.0.1:8793
// Serves files from /public and index.html for every page URL, like Cloudflare Pages does.
// Use `npm run dev` (wrangler) for the full site including the Worker API.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = resolve(dirname(fileURLToPath(import.meta.url)), '../public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const port = Number(process.env.PORT || 8793);

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.startsWith('/api/')) { res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"error":"The API runs with `npm run dev` (wrangler)."}'); return; }
  let file = resolve(join(pub, path));
  if (!file.startsWith(pub)) { res.writeHead(403); res.end(); return; }
  try { if ((await stat(file)).isDirectory()) throw new Error('dir'); } catch {
    // Clean URLs: /estate → estate.html (pre-rendered pages), otherwise the app shell.
    try { await stat(`${file}.html`); file = `${file}.html`; } catch { file = join(pub, 'index.html'); }
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(await readFile(file));
}).listen(port, '127.0.0.1', () => console.log(`Preview: http://127.0.0.1:${port}`));
