/* Maia Family Office: service worker.
   Guarda o app pra abrir rápido e offline. Supabase (dados e login) sempre na rede.
   Subir a versão do CACHE a cada mudança de página ou de conta. */

const CACHE = 'maiaoffice-v7';
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
const LOCAL = [
  './', 'index.html', 'config.js', 'banco.js',
  'manifest.webmanifest', 'icon.svg?v=2', 'icon-192.png?v=2', 'icon-512.png?v=2', 'apple-touch-icon.png?v=2',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(LOCAL.map(u => new Request(u, { cache: 'reload' })));
    try { await c.add(SDK); } catch (_) {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname.endsWith('supabase.co')) return;

  // SDK do CDN: cache-first
  if (url.hostname.endsWith('jsdelivr.net')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res;
    })));
    return;
  }

  // app e fontes: rede primeiro, cache só sem internet
  // do próprio site, sempre confere com o servidor (sem isso o navegador segura a versão velha por até 10 min)
  const req = url.origin === self.location.origin ? new Request(e.request.url, { cache: 'no-cache' }) : e.request;
  e.respondWith(
    fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then(hit => hit || caches.match('index.html')))
  );
});
