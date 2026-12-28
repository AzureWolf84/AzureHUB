// Backup local: lê os bancos e chaves de cada app do mesmo endereço, cifra com a senha do dono e restaura. Nada sai do aparelho.
const SECRET = /^sb-|auth|token|senha|secret/i;
const starts = (...p) => (k) => p.some((x) => k.startsWith(x));
export const APPS = [
  { id: 'ponto', name: 'Registro de Ponto', dbs: ['ponto-db'], ls: (k) => k.startsWith('ponto') && k !== 'ponto-aparelho', skipStores: ['handles'] },
  { id: 'tarefas', name: 'Tarefas', dbs: ['tarefas-app'], ls: starts('tarefas') },
  { id: 'garagem', name: 'Garagem', dbs: ['GaragemFamiliaArquivos', 'GaragemMusica', 'GaragemSensores'], ls: (k) => k !== 'garagemShare' && starts('civicGarageData', 'garagem', 'cgCollapsed')(k) },
  { id: 'scanner', name: 'Azure Scanner', dbs: ['azure-scanner'], ls: starts('azure-scanner.') },
  { id: 'prosperity', name: 'Prosperity', dbs: ['prosperity'], ls: (k) => k.startsWith('prosperity.') && k !== 'prosperity.lock',
    connected: async () => (localStorage.getItem('prosperity.auth') ? 'o Prosperity está conectado à nuvem, que é a fonte dos dados. Saia da conta nele para restaurar.' : '') },
  { id: 'tres', name: 'Três Dobras', dbs: ['tres-dobras'], ls: starts('tres-dobras'), skipRows: { meta: (r) => ['pairSecret', 'sync', 'deviceId', 'reminders'].includes(r.key) },
    connected: async () => ((await readRow('tres-dobras', 'meta', 'sync'))?.value ? 'o Três Dobras está sincronizado com o outro aparelho. Desligue a sincronização nele para restaurar.' : '') },
  { id: 'gestacao', name: 'GestaçãoCare (dados de saúde)', dbs: ['GestacaoCareDB'], ls: starts('GestacaoCareDB_') },
  { id: 'racing', name: 'Racing 2D', dbs: [], ls: (k) => k === 'r2save' || k === 'r2best' },
  { id: 'warrior', name: 'World Warrior', dbs: [], ls: starts('ww16_') },
  { id: 'arquivos', name: 'Meus arquivos do Den', dbs: ['azure-den-arquivos'], ls: () => false, count: 'nodes' },
  { id: 'den', name: 'Azure Den (catálogo e preferências)', dbs: ['azure-den'], ls: (k) => k.startsWith('azure-den.') && !k.startsWith('azure-den.lock.'), skipStores: ['cache'] },
];
const byId = new Map(APPS.map((a) => [a.id, a]));
const lsKeys = (app) => Object.keys(localStorage).filter((k) => app.ls(k) && !SECRET.test(k));

/* IndexedDB */
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error || new Error('Gravação interrompida')); });
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const exists = async (name) => (await indexedDB.databases()).some((d) => d.name === name);
function openDb(name, version, upgrade) {
  return new Promise((ok, no) => {
    const r = indexedDB.open(name, version);
    r.onupgradeneeded = () => upgrade?.(r.result);
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = () => no(r.error); r.onblocked = () => no(new Error(`Feche o app que está usando o banco ${name}.`));
  });
}
async function readRow(name, store, key) {
  if (!(await exists(name))) return null;
  const db = await openDb(name);
  try { return db.objectStoreNames.contains(store) ? await req(db.transaction(store).objectStore(store).get(key)) : null; } finally { db.close(); }
}
async function readDb(app, name) {
  const db = await openDb(name);
  try {
    const stores = [];
    for (const s of db.objectStoreNames) {
      const os = db.transaction(s).objectStore(s);
      const schema = { name: s, keyPath: os.keyPath, auto: os.autoIncrement, indexes: [...os.indexNames].map((n) => { const i = os.index(n); return { name: n, keyPath: i.keyPath, unique: i.unique, multi: i.multiEntry }; }) };
      if (app.skipStores?.includes(s)) { stores.push({ ...schema, keys: [], values: [], skipped: true }); continue; }
      const [keys, values] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
      const keep = values.map((v) => !app.skipRows?.[s]?.(v));
      stores.push({ ...schema, keys: keys.filter((_, i) => keep[i]), values: values.filter((_, i) => keep[i]) });
    }
    return { name, version: db.version, stores };
  } finally { db.close(); }
}

/* Coleta */
export async function snapshot(ids) {
  const apps = [];
  for (const id of ids) {
    const app = byId.get(id); if (!app) continue;
    const dbs = [];
    for (const name of app.dbs) if (await exists(name)) dbs.push(await readDb(app, name));
    const ls = Object.fromEntries(lsKeys(app).map((k) => [k, localStorage.getItem(k)]));
    apps.push({ id, ls, dbs });
  }
  return apps;
}
export const countOf = (a) => { const only = APPS.find((x) => x.id === a.id)?.count; return a.dbs.reduce((n, d) => n + d.stores.reduce((m, s) => m + (only && s.name !== only ? 0 : s.values.length), 0), 0) + Object.keys(a.ls).length; };

/* Conversão para texto + blocos binários (fotos e anexos não viram base64) */
const VIEWS = { Uint8Array, Uint8ClampedArray, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array, DataView };
function encode(v, bins) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : { $t: 'n', v: Object.is(v, -0) ? '-0' : String(v) };
  if (v === undefined) return { $t: 'u' };
  if (typeof v === 'bigint') return { $t: 'bi', v: String(v) };
  if (Array.isArray(v)) return v.map((x) => encode(x, bins));
  if (v instanceof Date) return { $t: 'd', v: Number.isNaN(v.getTime()) ? null : v.getTime() };
  if (v instanceof Blob) return { $t: 'b', i: bins.push(v) - 1, type: v.type, name: v instanceof File ? v.name : undefined, mod: v instanceof File ? v.lastModified : undefined };
  if (v instanceof ArrayBuffer) return { $t: 'ab', i: bins.push(new Blob([v])) - 1 };
  if (ArrayBuffer.isView(v)) return { $t: 'ta', c: v.constructor.name, i: bins.push(new Blob([new Uint8Array(v.buffer, v.byteOffset, v.byteLength)])) - 1 };
  if (v instanceof Map) return { $t: 'm', v: [...v].map((p) => encode(p, bins)) };
  if (v instanceof Set) return { $t: 's', v: [...v].map((x) => encode(x, bins)) };
  if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) throw new Error(`Há um dado que não pode ser copiado (${v.constructor?.name || 'desconhecido'}).`);
  const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x, bins)]));
  return '$t' in v ? { $t: 'o', v: Object.entries(o) } : o;
}
async function decode(v, bins) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) { const out = []; for (const x of v) out.push(await decode(x, bins)); return out; }
  const t = v.$t;
  if (t === 'n') return Number(v.v);
  if (t === 'u') return undefined;
  if (t === 'bi') return BigInt(v.v);
  if (t === 'd') return new Date(v.v ?? NaN);
  if (t === 'b') return v.name === undefined ? bins[v.i].slice(0, bins[v.i].size, v.type) : new File([bins[v.i]], v.name, { type: v.type, lastModified: v.mod });
  if (t === 'ab') return bins[v.i].arrayBuffer();
  if (t === 'ta') { const buf = await bins[v.i].arrayBuffer(), C = VIEWS[v.c]; return v.c === 'DataView' ? new DataView(buf) : new C(buf); }
  if (t === 'm') return new Map(await decode(v.v, bins));
  if (t === 's') return new Set(await decode(v.v, bins));
  const out = {};
  for (const [k, x] of t === 'o' ? v.v : Object.entries(v)) Object.defineProperty(out, k, { value: await decode(x, bins), enumerable: true, writable: true, configurable: true });
  return out;
}

/* Cifra: AES-256-GCM em blocos, chave por PBKDF2-SHA256. Qualquer byte alterado ou faltando é recusado. */
const MAGIC = new TextEncoder().encode('AZDEN-BK1'), ITER = 600000, CHUNK = 4 * 1024 * 1024, HEAD = MAGIC.length + 16 + 8;
export const MIN_PASSWORD = 8;
async function keyFrom(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const params = (head, n, last) => { const iv = new Uint8Array(12); iv.set(head.subarray(HEAD - 8)); new DataView(iv.buffer).setUint32(8, n); return { name: 'AES-GCM', iv, additionalData: new Uint8Array([...head, last ? 1 : 0]) }; };
export async function seal(apps, password, when = new Date()) {
  if (password.length < MIN_PASSWORD) throw new Error(`A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.`);
  const bins = [];
  const json = new Blob([JSON.stringify({ format: 1, at: when.toISOString(), apps: encode(apps, bins), sizes: bins.map((b) => b.size) })]);
  const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, json.size);
  const plain = new Blob([len, json, ...bins]);
  const head = new Uint8Array(HEAD); head.set(MAGIC); crypto.getRandomValues(head.subarray(MAGIC.length));
  const key = await keyFrom(password, head.subarray(MAGIC.length, MAGIC.length + 16)), out = [head];
  for (let at = 0, n = 0; at < plain.size; at += CHUNK, n++)
    out.push(new Blob([await crypto.subtle.encrypt(params(head, n, at + CHUNK >= plain.size), key, await plain.slice(at, at + CHUNK).arrayBuffer())]));
  return new Blob(out, { type: 'application/octet-stream' });
}
export async function unseal(file, password) {
  const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
  if (head.length < HEAD || MAGIC.some((b, i) => head[i] !== b)) throw new Error('Este arquivo não é um backup do Azure Den.');
  const key = await keyFrom(password, head.subarray(MAGIC.length, MAGIC.length + 16)), parts = [], step = CHUNK + 16;
  try {
    for (let at = HEAD, n = 0; at < file.size; at += step, n++)
      parts.push(new Blob([await crypto.subtle.decrypt(params(head, n, at + step >= file.size), key, await file.slice(at, at + step).arrayBuffer())]));
  } catch { throw new Error('Senha incorreta ou arquivo danificado.'); }
  const plain = new Blob(parts);
  const len = new DataView(await plain.slice(0, 4).arrayBuffer()).getUint32(0);
  const meta = JSON.parse(await plain.slice(4, 4 + len).text());
  if (meta.format !== 1) throw new Error('Backup de uma versão mais nova do Den. Atualize o app.');
  let at = 4 + len; const bins = meta.sizes.map((s) => { const b = plain.slice(at, at + s); at += s; return b; });
  if (at !== plain.size) throw new Error('Arquivo incompleto.');
  return { at: meta.at, apps: await decode(meta.apps, bins) };
}

// O app já tem alguma coisa neste aparelho?
export async function has(id) {
  const app = byId.get(id); if (!app) return false;
  if (lsKeys(app).length) return true;
  for (const name of app.dbs) if (await exists(name)) return true;
  return false;
}

/* Restauração */
export async function blockers(apps) {
  const out = [];
  for (const a of apps) {
    const app = byId.get(a.id); if (!app) { out.push(`${a.id}: app desconhecido nesta versão do Den.`); continue; }
    const why = await app.connected?.(); if (why) out.push(`${app.name}: ${why}`);
    for (const d of a.dbs) {
      if (!app.dbs.includes(d.name)) { out.push(`${app.name}: o arquivo traz um banco que não pertence ao app.`); continue; }
      if (!(await exists(d.name))) continue;
      const db = await openDb(d.name);
      if (db.version < d.version) out.push(`${app.name}: a versão neste aparelho é mais antiga que a do backup. Abra o app com internet para atualizar.`);
      else if (d.stores.some((s) => !s.skipped && !db.objectStoreNames.contains(s.name))) out.push(`${app.name}: a estrutura dos dados mudou e este backup não serve mais nela.`);
      db.close();
    }
  }
  return out;
}
async function writeDb(app, d, add) {
  const db = await openDb(d.name, (await exists(d.name)) ? undefined : d.version, (fresh) => {
    for (const s of d.stores) { const os = fresh.createObjectStore(s.name, { keyPath: s.keyPath ?? undefined, autoIncrement: s.auto }); for (const i of s.indexes) os.createIndex(i.name, i.keyPath, { unique: i.unique, multiEntry: i.multi }); }
  });
  try {
    const stores = d.stores.filter((s) => !s.skipped && !app.skipStores?.includes(s.name));
    if (!stores.length) return;
    const tx = db.transaction(stores.map((s) => s.name), 'readwrite'), end = done(tx);
    for (const s of stores) {
      const os = tx.objectStore(s.name), skip = app.skipRows?.[s.name];
      const fill = () => s.values.forEach((v, i) => { if (!skip?.(v)) os.put(v, os.keyPath === null ? s.keys[i] : undefined); });
      if (add) { fill(); continue; }
      if (!skip) { os.clear(); fill(); continue; }
      // Mantém as linhas protegidas (chaves de pareamento e sessão) do aparelho atual.
      const k = os.getAllKeys(), all = os.getAll();
      all.onsuccess = () => { all.result.forEach((v, i) => { if (!skip(v)) os.delete(k.result[i]); }); fill(); };
    }
    await end;
  } finally { db.close(); }
}
async function write(a, add) {
  const app = byId.get(a.id);
  for (const d of a.dbs) await writeDb(app, d, add);
  if (!add) for (const k of lsKeys(app)) if (!(k in a.ls)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(a.ls)) if (app.ls(k) && !SECRET.test(k)) localStorage.setItem(k, v);
}
// "before" é o retrato atual dos mesmos apps: se algo falhar no meio, tudo volta a como estava.
// "add": apps em que o que chega se soma ao que já existe, sem apagar.
export async function restore(apps, before, add = []) {
  try { for (const a of apps) await write(a, add.includes(a.id)); }
  catch (e) {
    for (const b of before) await write(b).catch(() => {});
    throw new Error(`A restauração falhou e os dados anteriores foram repostos. ${e.message || ''}`.trim());
  }
}
