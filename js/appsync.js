// Sincronização dos dados de dentro dos apps (opcional, por aparelho). Tudo sai cifrado.
// Itens com data de alteração: vale o mais novo. Fotos, anexos e ajustes do app não vão.
export const SYNC_APPS = {
  tarefas: { name: 'Tarefas', db: 'tarefas-app', channel: 'tarefas-app', stores: ['tasks', 'categories', 'notes', 'taskTemplates'],
    // Só nestas a exclusão definitiva é repassada. Tarefas e notas têm lixeira (deletedAt), que já viaja no item.
    hard: ['categories', 'taskTemplates'], copyOnConflict: ['notes'] },
};
const MAX = 140000, MAX_GONE = 5;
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
const write = (db, store, fn) => { const tx = db.transaction(store, 'readwrite'); fn(tx.objectStore(store)); return done(tx); };

/* Há algo aqui ainda não enviado? */
export async function pending(state, digest) {
  for (const [id, app] of Object.entries(SYNC_APPS)) {
    const st = state[id]; if (!st?.on) continue;
    const db = await openApp(app); if (!db) continue;
    try { for (const [k, x] of await readAll(db, app, digest)) if (st.synced[k] !== x.hash && enc.encode(x.text).length <= MAX) return true; } finally { db.close(); }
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
    let changed = false;
    try {
      const local = await readAll(db, app, tools.digest);
      for (let more = true, since = st.cursor; more;) {
        const r = await tools.call('pull', { since });
        for (const row of r.rows) {
          since = row.seq;
          // O que este aparelho mesmo enviou volta na leitura: não é mudança de ninguém.
          if (row.key.startsWith(prefix) && st.sent?.[row.key] !== row.seq) changed = (await merge(db, app, st, local, row, row.key.slice(prefix.length), tools)) || changed;
          st.cursor = Math.max(st.cursor, row.seq);
        }
        more = r.more && r.rows.length > 0;
      }
      const now = await readAll(db, app, tools.digest), out = [], mark = [];
      let big = 0;
      for (const [k, x] of now) {
        if (st.synced[k] === x.hash) continue;
        if (enc.encode(x.text).length > MAX) { big += 1; continue; }
        out.push({ key: prefix + k, data: await tools.seal(x.text, prefix + k) }); mark.push([k, x.hash]);
      }
      // Sumiu daqui. Muitas de uma vez indica restauração ou limpeza: não apaga no outro aparelho.
      const gone = Object.keys(st.synced).filter((k) => !now.has(k));
      const hard = gone.filter((k) => app.hard.includes(k.split(':')[0]));
      if (hard.length <= MAX_GONE) for (const k of hard) out.push({ key: prefix + k, deleted: true, data: '' });
      st.sent = st.sent || {};
      for (let i = 0; i < out.length; i += 10) Object.assign(st.sent, (await tools.call('push', { rows: out.slice(i, i + 10) })).seqs);
      for (const [k, h] of mark) st.synced[k] = h;
      for (const k of gone) delete st.synced[k];
      st.note = big ? `${big} item(ns) grande(s) demais ficaram só neste aparelho.` : '';
      st.count = now.size - big;
    } finally {
      db.close();
      // O app aberto relê a tela.
      if (changed && app.channel && 'BroadcastChannel' in globalThis) { const c = new BroadcastChannel(app.channel); c.postMessage('changed'); c.close(); }
    }
  }
}

async function merge(db, app, st, local, row, k, tools) {
  const cut = k.indexOf(':'), store = k.slice(0, cut), rid = k.slice(cut + 1);
  if (!app.stores.includes(store)) return false;
  const mine = local.get(k);
  const edited = mine && st.synced[k] !== undefined && st.synced[k] !== mine.hash;
  if (row.deleted) {
    if (!app.hard.includes(store) || !mine || edited) return false;
    await write(db, store, (s) => s.delete(rid)); local.delete(k); delete st.synced[k]; return true;
  }
  let value, text;
  try { text = await tools.open(row.data, row.key); value = JSON.parse(text); } catch { return false; }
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
