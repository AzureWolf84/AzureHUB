// Só mexe nos caches do próprio Den: os outros apps dividem este endereço.
const PREFIX = 'azure-den-';
const CACHE = `${PREFIX}1.11.0`;
const OLD_HUB = /^azure-hub-(v\d+|share-inbox)$/;
const FILES = ['./', './index.html', './manifest.json', './css/den.css', './fonts/saira.woff2',
  ...['main', 'prefs', 'theme', 'scene', 'icons', 'db', 'data', 'catalog', 'github', 'screens', 'screens-apps', 'windows', 'day', 'day-example', 'actions', 'screens-day', 'palette', 'wolves', 'backup', 'screens-backup', 'lock', 'screens-rota', 'config', 'account', 'appsync', 'screens-account', 'vendor/qrcode'].map((n) => `./js/${n}.js`),
  ...['icon-180', 'icon-192', 'icon-512', 'icon-maskable-512'].map((n) => `./icons/${n}.png`),
  ...['ponto', 'tarefas', 'prosperity', 'garagem', 'scanner', 'dobras', 'dcisps', 'racing', 'warrior'].flatMap((n) => [`./icons/apps/${n}.webp`, `./shots/${n}.webp`]), './shots/gestacao.webp', './icons/apps/salao.webp'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  // Na troca do Azure HUB antigo pelo Den, assume na hora; depois disso, espera o toque em Atualizar.
  if ((await caches.keys()).some((k) => OLD_HUB.test(k))) await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if ((k.startsWith(PREFIX) && k !== CACHE) || OLD_HUB.test(k)) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' && [scope.pathname, `${scope.pathname}index.html`].includes(url.pathname) ? './index.html' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
