// Só mexe nos caches do próprio Den: os outros apps dividem este endereço.
const PREFIX = 'azure-den-';
const CACHE = `${PREFIX}1.49.0`;
// Núcleos dos consoles são grandes: entram no primeiro uso e sobrevivem às atualizações do Den.
const CORES = `${PREFIX}nucleos-1`;
const OLD_HUB = /^azure-hub-(v\d+|share-inbox)$/;
const FILES = ['./', './index.html', './manifest.json', './css/den.css', './fonts/saira.woff2', './recuperar.html', './css/recuperar.css', './emu/run.html', './emu/run.js', './emu/run.css',
  ...['main', 'prefs', 'theme', 'scene', 'icons', 'db', 'data', 'catalog', 'github', 'screens', 'screens-apps', 'windows', 'day', 'day-example', 'actions', 'screens-day', 'palette', 'wolves', 'backup', 'transfer', 'screens-backup', 'lock', 'screens-rota', 'shell', 'snap', 'desk', 'home', 'widgets', 'size', 'files', 'viewer', 'screens-mine', 'zip', 'openwith', 'system', 'screens-system', 'watch', 'recover', 'config', 'account', 'appsync', 'screens-account', 'screens-files', 'screens-onedrive', 'onedrive', 'fsview', 'editor', 'device', 'screens-device', 'screens-home', 'agenda', 'screens-agenda', 'calc', 'screens-calc', 'player', 'screens-player', 'screens-camera', 'direct', 'camera', 'alerts', 'browser', 'games', 'emu-core', 'emu-pads', 'screens-emu', 'emu-shelf', 'md5', 'ra', 'screens-ra', 'vendor/qrcode', 'vendor/jsnes', 'vendor/gbc'].map((n) => `./js/${n}.js`),
  './js/vendor/pdf.min.mjs', './js/vendor/pdf.worker.min.mjs',
  ...['icon-180', 'icon-192', 'icon-512', 'icon-maskable-512'].map((n) => `./icons/${n}.png`),
  ...['ponto', 'trabalhos', 'tarefas', 'prosperity', 'garagem', 'garagem-safe', 'scanner', 'dobras', 'dcisps', 'racing', 'warrior'].flatMap((n) => [`./icons/apps/${n}.webp`, `./shots/${n}.webp`]), './shots/gestacao.webp', './icons/apps/salao.webp'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  // Na troca do Azure HUB antigo pelo Den, assume na hora; depois disso, espera o toque em Atualizar.
  if ((await caches.keys()).some((k) => OLD_HUB.test(k))) await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if ((k.startsWith(PREFIX) && k !== CACHE && k !== CORES) || OLD_HUB.test(k)) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const screen = e.notification.data || 'arquivos';
    const [open] = (await self.clients.matchAll({ type: 'window' })).filter((c) => c.url.startsWith(self.registration.scope));
    if (open) { await open.focus(); open.postMessage({ open: screen }); } else await self.clients.openWindow(`./index.html${screen === 'arquivos' ? '?envios=1' : ''}#${screen}`);
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
// Menu Compartilhar do Android: guarda o que chegou até a tela Arquivos ler.
async function receiveShare(request) {
  try {
    const form = await request.formData(), box = await caches.open('den-compartilhado');
    for (const k of await box.keys()) await box.delete(k);
    const text = [form.get('title'), form.get('text'), form.get('url')].filter(Boolean).join('\n').slice(0, 8000);
    if (text) await box.put('./compartilhado/texto', new Response(text));
    let i = 0;
    for (const f of form.getAll('files').slice(0, 5)) if (f?.size) await box.put(`./compartilhado/arquivo-${i++}`, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Nome': encodeURIComponent(f.name) } }));
  } catch { /* abre o Den mesmo assim */ }
  return Response.redirect('./index.html?compartilhado=1', 303);
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method === 'POST' && url.pathname === `${scope.pathname}compartilhar`) { e.respondWith(receiveShare(e.request)); return; }
  if (e.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname.startsWith(`${scope.pathname}emu/cores/`)) {
    e.respondWith((async () => {
      const box = await caches.open(CORES), hit = await box.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) await box.put(e.request, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' && [scope.pathname, `${scope.pathname}index.html`].includes(url.pathname) ? './index.html' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
