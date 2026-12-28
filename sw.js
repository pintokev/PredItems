// Garde toute l'app sur l'appareil. VERSION et FICHIERS sont remplis à la mise en ligne par scripts/assembler.mjs.
const VERSION = 'dev';
const FICHIERS = {};
const CACHE = `preditems-${VERSION}`;
const MANIFESTE = '__fichiers';

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const neuf = await caches.open(CACHE);
  // Les fichiers inchangés sont repris de l'ancienne version : une mise à jour ne retélécharge que le nécessaire.
  const anciens = [];
  for (const nom of await caches.keys()) if (nom.startsWith('preditems-') && nom !== CACHE) { const c = await caches.open(nom), m = await c.match(MANIFESTE); if (m) anciens.push([c, await m.json()]); }
  const file = Object.entries(FICHIERS);
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let x; (x = file.pop()); ) {
      const [url, empreinte] = x;
      if (await neuf.match(url)) continue;
      let r = null;
      for (const [c, m] of anciens) if (m[url] === empreinte) { r = await c.match(url); if (r) break; }
      if (!r) { r = await fetch(url, { cache: 'reload' }); if (!r.ok) throw new Error(`${url} : ${r.status}`); }
      await neuf.put(url, r);
    }
  }));
  await neuf.put(MANIFESTE, new Response(JSON.stringify(FICHIERS)));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const nom of await caches.keys()) if (nom.startsWith('preditems-') && nom !== CACHE) await caches.delete(nom);
  await self.clients.claim();
  for (const c of await self.clients.matchAll()) c.postMessage('pret');
})()));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const cle = u.pathname.endsWith('/') ? `${u.pathname}index.html` : u.pathname;
  e.respondWith(caches.open(CACHE).then((c) => c.match(cle)).then((r) => r || fetch(e.request)));
});
