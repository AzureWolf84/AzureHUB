// A versão de teste acabou: apaga só o cache dela, leva as janelas abertas ao endereço principal e se remove.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('azure-denteste-')) await caches.delete(k);
  await self.clients.claim();
  const open = await self.clients.matchAll({ type: 'window' });
  await self.registration.unregister();
  for (const c of open) await c.navigate(new URL('../', self.registration.scope).href).catch(() => {});
})()));
