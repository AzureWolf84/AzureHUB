// Banco local do Den. Se o navegador negar o acesso, guarda em memória e avisa quem chamou.
const NAME = 'azure-den', STORES = ['items', 'cache'];
const memory = Object.fromEntries(STORES.map((s) => [s, new Map()]));
export let persistent = true;
const ready = new Promise((ok) => {
  try {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = r.onblocked = () => { persistent = false; ok(null); };
  } catch { persistent = false; ok(null); }
});
async function run(store, mode, fn) {
  const db = await ready;
  if (!db) return null;
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode), q = fn(t.objectStore(store));
    t.oncomplete = () => ok(q?.result); t.onabort = t.onerror = () => no(t.error || new Error('Gravação interrompida'));
  });
}
export async function all(store) { return (await ready) ? run(store, 'readonly', (s) => s.getAll()) : [...memory[store].values()]; }
export async function put(store, ...rows) {
  if (!(await ready)) { for (const r of rows) memory[store].set(r.id, structuredClone(r)); return; }
  await run(store, 'readwrite', (s) => { for (const r of rows) s.put(r); });
}
export async function del(store, id) { if (!(await ready)) memory[store].delete(id); else await run(store, 'readwrite', (s) => { s.delete(id); }); }
