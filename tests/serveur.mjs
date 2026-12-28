// Petit serveur local qui imite GitHub Pages : le site vit sous /PredItems/.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
export function servir(dossier, port = 0) {
  const s = createServer(async (q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (!p.startsWith('/PredItems/')) { r.writeHead(404).end(); return; }
    if (s.refuser?.(p)) { r.writeHead(429, { 'retry-after': '0.15' }).end(); return; } // imite la limite de GitHub Pages, avec une attente courte
    p = normalize(p.slice('/PredItems/'.length)); if (p === '.' || p.endsWith('/')) p = 'index.html';
    try { const b = await readFile(join(s.dossier, p)); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'max-age=600' }).end(b); } catch { r.writeHead(404).end('introuvable'); }
  });
  s.dossier = dossier;
  return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok({ s, url: `http://127.0.0.1:${s.address().port}/PredItems/`, fermer: () => new Promise((f) => { s.closeAllConnections(); s.close(f); }) })));
}
