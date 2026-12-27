// Sincronização dos dados de dentro dos apps (opcional, por aparelho). Tudo sai cifrado.
// Itens com data de alteração: vale o mais novo. Fotos, anexos e ajustes do app não vão.
export const SYNC_APPS = {
  tarefas: { name: 'Tarefas', db: 'tarefas-app', channel: 'tarefas-app', stores: ['tasks', 'categories', 'notes', 'taskTemplates'],
    // Só nestas a exclusão definitiva é repassada. Tarefas e notas têm lixeira (deletedAt), que já viaja no item.
    hard: ['categories', 'taskTemplates'], copyOnConflict: ['notes'] },
};
// Item grande vai comprimido e em partes, em quantos envios precisar (teto: cerca de 10 MB já comprimido).
const MAX = 140000, MAX_PARTS = 100, PER_CALL = 10, MAX_GONE = 5, FORMAT = 2;
const enc = new TextEncoder();
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error || new Error('Gravação interrompida')); });

async function openApp(app) {
  // Nunca cria o banco: a estrutura é do próprio app.
  if (!(await indexedDB.databases()).some((d) => d.name === app.db)) return null;
  const db = await req(indexedDB.open(app.db));
  db.onversionchange = () => db.close();
  if (app.stores.every((s) => db.objectStoreNames.contains(s))) return db;
  db.close(); return null;
}
async function readAll(db, app, digest) {
  const out = new Map();
  for (const s of app.stores) for (const v of await req(db.transaction(s).objectStore(s).getAll())) {
    if (typeof v?.id !== 'string' || v.id.length > 80) continue;
    const text = JSON.stringify(v);
    out.set(`${s}:${v.id}`, { value: v, text, hash: await digest(text) });
  }
  return out;
}
async function pipe(bytes, Stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Stream('gzip'))).arrayBuffer()); }
async function pack(text) {
  const z = await pipe(enc.encode(text), CompressionStream); let bin = '';
  for (let i = 0; i < z.length; i += 32768) bin += String.fromCharCode(...z.subarray(i, i + 32768));
  return btoa(bin);
}
const unpack = async (b64) => new TextDecoder().decode(await pipe(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), DecompressionStream));
/* Os registros de um item, que precisam ir juntos. null: não cabe nem comprimido. */
async function rowsOf(prefix, k, x, tools) {
  const one = async (key, text) => ({ key, data: await tools.seal(text, key) });
  if (enc.encode(x.text).length <= MAX) return [await one(prefix + k, x.text)];
  const z = await pack(x.text), n = Math.ceil(z.length / MAX);
  if (n > MAX_PARTS) return null;
  const rid = k.slice(k.indexOf(':') + 1), rows = [];
  for (let i = 0; i < n; i++) rows.push(await one(`${prefix}~${rid}:${i}`, z.slice(i * MAX, (i + 1) * MAX)));
  rows.push(await one(prefix + k, JSON.stringify({ $partes: n, h: x.hash }))); // por último: só vale com todas as partes lá
  return rows;
}
const write = (db, store, fn) => { const tx = db.transaction(store, 'readwrite'); fn(tx.objectStore(store)); return done(tx); };

/* Há algo aqui ainda não enviado? */
export async function pending(state, digest) {
  for (const [id, app] of Object.entries(SYNC_APPS)) {
    const st = state[id]; if (!st?.on) continue;
    const db = await openApp(app); if (!db) continue;
    try { for (const [k, x] of await readAll(db, app, digest)) if (st.synced[k] !== x.hash && st.skip?.[k] !== x.hash) return true; } finally { db.close(); }
  }
  return false;
}

/* Uma passada: recebe, mescla, envia. tools: { call, seal(text,key), open(data,key), digest } */
export async function run(state, tools) {
  for (const [id, app] of Object.entries(SYNC_APPS)) {
    const st = state[id]; if (!st?.on) continue;
    const db = await openApp(app);
    if (!db) { st.note = `Abra o ${app.name} uma vez neste aparelho.`; continue; }
    const prefix = `app:${id}:`;
    // Versão anterior não lia itens em partes: relê a conta uma vez.
    if (st.v !== FORMAT) { st.cursor = 0; st.v = FORMAT; }
    let changed = false;
    try {
      const local = await readAll(db, app, tools.digest);
      const parts = new Map();
      // Partes lidas numa passada anterior (envio longo do outro aparelho): busca de novo.
      let everything;
      parts.fetch = async () => {
        if (everything) return;
        everything = true;
        for (let more = true, since = 0; more;) {
          const r = await tools.call('pull', { since });
          for (const row of r.rows) { since = row.seq; if (row.key.startsWith(`${prefix}~`)) parts.set(row.key.slice(prefix.length), row); }
          more = r.more && r.rows.length > 0;
        }
      };
      let seen = st.cursor;
      for (let more = true, since = st.cursor; more;) {
        const r = await tools.call('pull', { since });
        for (const row of r.rows) {
          since = row.seq; seen = Math.max(seen, row.seq);
          if (!row.key.startsWith(prefix)) continue;
          const k = row.key.slice(prefix.length);
          if (k.startsWith('~')) parts.set(k, row);
          // O que este aparelho mesmo enviou volta na leitura: não é mudança de ninguém.
          else if (st.sent?.[row.key] !== row.seq) changed = (await merge(db, app, st, local, row, k, tools, parts)) || changed;
        }
        more = r.more && r.rows.length > 0;
      }
      // Só avança depois de ler tudo: partes e item não podem ficar em passadas diferentes.
      st.cursor = seen;
      const now = await readAll(db, app, tools.digest), units = [];
      st.sent = st.sent || {}; st.skip = {};
      const big = [];
      for (const [k, x] of now) {
        if (st.synced[k] === x.hash) continue;
        const rows = await rowsOf(prefix, k, x, tools);
        if (rows) units.push({ rows, k, hash: x.hash });
        else { st.skip[k] = x.hash; big.push(x.value.title || x.value.name || 'sem título'); }
      }
      // Sumiu daqui. Muitas de uma vez indica restauração ou limpeza: não apaga no outro aparelho.
      const gone = Object.keys(st.synced).filter((k) => !now.has(k));
      const hard = gone.filter((k) => app.hard.includes(k.split(':')[0]));
      if (hard.length <= MAX_GONE) for (const k of hard) units.push({ rows: [{ key: prefix + k, deleted: true, data: '' }] });
      for (let i = 0; i < units.length;) {
        const sending = [units[i]]; let size = units[i].rows.length;
        for (i += 1; i < units.length && size + units[i].rows.length <= PER_CALL; i += 1) { sending.push(units[i]); size += units[i].rows.length; }
        const rows = sending.flatMap((u) => u.rows);
        for (let j = 0; j < rows.length; j += PER_CALL) Object.assign(st.sent, (await tools.call('push', { rows: rows.slice(j, j + PER_CALL) })).seqs);
        for (const u of sending) if (u.hash) st.synced[u.k] = u.hash;
      }
      for (const k of gone) delete st.synced[k];
      st.note = big.length ? `Grande(s) demais, só neste aparelho: ${big.join(', ')}.` : '';
      st.count = now.size - big.length;
    } finally {
      db.close();
      // O app aberto relê a tela.
      if (changed && app.channel && 'BroadcastChannel' in globalThis) { const c = new BroadcastChannel(app.channel); c.postMessage('changed'); c.close(); }
    }
  }
}

async function merge(db, app, st, local, row, k, tools, parts) {
  const cut = k.indexOf(':'), store = k.slice(0, cut), rid = k.slice(cut + 1);
  if (!app.stores.includes(store)) return false;
  const mine = local.get(k);
  const edited = mine && st.synced[k] !== undefined && st.synced[k] !== mine.hash;
  if (row.deleted) {
    if (!app.hard.includes(store) || !mine || edited) return false;
    await write(db, store, (s) => s.delete(rid)); local.delete(k); delete st.synced[k]; return true;
  }
  let value, text;
  try {
    text = await tools.open(row.data, row.key); value = JSON.parse(text);
    if (value.$partes) {
      const { $partes: n, h } = value;
      const join = async () => {
        const pieces = [];
        for (let i = 0; i < n; i++) { const part = parts.get(`~${rid}:${i}`); pieces.push(await tools.open(part.data, part.key)); }
        const joined = await unpack(pieces.join(''));
        if ((await tools.digest(joined)) !== h) throw new Error('partes');
        return joined;
      };
      try { text = await join(); } catch { await parts.fetch(); text = await join(); }
      value = JSON.parse(text);
    }
  } catch { return false; }
  if (value?.id !== rid) return false;
  const hash = await tools.digest(text);
  if (mine?.hash === hash) { st.synced[k] = hash; return false; }
  if (st.synced[k] === hash) return false;
  const conflict = mine && (edited || st.synced[k] === undefined);
  const keepMine = conflict && (mine.value.updatedAt || '') >= (value.updatedAt || '');
  if (conflict && app.copyOnConflict.includes(store)) {
    const loser = keepMine ? value : mine.value;
    const copy = { ...loser, id: `${rid.slice(0, 60)}-c${(await tools.digest(JSON.stringify(loser))).slice(0, 8)}`, title: `${loser.title || 'Nota'} (conflito)`.slice(0, 120), taskId: null };
    await write(db, store, (s) => s.put(copy));
  }
  // Se o daqui vence, fica marcado como alterado e é enviado logo abaixo.
  st.synced[k] = hash;
  if (keepMine) return conflict && app.copyOnConflict.includes(store);
  await write(db, store, (s) => s.put(value)); local.set(k, { value, text, hash });
  return true;
}
