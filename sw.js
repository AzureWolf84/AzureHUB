const CACHE = 'azure-hub-v7';
const INBOX = 'azure-hub-share-inbox';
const SHELL = [
  './index.html',
  './manifest.json',
  './app.js',
  './supabase-client.js',
  './presence.js',
  './transfers.js',
  './p2p.js',
  './push.js',
  './share.js',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShareTarget(event.request));
    return;
  }
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((hit) => {
      const net = fetch(event.request).then((res) => {
        caches.open(CACHE).then((c) => c.put(event.request, res.clone()));
        return res;
      });
      return hit || net;
    })
  );
});

async function handleShareTarget(request) {
  const form = await request.formData();
  const cache = await caches.open(INBOX);
  const files = [];
  for (const f of form.getAll('files')) {
    if (!(f instanceof File) || f.size === 0) continue;
    const id = crypto.randomUUID();
    await cache.put('./__share_file__/' + id, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }));
    files.push({ id, name: f.name, type: f.type, size: f.size });
  }
  const meta = {
    title: String(form.get('title') || ''),
    text: String(form.get('text') || ''),
    url: String(form.get('url') || ''),
    files
  };
  await cache.put('./__share_meta__', new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
  return Response.redirect('./index.html?shared=1', 303);
}

self.addEventListener('push', (event) => {
  let data = { title: 'Azure HUB', body: 'Novo conteúdo disponível', url: './index.html' };
  try { if (event.data) data = { ...data, ...event.data.json() }; } catch (_) {}
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      tag: 'azure-hub',
      renotify: true,
      data: { url: data.url }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || './index.html';
  const target = /^https?:\/\//i.test(raw) ? raw : new URL(raw, self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (!/^https?:\/\//i.test(raw) && c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
