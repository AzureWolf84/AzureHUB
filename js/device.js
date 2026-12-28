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
  // Pede ao navegador para não descartar a lista de pastas quando faltar espaço.
  navigator.storage?.persist?.().catch(() => {});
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
async function clone(source, dir, name, tick) {
  if (source.kind === 'file') { const made = await put(dir, name, await source.getFile()); tick?.('copiados'); return made; }
  const made = await dir.getDirectoryHandle(name, { create: true });
  try { for await (const child of source.values()) await clone(child, made, child.name, tick); }
  catch (e) { await dir.removeEntry(name, { recursive: true }).catch(() => {}); throw e; }
  return made;
}
const list = async (dir) => { const out = []; for await (const h of dir.values()) out.push(h); return out; };

/* Mover sem copiar: onde o navegador tem move() para arquivos, é instantâneo e não pede espaço extra.
   Pastas não têm move(), então a árvore é recriada e os arquivos são movidos um a um. Se o primeiro já
   falhar, nada saiu do lugar e o chamador usa a cópia. Se falhar depois, o que foi movido volta. */
async function nativeMove(parent, handle, target, name, tick) {
  if (typeof handle.move !== 'function' && handle.kind === 'file') return false;
  if (handle.kind === 'file') {
    try { await handle.move(target, name); } catch { return false; }
    tick?.('movidos'); return true;
  }
  if (typeof globalThis.FileSystemFileHandle?.prototype?.move !== 'function') return false;
  const moved = [], emptied = [];
  const walk = async (from, to) => {
    for (const child of await list(from)) {
      if (child.kind === 'directory') { await walk(child, await to.getDirectoryHandle(child.name, { create: true })); emptied.push([from, child.name]); }
      else { const old = child.name; await child.move(to, old); moved.push([child, from, old]); tick?.('movidos'); }
    }
  };
  const made = await target.getDirectoryHandle(name, { create: true });
  try { await walk(handle, made); }
  catch (e) {
    let stuck = 0;
    for (const [file, from, old] of moved) await file.move(from, old).catch(() => { stuck++; });
    if (stuck) throw new Error(`A operação parou no meio. Parte dos arquivos de "${handle.name}" ficou em "${name}". Nada foi apagado.`);
    await target.removeEntry(name, { recursive: true }).catch(() => {});
    if (!moved.length) return false;
    throw e;
  }
  // Só pastas já vazias: removeEntry sem "recursive" se recusa a apagar o que tiver conteúdo.
  for (const [from, child] of emptied) await from.removeEntry(child);
  await parent.removeEntry(handle.name);
  return true;
}
// Leva um item para outra pasta com um nome livre: move quando dá, senão copia, confere e apaga a origem.
async function relocate(parent, handle, target, name, tick) {
  const old = handle.name, folder = handle.kind === 'directory';
  if (await nativeMove(parent, handle, target, name, tick)) return;
  await clone(handle, target, name, tick);
  await parent.removeEntry(old, { recursive: folder });
}
// items: [{ handle, parent }]. cut tira da origem só depois que o item chegou inteiro ao destino.
export async function paste(items, dir, cut, tick) {
  let done = 0;
  for (const { handle, parent } of items) {
    if (cut && (await parent.isSameEntry(dir))) continue;
    if (handle.kind === 'directory' && (await handle.resolve(dir)) !== null) throw new Error(`Não dá para colar "${handle.name}" dentro dela mesma.`);
    const name = await freeName(dir, handle.name);
    if (cut) await relocate(parent, handle, dir, name, tick); else await clone(handle, dir, name, tick);
    done++;
  }
  return done;
}
const child = (dir, name, folder) => (folder ? dir.getDirectoryHandle(name) : dir.getFileHandle(name));
export async function rename(parent, handle, wanted, tick) {
  const clean = fs.cleanName(wanted);
  if (!clean || clean === handle.name) return;
  const folder = handle.kind === 'directory';
  // Só troca de maiúsculas: passa por um nome provisório, senão a cópia cairia em cima do original.
  if (clean.toLowerCase() === handle.name.toLowerCase()) {
    const temp = await freeName(parent, `${handle.name}.renomeando`);
    await relocate(parent, handle, parent, temp, tick);
    await relocate(parent, await child(parent, temp, folder), parent, clean, tick);
    return;
  }
  await relocate(parent, handle, parent, await freeName(parent, clean), tick);
}
export const remove = (parent, name) => parent.removeEntry(name, { recursive: true });

/* Lixeira das pastas do aparelho: uma subpasta visível dentro da própria pasta aberta.
   Cada item fica em <id>/item/<nome>, com <id>/origem.json dizendo de onde saiu. Nada é apagado sozinho. */
export const TRASH = 'Lixeira do Den';
const tidy = async (bin, id) => {
  const slot = await bin.getDirectoryHandle(id);
  await slot.removeEntry('item').catch(() => {});
  if (!(await list(slot)).some((h) => h.kind === 'directory')) { await slot.removeEntry('origem.json').catch(() => {}); await bin.removeEntry(id).catch(() => {}); }
};
// path: nomes das pastas entre a raiz aberta e a pasta onde o item está.
export async function toTrash(root, path, parent, handle, tick) {
  const bin = await root.getDirectoryHandle(TRASH, { create: true });
  const id = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`, slot = await bin.getDirectoryHandle(id, { create: true });
  try {
    // A anotação vai antes: se algo parar no meio, ainda dá para saber de onde o item veio.
    await put(slot, 'origem.json', new Blob([JSON.stringify({ path, name: handle.name, kind: handle.kind, at: Date.now() })]));
    await relocate(parent, handle, await slot.getDirectoryHandle('item', { create: true }), handle.name, tick);
  } catch (e) { await tidy(bin, id).catch(() => {}); throw e; }
}
export async function trashed(root) {
  let bin;
  try { bin = await root.getDirectoryHandle(TRASH); } catch { return []; }
  const out = [];
  for (const slot of await list(bin)) {
    if (slot.kind !== 'directory') continue;
    try {
      const info = JSON.parse(await (await (await slot.getFileHandle('origem.json')).getFile()).text());
      const handle = await child(await slot.getDirectoryHandle('item'), info.name, info.kind === 'directory');
      out.push({ id: slot.name, name: info.name, path: info.path.map(String), at: info.at, type: info.kind === 'directory' ? 'folder' : 'file', handle });
    } catch { /* sobra incompleta: sai no esvaziar */ }
  }
  return out.sort((a, b) => b.at - a.at);
}
export async function restore(root, entry, tick) {
  let dir = root;
  for (const part of entry.path) {
    try { dir = await dir.getDirectoryHandle(part, { create: true }); }
    catch { throw new Error(`Não consegui recriar a pasta "${part}". O item continua na lixeira.`); }
  }
  const bin = await root.getDirectoryHandle(TRASH), item = await (await bin.getDirectoryHandle(entry.id)).getDirectoryHandle('item');
  await relocate(item, entry.handle, dir, await freeName(dir, entry.name), tick);
  await tidy(bin, entry.id).catch(() => {});
}
export const purge = async (root, id) => (await root.getDirectoryHandle(TRASH)).removeEntry(id, { recursive: true });
export const emptyTrash = (root) => root.removeEntry(TRASH, { recursive: true });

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
