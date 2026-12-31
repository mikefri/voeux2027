/* Vœux Express 2027 — service worker : app shell + réception du partage système */
const CACHE = 'voeux2027-v2';
const INCOMING = 'voeux2027-incoming';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.allSettled(SHELL.map(u => c.add(u)));   // une icône manquante ne casse pas l'install
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE && k !== INCOMING).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // Google, wa.me, mailto : on ne touche à rien

  /* --- Partage système (Web Share Target) : POST multipart vers ./share-target --- */
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const form = await req.formData();
        const parts = [];
        for (const f of form.getAll('contacts')) {
          if (f && typeof f.text === 'function') parts.push(await f.text());
        }
        const txt = String(form.get('text') || '');
        if (/BEGIN:VCARD/i.test(txt)) parts.push(txt);
        if (parts.length) {
          const c = await caches.open(INCOMING);
          const box = new URL('__incoming', self.registration.scope).href;
          await c.put(box, new Response(parts.join('\n'), {
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          }));
        }
      } catch (err) { /* partage illisible : on ouvre quand même l'app */ }
      return Response.redirect(new URL('?incoming=1', self.registration.scope).href, 303);
    })());
    return;
  }

  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {                             // réseau d'abord, cache en secours
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const fresh = await fetch(req);
        c.put(new URL('index.html', self.registration.scope).href, fresh.clone());
        return fresh;
      } catch (err) {
        return (await c.match(new URL('index.html', self.registration.scope).href)) ||
               (await c.match(new URL('./', self.registration.scope).href)) || Response.error();
      }
    })());
    return;
  }

  e.respondWith((async () => {                               // cache d'abord pour les assets
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if (hit) return hit;
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) c.put(req, fresh.clone());
      return fresh;
    } catch (err) { return Response.error(); }
  })());
});
