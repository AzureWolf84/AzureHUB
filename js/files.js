// Meus arquivos: pastas e arquivos guardados só neste aparelho. Banco próprio, que entra no backup do Den.
export const DB = 'azure-den-arquivos';
export const MAX = 500e6, KEEP = 30 * 864e5;
let db = null;
const open = () => db || (db = new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('nodes', { keyPath: 'id' }); r.result.createObjectStore('blobs', { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); };
  r.onerror = () => { db = null; no(r.error); };
}));
async function run(stores, mode, fn) {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction(stores, mode), q = fn(t);
    t.oncomplete = () => ok(q?.result); t.onabort = t.onerror = () => no(t.error || new Error('Gravação interrompida'));
  });
}
export const all = () => run(['nodes'], 'readonly', (t) => t.objectStore('nodes').getAll());
export const blobOf = async (id) => (await run(['blobs'], 'readonly', (t) => t.objectStore('blobs').get(id)))?.blob || null;
const putNodes = (...rows) => run(['nodes'], 'readwrite', (t) => { for (const r of rows) t.objectStore('nodes').put(r); });

/* Contas com a lista, sem banco */
export const childrenOf = (list, parent) => list.filter((n) => n.parent === parent && !n.trashed).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, 'pt-BR', { numeric: true }) : a.type === 'folder' ? -1 : 1));
export function under(list, id) {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const n of list) if (n.parent === out[i] && !out.includes(n.id)) out.push(n.id);
  return out;
}
export function pathOf(list, id) {
  const out = [];
  for (let n = list.find((x) => x.id === id); n && !out.includes(n); n = list.find((x) => x.id === n.parent)) out.unshift(n);
  return out;
}
export const alive = (list, id) => pathOf(list, id).every((n) => !n.trashed);
export const trashOf = (list) => list.filter((n) => n.trashed).sort((a, b) => b.trashed - a.trashed);
export const expired = (list, now) => list.filter((n) => n.trashed && now - n.trashed > KEEP);
export const cleanName = (name) => String(name).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 120);
// Nome repetido na mesma pasta ganha um número, sem perder a extensão.
export function freeName(list, parent, name, self) {
  const used = new Set(list.filter((n) => n.parent === parent && !n.trashed && n.id !== self).map((n) => n.name.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  let i = 2; while (used.has(`${stem} (${i})${ext}`.toLowerCase())) i++;
  return `${stem} (${i})${ext}`;
}

/* Operações */
const uid = () => crypto.randomUUID();
export async function mkdir(parent, name) {
  const clean = cleanName(name); if (!clean) return null;
  const node = { id: uid(), parent, type: 'folder', name: freeName(await all(), parent, clean), at: Date.now(), trashed: 0 };
  await putNodes(node); return node;
}
export async function add(parent, name, blob) {
  if (blob.size > MAX) throw new Error(`"${name}" passa de 500 MB.`);
  const node = { id: uid(), parent, type: 'file', name: freeName(await all(), parent, cleanName(name) || 'arquivo'), mime: blob.type, size: blob.size, at: Date.now(), trashed: 0 };
  // Os dois juntos: ou o arquivo entra inteiro ou não entra.
  try { await run(['nodes', 'blobs'], 'readwrite', (t) => { t.objectStore('blobs').put({ id: node.id, blob }); t.objectStore('nodes').put(node); }); }
  catch (e) { throw e?.name === 'QuotaExceededError' ? new Error('Falta espaço neste aparelho.') : e; }
  navigator.storage?.persist?.().catch(() => {});
  return node;
}
// Troca o conteúdo de um arquivo (editor de texto).
export async function write(id, blob) {
  const n = (await all()).find((x) => x.id === id);
  if (!n || n.type !== 'file') throw new Error('Este arquivo não existe mais.');
  if (blob.size > MAX) throw new Error(`"${n.name}" passa de 500 MB.`);
  await save([{ node: { ...n, mime: blob.type, size: blob.size, at: Date.now() }, blob }]);
}
export async function favorite(id) { const n = (await all()).find((x) => x.id === id); if (n) await putNodes({ ...n, fav: !n.fav }); }
export async function rename(id, name) {
  const list = await all(), n = list.find((x) => x.id === id), clean = cleanName(name);
  if (n && clean && clean !== n.name) await putNodes({ ...n, name: freeName(list, n.parent, clean, id) });
}
export async function move(id, parent) {
  const list = await all(), n = list.find((x) => x.id === id);
  if (!n || n.parent === parent || (parent && under(list, id).includes(parent))) return;
  await putNodes({ ...n, parent, name: freeName(list, parent, n.name, id) });
}
export async function trash(id, now = Date.now()) { const n = (await all()).find((x) => x.id === id); if (n) await putNodes({ ...n, trashed: now }); }
export async function restore(id) {
  const list = await all(), n = list.find((x) => x.id === id); if (!n) return;
  // Se a pasta de origem também foi para a lixeira ou sumiu, volta para a raiz.
  const parent = n.parent && list.some((x) => x.id === n.parent) && alive(list, n.parent) ? n.parent : '';
  await putNodes({ ...n, parent, trashed: 0, name: freeName(list, parent, n.name, id) });
}
export async function destroy(...ids) {
  const list = await all(), gone = [...new Set(ids.flatMap((id) => under(list, id)))];
  await run(['nodes', 'blobs'], 'readwrite', (t) => { for (const id of gone) { t.objectStore('nodes').delete(id); t.objectStore('blobs').delete(id); } });
}
// Só o que está na lixeira há mais de 30 dias.
export async function purge(now = Date.now()) {
  const old = expired(await all(), now);
  if (old.length) await destroy(...old.map((n) => n.id));
  return old.length;
}

/* Recentes, cópia e árvores inteiras */
export async function touch(id) { const n = (await all()).find((x) => x.id === id); if (n) await putNodes({ ...n, used: Date.now() }); }
export const recent = (list, max = 20) => list.filter((n) => n.type === 'file' && alive(list, n.id)).sort((a, b) => (b.used || b.at) - (a.used || a.at)).slice(0, max);
// Grava vários de uma vez: ou entra tudo ou não entra nada.
async function save(made) {
  try { await run(['nodes', 'blobs'], 'readwrite', (t) => { for (const { node, blob } of made) { if (blob) t.objectStore('blobs').put({ id: node.id, blob }); t.objectStore('nodes').put(node); } }); }
  catch (e) { throw e?.name === 'QuotaExceededError' ? new Error('Falta espaço neste aparelho.') : e; }
}
export async function copy(ids, parent) {
  const list = await all(), made = [], taken = [...list];
  for (const id of ids) {
    const top = list.find((x) => x.id === id); if (!top || !alive(list, id)) continue;
    if (parent && under(list, id).includes(parent)) throw new Error(`Não dá para colar "${top.name}" dentro dela mesma.`);
    const queue = [[top, parent]];
    while (queue.length) {
      const [from, into] = queue.shift(), node = { ...from, id: uid(), parent: into, at: Date.now(), trashed: 0 };
      delete node.used; delete node.fav;
      node.name = freeName(taken, into, from.name); taken.push(node);
      made.push({ node, blob: from.type === 'file' ? await blobOf(from.id) : null });
      if (from.type === 'folder') for (const child of childrenOf(list, from.id)) queue.push([child, node.id]);
    }
  }
  await save(made); return made.length;
}
// Cria a pasta `name` com o conteúdo de um pacote: [{ path: ['a', 'b.txt'], dir, blob }].
export async function addTree(parent, name, entries) {
  const list = await all(), root = { id: uid(), parent, type: 'folder', name: freeName(list, parent, cleanName(name) || 'pasta'), at: Date.now(), trashed: 0 };
  const made = [{ node: root, blob: null }], taken = [], folders = new Map([['', root.id]]);
  const folder = (parts) => {
    let key = '', into = root.id;
    for (const part of parts) {
      key += `/${part}`;
      if (!folders.has(key)) { const node = { id: uid(), parent: into, type: 'folder', name: freeName(taken, into, part), at: root.at, trashed: 0 }; taken.push(node); made.push({ node, blob: null }); folders.set(key, node.id); }
      into = folders.get(key);
    }
    return into;
  };
  for (const e of entries) {
    if (e.dir) { folder(e.path); continue; }
    const into = folder(e.path.slice(0, -1)), node = { id: uid(), parent: into, type: 'file', name: freeName(taken, into, e.path.at(-1)), mime: e.blob.type, size: e.blob.size, at: root.at, trashed: 0 };
    taken.push(node); made.push({ node, blob: e.blob });
  }
  await save(made); return root;
}
