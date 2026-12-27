// Jogos do emulador: banco próprio, fora do backup e da sincronização. Os arquivos nunca saem deste aparelho.
const NAME = 'azure-den-jogos', MAX = 8 * 1024 * 1024;
let ready = null;
function db() {
  return ready ||= new Promise((ok, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('games', { keyPath: 'id' }); r.result.createObjectStore('data'); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = r.onblocked = () => { ready = null; no(new Error('Este navegador não deixou guardar jogos.')); };
  });
}
async function run(stores, mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(stores, mode), q = fn(t);
    t.oncomplete = () => ok(q?.result); t.onabort = t.onerror = () => no(t.error || new Error('Sem espaço para guardar.'));
  });
}
// O tipo é conferido pelo conteúdo, não só pela extensão.
export function kindOf(bytes) {
  if (bytes.length > 16 && bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x1a) return 'nes';
  if (bytes.length >= 0x8000 && bytes[0x104] === 0xce && bytes[0x105] === 0xed && bytes[0x106] === 0x66) return (bytes[0x143] & 0x80) ? 'gbc' : 'gb';
  return null;
}
export const list = async () => (await run('games', 'readonly', (t) => t.objectStore('games').getAll())).sort((a, b) => (b.played || b.added) - (a.played || a.added));
export async function add(file) {
  if (file.size > MAX) throw new Error(`${file.name}: maior que 8 MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer()), kind = kindOf(bytes);
  if (!kind) throw new Error(`${file.name}: não é um jogo de NES, Game Boy ou Game Boy Color. Arquivos .zip precisam ser extraídos antes.`);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  const name = file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 80) || 'Jogo';
  await run(['games', 'data'], 'readwrite', (t) => { t.objectStore('games').put({ id: hash, name, kind, size: file.size, added: Date.now() }); t.objectStore('data').put(bytes, `${hash}:rom`); });
  navigator.storage?.persist?.().catch(() => {});
  return name;
}
export const read = (id, part) => run('data', 'readonly', (t) => t.objectStore('data').get(`${id}:${part}`));
export const write = (id, part, value) => run('data', 'readwrite', (t) => { t.objectStore('data').put(value, `${id}:${part}`); });
export async function played(id) {
  const g = await run('games', 'readonly', (t) => t.objectStore('games').get(id));
  if (g) await run('games', 'readwrite', (t) => { t.objectStore('games').put({ ...g, played: Date.now() }); });
}
export const remove = (id) => run(['games', 'data'], 'readwrite', (t) => { t.objectStore('games').delete(id); t.objectStore('data').delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`)); });
