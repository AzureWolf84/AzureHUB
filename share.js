const INBOX = 'azure-hub-share-inbox';
const META_KEY = './__share_meta__';

export async function readSharedInbox() {
  const cache = await caches.open(INBOX);
  const res = await cache.match(META_KEY);
  if (!res) return null;
  const meta = await res.json();
  const files = [];
  for (const f of meta.files) {
    const r = await cache.match('./__share_file__/' + f.id);
    if (r) files.push({ name: f.name, type: f.type, size: f.size, blob: await r.blob() });
  }
  return { text: meta.text || '', url: meta.url || '', title: meta.title || '', files };
}

export async function clearSharedInbox() {
  const cache = await caches.open(INBOX);
  const meta = await cache.match(META_KEY);
  if (meta) {
    const m = await meta.json();
    for (const f of m.files) await cache.delete('./__share_file__/' + f.id);
  }
  await cache.delete(META_KEY);
}
