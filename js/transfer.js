// Transferir tudo: um pacote cifrado vai pelos envios que já existem; o destino aplica com um toque.
import * as acc from './account.js';
import { SYNC_APPS } from './appsync.js';
import * as bk from './backup.js';
import * as direct from './direct.js';

const PACK = /^transferencia\.([0-9a-f]{32})\.denpack$/;
export const isPack = (name) => PACK.test(name || '');
// O catálogo e os favoritos já viajam pela conta; a área de trabalho de um aparelho não serve no outro.
export const IDS = bk.APPS.map((a) => a.id).filter((id) => id !== 'den');
const ADDS = ['arquivos', 'scanner'];            // o que chega se soma
const MERGED = Object.keys(SYNC_APPS);           // com dados nos dois lados, quem junta é a sincronização
export const SENSITIVE = ['prosperity', 'gestacao'];
const nameOf = (id) => bk.APPS.find((a) => a.id === id)?.name || id;

export async function syncAll() {
  for (const id of MERGED) if (!acc.info()?.apps?.[id]) await acc.setAppSync(id, true);
  await acc.sync();
}

export async function send(to, toName, step) {
  step('Ligando a sincronização');
  await syncAll();
  step('Juntando os dados');
  const apps = (await bk.snapshot(IDS)).filter(bk.countOf);
  if (!apps.length) throw new Error('Não há dados para transferir neste aparelho.');
  const pass = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const file = new File([await bk.seal(apps, pass)], `transferencia.${pass}.denpack`, { type: 'application/octet-stream' });
  if (file.size > direct.MAX) throw new Error('Os dados passam de 5 GB. Apague arquivos grandes em Meus arquivos.');
  const big = file.size > acc.FILE_MAX;
  step('Enviando');
  if (big) await direct.send(file, to, toName); else await acc.sendFile(file, to);
  return { names: apps.map((a) => nameOf(a.id)), size: file.size, big };
}

/* Chegada */
export async function incoming() {
  const out = [];
  for (const d of await acc.listDrops()) if (d.kind === 'arquivo' && !d.mine && isPack(d.name) && !d.got.includes(acc.info().deviceId)) out.push({ key: d.id, from: d.fromName, at: d.at, size: d.size, drop: d });
  for (const k of await direct.stored()) if (k.whole && isPack(k.name)) out.push({ key: k.id, from: k.peer, at: k.at, size: k.size, kept: k });
  return out.sort((a, b) => b.at - a.at);
}

/* Cópia para desfazer, só neste aparelho */
function undoStore(mode, fn) {
  return new Promise((ok, no) => {
    const r = indexedDB.open('azure-den-transferencia', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('undo');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('undo', mode), q = fn(t.objectStore('undo'));
      t.oncomplete = () => { r.result.close(); ok(q?.result); };
      t.onabort = t.onerror = () => { r.result.close(); no(t.error || new Error('Falta espaço neste aparelho.')); };
    };
  });
}
export const undoInfo = async () => { try { const u = await undoStore('readonly', (s) => s.get('last')); return u ? { at: u.at } : null; } catch { return null; } };

export async function apply(item) {
  const blob = item.drop ? await acc.fetchDrop(item.drop) : await direct.assemble(item.kept);
  const name = item.drop ? item.drop.name : item.kept.name;
  const data = await bk.unseal(blob, name.match(PACK)[1]);
  const take = [], skipped = [], synced = [];
  for (const a of data.apps) {
    if (!IDS.includes(a.id)) continue;
    if (MERGED.includes(a.id) && await bk.has(a.id)) { synced.push(nameOf(a.id)); continue; }
    const why = await bk.blockers([a]);
    if (why.length) skipped.push(why.join(' ')); else take.push(a);
  }
  if (take.length) {
    const before = await bk.snapshot(take.map((a) => a.id));
    // Banco que ainda não existia entra vazio na cópia: desfazer precisa esvaziá-lo.
    for (const a of take) {
      const old = before.find((b) => b.id === a.id);
      for (const d of a.dbs) if (!old.dbs.some((x) => x.name === d.name)) old.dbs.push({ ...d, stores: d.stores.map((s) => ({ ...s, keys: [], values: [] })) });
    }
    // Sem cópia para desfazer, nada é alterado.
    await undoStore('readwrite', (s) => s.put({ at: Date.now(), apps: before }, 'last'));
    await bk.restore(take, before, ADDS);
  }
  await syncAll().catch(() => {});
  if (item.drop) await acc.ackDrop(item.drop.id).catch(() => {}); else await direct.discard(item.kept.id);
  return { done: take.map((a) => nameOf(a.id)), synced, skipped };
}

export async function undo() {
  const u = await undoStore('readonly', (s) => s.get('last'));
  if (!u) return;
  await bk.restore(u.apps, await bk.snapshot(u.apps.map((a) => a.id)));
  await undoStore('readwrite', (s) => s.delete('last'));
}
