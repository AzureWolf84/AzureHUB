// Pastas reais do aparelho, só as que a pessoa escolher. Nada sai do aparelho.
// Regra de segurança: nunca sobrescrever, e só apagar a origem depois de conferir a cópia.
import * as fs from './files.js';

export const supported = () => typeof window.showDirectoryPicker === 'function';

let db = null;
const open = () => db || (db = new Promise((ok, no) => {
  const r = indexedDB.open('azure-den-aparelho', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('roots', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); };
}));
async function run(mode, fn) {
  const d = await open();
  return new Promise((ok, no) => { const t = d.transaction('roots', mode), q = fn(t.objectStore('roots')); t.oncomplete = () => ok(q?.result); t.onabort = t.onerror = () => no(t.error); });
}
export const roots = async () => (await run('readonly', (s) => s.getAll())).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
export async function pick() {
  const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
  for (const r of await roots()) if (await r.handle.isSameEntry(handle)) return r;
  const root = { id: crypto.randomUUID(), name: handle.name || 'Pasta', handle };
  await run('readwrite', (s) => { s.put(root); });
  return root;
}
export const forget = (id) => run('readwrite', (s) => { s.delete(id); });
// O navegador pode pedir de novo a permissão; o pedido só vale em resposta a um toque.
export async function allowed(handle, ask) {
  if (!handle.queryPermission) return true;
  const mode = { mode: 'readwrite' };
  if ((await handle.queryPermission(mode)) === 'granted') return true;
  return !!ask && (await handle.requestPermission(mode)) === 'granted';
}

export async function children(dir) {
  const out = [];
  for await (const handle of dir.values()) {
    const row = { name: handle.name, type: handle.kind === 'directory' ? 'folder' : 'file', size: 0, at: 0, handle };
    if (handle.kind === 'file') {
      try { const f = await handle.getFile(); row.size = f.size; row.at = f.lastModified; row.mime = f.type; } catch { /* arquivo que o sistema não deixa ler */ }
    }
    out.push(row);
  }
  return out;
}
// O armazenamento do celular não distingue maiúsculas: compara do mesmo jeito.
async function freeName(dir, name) {
  const taken = [];
  // O id precisa existir: fs.freeName descarta a entrada cujo id seja igual ao do próprio item (indefinido).
  for await (const h of dir.values()) taken.push({ id: h.name, parent: '', name: h.name });
  return fs.freeName(taken, '', fs.cleanName(name) || 'arquivo');
}
export async function mkdir(dir, name) {
  if (!fs.cleanName(name)) return null;
  return dir.getDirectoryHandle(await freeName(dir, name), { create: true });
}
async function put(dir, name, blob) {
  const handle = await dir.getFileHandle(name, { create: true });
  try {
    const out = await handle.createWritable();
    await blob.stream().pipeTo(out);
    if ((await handle.getFile()).size !== blob.size) throw new Error(`A cópia de "${name}" ficou incompleta.`);
  } catch (e) { await dir.removeEntry(name).catch(() => {}); throw e; }
  return handle;
}
// Cria um arquivo novo sem nunca tocar no que já existe.
export async function create(dir, name, blob) { return put(dir, await freeName(dir, name), blob); }
export async function write(handle, blob) {
  const out = await handle.createWritable();   // só substitui o original quando o fechamento dá certo
  await blob.stream().pipeTo(out);
}
// Copia um arquivo ou uma pasta inteira. Se falhar no meio, apaga só o que ela mesma criou.
async function clone(source, dir, name) {
  if (source.kind === 'file') return put(dir, name, await source.getFile());
  const made = await dir.getDirectoryHandle(name, { create: true });
  try { for await (const child of source.values()) await clone(child, made, child.name); }
  catch (e) { await dir.removeEntry(name, { recursive: true }).catch(() => {}); throw e; }
  return made;
}
// items: [{ handle, parent }]. cut apaga a origem depois que a cópia de cada item termina inteira.
export async function paste(items, dir, cut) {
  let done = 0;
  for (const { handle, parent } of items) {
    if (cut && (await parent.isSameEntry(dir))) continue;
    if (handle.kind === 'directory' && (await handle.resolve(dir)) !== null) throw new Error(`Não dá para colar "${handle.name}" dentro dela mesma.`);
    await clone(handle, dir, await freeName(dir, handle.name));
    if (cut) await parent.removeEntry(handle.name, { recursive: true });
    done++;
  }
  return done;
}
export async function rename(parent, handle, wanted) {
  const clean = fs.cleanName(wanted);
  if (!clean || clean === handle.name) return;
  // Só troca de maiúsculas: passa por um nome provisório, senão a cópia cairia em cima do original.
  if (clean.toLowerCase() === handle.name.toLowerCase()) {
    const old = handle.name, temp = await freeName(parent, `${old}.renomeando`);
    const middle = await clone(handle, parent, temp); await parent.removeEntry(old, { recursive: true });
    await clone(middle, parent, clean); await parent.removeEntry(temp, { recursive: true });
    return;
  }
  const name = await freeName(parent, clean), old = handle.name;
  await clone(handle, parent, name);
  await parent.removeEntry(old, { recursive: true });
}
export const remove = (parent, name) => parent.removeEntry(name, { recursive: true });

// Do aparelho para Meus arquivos (sempre cópia).
export async function toDen(clip, into) {
  let done = 0;
  const walk = async (handle, entries, path) => {
    if (handle.kind === 'file') { entries.push({ path, blob: await handle.getFile() }); return; }
    entries.push({ path, dir: true });
    for await (const child of handle.values()) await walk(child, entries, [...path, child.name]);
  };
  for (const { handle } of clip.items) {
    if (handle.kind === 'file') await fs.add(into, handle.name, await handle.getFile());
    else { const entries = []; for await (const c of handle.values()) await walk(c, entries, [c.name]); await fs.addTree(into, handle.name, entries); }
    done++;
  }
  return done === 1 ? '1 item copiado' : `${done} itens copiados`;
}
// De Meus arquivos para o aparelho. Recortar manda o original do Den para a lixeira (dá para recuperar).
export async function fromDen(ids, dir, cut) {
  const list = await fs.all();
  let done = 0;
  const out = async (node, into) => {
    if (node.type === 'file') { const blob = await fs.blobOf(node.id); if (!blob) throw new Error(`"${node.name}" não foi encontrado.`); await create(into, node.name, blob); return; }
    const made = await mkdir(into, node.name);
    for (const child of fs.childrenOf(list, node.id)) await out(child, made);
  };
  for (const id of ids) {
    const node = list.find((x) => x.id === id); if (!node || !fs.alive(list, id)) continue;
    await out(node, dir); if (cut) await fs.trash(id); done++;
  }
  return done;
}
