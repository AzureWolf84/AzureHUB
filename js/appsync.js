// Sincronização dos dados de dentro dos apps (opcional, por aparelho). Tudo sai cifrado.
// Itens com data de alteração: vale o mais novo. Fotos, anexos e ajustes do app não vão.
export const SYNC_APPS = {
  tarefas: { name: 'Tarefas', db: 'tarefas-app', channel: 'tarefas-app', stores: ['tasks', 'categories', 'notes', 'taskTemplates'],
    // Só nestas a exclusão definitiva é repassada. Tarefas e notas têm lixeira (deletedAt), que já viaja no item.
    hard: ['categories', 'taskTemplates'], copyOnConflict: ['notes'] },
  // A Garagem guarda tudo num documento só; cada registro vai separado. Exclusões não são repassadas.
  garagem: { name: 'Garagem', doc: 'civicGarageData_v1', channel: 'garagem-familia-sync', hard: [], copyOnConflict: [],
    stores: ['vehicles', 'maintenance', 'fuel', 'expenses', 'plannedServices', 'odometers', 'recurring', 'checklist', 'readings', 'timedRuns', 'tracks', 'routes'],
    // Tipos que entraram depois: o que a conta já tem deles é relido uma vez (só deles, para não trazer de volta o que foi apagado).
    added: ['tracks', 'routes'],
    hint: 'Pistas e rotas levam o traçado dos seus caminhos (GPS), cifrado. Fotos, anexos, documentos, músicas, chefes, moedas e ajustes ficam em cada aparelho. Exclusão: apague nos dois.' },
  // O Ponto monta o pacote e faz a mesclagem (o livro de integridade é dele). Aqui só se transporta.
  ponto: { name: 'Registro de Ponto', db: 'ponto-den', stores: ['caixa'], inbox: true, me: 'ponto-aparelho', flag: 'azure-den.sync.ponto', hard: [], copyOnConflict: [],
    hint: 'Sem fotos, anexos e ajustes. O que chegar é confirmado dentro do Ponto. Exclusões não são repassadas.' },
  // Mesmo esquema: o Registro monta a cópia do aparelho e faz a junção, porque os dias fechados têm códigos encadeados.
  trabalhos: { name: 'Registro de Trabalhos', db: 'trabalhos-den', stores: ['caixa'], inbox: true, me: 'trabalhos-aparelho', flag: 'azure-den.sync.trabalhos', hard: [], copyOnConflict: [],
    hint: 'Dados do trabalho passam a sair do aparelho, cifrados: confirme antes se a empresa permite. Fotos e arquivos não vão. Ligue também no Registro, em Ajustes, Aparelhos.' },
};
Object.assign(SYNC_APPS, {
  // Um registro por dia (chave: data). Mescla campo a campo: preenchimentos feitos em aparelhos diferentes se somam.
  gestacao: { name: 'GestaçãoCare (dados de saúde)', db: 'GestacaoCareDB', stores: ['daily_records'], key: 'date', hard: [], copyOnConflict: [], merge: mergeDay,
    hint: 'Os dados de saúde passam a sair do aparelho, cifrados. Metas e ajustes não vão. Apagar um dia ou um campo não é repassado: apague nos dois. Depois de sincronizar, feche e abra o app.' },
  // Jogos: não há data de alteração, então junta pelo progresso.
  racing: { name: 'Racing 2D', stores: ['progresso', 'recorde'], kv: true, noCount: true, hard: [], copyOnConflict: [], merge: mergeRacing,
    hint: 'Nível, pistas, créditos, campeonato e recorde. Cor, som e câmbio ficam em cada aparelho.' },
  warrior: { name: 'World Warrior', stores: ['trofeus', 'placar'], kv: true, noCount: true, hard: [], copyOnConflict: [], merge: mergeWarrior,
    hint: 'Troféus e os 5 melhores placares.' },
});

const blank = (v) => v === null || v === undefined || v === '';
/* Vale o mais novo, mas campo vazio nunca apaga campo preenchido. */
function mergeDay(mine, theirs) {
  const a = mine.updatedAt || '', b = theirs.updatedAt || '';
  const mineWins = a !== b ? a > b : JSON.stringify(mine) > JSON.stringify(theirs);
  const win = mineWins ? mine : theirs, lose = mineWins ? theirs : mine;
  const value = { ...win };
  for (const [k, v] of Object.entries(lose)) if (blank(value[k]) && !blank(v)) value[k] = v;
  return value;
}
/* Dia com dois valores diferentes no mesmo campo, preenchidos sem um ver o do outro. */
const clashes = (a, b) => Object.keys(a).some((k) => !['createdAt', 'updatedAt'].includes(k) && !blank(a[k]) && !blank(b[k]) && a[k] !== b[k]);
function mergeRacing(mine, theirs, { conflict }) {
  if (mine.id === 'recorde') return { id: 'recorde', best: Math.max(mine.best || 0, theirs.best || 0) };
  const rank = (v) => (v.unlocked || 0) * 1000 + (v.level || 0) + (v.nitroLv || 0);
  // Créditos se gastam: vale o lado que mudou; se os dois mudaram, o mais avançado (empate: o maior saldo).
  let lead = theirs;
  if (conflict) lead = rank(mine) !== rank(theirs) ? (rank(mine) > rank(theirs) ? mine : theirs)
    : (mine.credits || 0) >= (theirs.credits || 0) ? mine : theirs;
  const top = (k) => Math.max(mine[k] || 0, theirs[k] || 0);
  return { id: 'progresso', level: top('level'), nitroLv: top('nitroLv'), unlocked: top('unlocked'), credits: lead.credits || 0, champ: lead.champ || null };
}
function mergeWarrior(mine, theirs) {
  const list = [...(mine.list || []), ...(theirs.list || [])];
  if (mine.id === 'trofeus') return { id: 'trofeus', list: [...new Set(list)].sort() };
  const unique = new Map(list.map((x) => [`${x.score}|${x.name}`, x]));
  return { id: 'placar', list: [...unique.entries()].sort(([ka, a], [kb, b]) => b.score - a.score || (ka < kb ? -1 : 1)).slice(0, 5).map(([, x]) => x) };
}
// Referências a arquivos: só existem no aparelho de origem.
const LOCAL_FIELDS = ['photoBlobId', 'photoDataUrl', 'attachments'];
// Item grande vai comprimido e em partes, em quantos envios precisar (teto: cerca de 10 MB já comprimido).
const MAX = 140000, MAX_PARTS = 100, PER_CALL = 10, MAX_GONE = 5, FORMAT = 2;
const enc = new TextEncoder();
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error || new Error('Gravação interrompida')); });

/* Acesso aos dados de um app. Nunca cria o que o app ainda não criou. */
async function openApp(app) {
  if (app.doc) return openDoc(app);
  if (app.kv) return openKeys(KEYS[app.name]);
  if (!(await indexedDB.databases()).some((d) => d.name === app.db)) return null;
  const db = await req(indexedDB.open(app.db));
  db.onversionchange = () => db.close();
  if (!app.stores.every((s) => db.objectStoreNames.contains(s))) { db.close(); return null; }
  const write = (store, fn) => { const tx = db.transaction(store, 'readwrite'); fn(tx.objectStore(store)); return done(tx); };
  if (app.inbox) return openBox(db, write, app.me);
  return {
    rows: async (s) => req(db.transaction(s).objectStore(s).getAll()),
    put: (s, v) => write(s, (os) => os.put(v)),
    del: (s, id) => write(s, (os) => os.delete(id)),
    close: () => db.close(),
    changed: () => { if (app.channel && 'BroadcastChannel' in globalThis) { const c = new BroadcastChannel(app.channel); c.postMessage('changed'); c.close(); } },
  };
}
/* Caixa de entrada e saída: cada aparelho publica o seu pacote e guarda o dos outros para o app revisar. */
function openBox(db, write, key) {
  const me = () => localStorage.getItem(key);
  return {
    rows: async () => { const out = await req(db.transaction('caixa').objectStore('caixa').get('saida')); return out && me() ? [{ id: me(), sha: out.sha, texto: out.texto }] : []; },
    put: async (s, v) => { if (v.id !== me()) await write(s, (os) => os.put({ id: `entrada:${v.id}`, sha: v.sha, texto: v.texto })); },
    del: async () => {},
    close: () => db.close(),
    changed: () => {},
  };
}
/* Jogos: valores soltos no localStorage, apresentados como um registro por assunto. */
const json = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const keep = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const list = (key) => ({
  read: () => { const v = json(key); return Array.isArray(v) && v.length ? { list: v } : null; },
  write: (v) => keep(key, v.list),
});
const KEYS = {
  'Racing 2D': {
    progresso: {
      read: () => { const s = json('r2save'); return s ? { level: s.level || 1, nitroLv: s.nitroLv || 1, unlocked: s.unlocked || 0, credits: s.credits || 0, champ: s.champ || null } : null; },
      // Só os campos de progresso: preferências do aparelho ficam como estão.
      write: ({ id, ...v }) => keep('r2save', { ...json('r2save'), ...v }),
    },
    recorde: {
      read: () => { const n = Number(localStorage.getItem('r2best')); return n > 0 ? { best: n } : null; },
      write: (v) => localStorage.setItem('r2best', String(v.best)),
    },
  },
  'World Warrior': { trofeus: list('ww16_trophies'), placar: list('ww16_scores') },
};
function openKeys(map) {
  return {
    rows: async (s) => { const v = map[s].read(); return v ? [{ id: s, ...v }] : []; },
    put: async (s, v) => map[s].write(v),
    del: async () => {},
    close: () => {},
    changed: () => {},
  };
}
const shared = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => !LOCAL_FIELDS.includes(k)));
function openDoc(app) {
  const load = () => { try { const d = JSON.parse(localStorage.getItem(app.doc)); return d?.schemaVersion === 1 && Array.isArray(d.vehicles) ? d : null; } catch { return null; } };
  if (!load()) return null;
  const rev = `${app.doc}_rev`;
  return {
    rows: async (s) => (load()?.[s] || []).filter((v) => v && typeof v === 'object').map(shared),
    // Relê na hora de gravar: o app aberto pode ter salvado algo no meio. O número de revisão faz ele recarregar.
    put: async (s, v) => {
      const d = load(); if (!d) throw new Error('dados ilegíveis');
      const list = Array.isArray(d[s]) ? d[s] : (d[s] = []), i = list.findIndex((x) => x?.id === v.id);
      const kept = i < 0 ? {} : Object.fromEntries(Object.entries(list[i]).filter(([k]) => LOCAL_FIELDS.includes(k)));
      if (i < 0) list.push({ ...v }); else list[i] = { ...v, ...kept };
      localStorage.setItem(app.doc, JSON.stringify(d));
      localStorage.setItem(rev, String((Number(localStorage.getItem(rev)) || 0) + 1));
    },
    del: async () => {},
    close: () => {},
    changed: () => { if ('BroadcastChannel' in globalThis) { const c = new BroadcastChannel(app.channel); c.postMessage({ rev: Number(localStorage.getItem(rev)) }); c.close(); } },
  };
}
async function readAll(db, app, digest) {
  const out = new Map();
  for (const s of app.stores) for (const v of await db.rows(s)) {
    const rid = v?.[app.key || 'id'];
    if (typeof rid !== 'string' || rid.length > 80) continue;
    const text = JSON.stringify(v);
    out.set(`${s}:${rid}`, { value: v, text, hash: await digest(text) });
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
      const old = st.cursor || 0, fresh = app.added && st.added !== app.added.join() ? app.added : null;
      for (let more = true, since = fresh ? 0 : st.cursor; more;) {
        const r = await tools.call('pull', { since });
        for (const row of r.rows) {
          since = row.seq; seen = Math.max(seen, row.seq);
          if (!row.key.startsWith(prefix)) continue;
          const k = row.key.slice(prefix.length);
          if (k.startsWith('~')) parts.set(k, row);
          else if (row.seq <= old && !fresh?.includes(k.split(':')[0])) continue; // já lido antes
          // O que este aparelho mesmo enviou volta na leitura: não é mudança de ninguém.
          else if (st.sent?.[row.key] !== row.seq) changed = (await merge(db, app, st, local, row, k, tools, parts)) || changed;
        }
        more = r.more && r.rows.length > 0;
      }
      // Só avança depois de ler tudo: partes e item não podem ficar em passadas diferentes.
      st.cursor = seen;
      if (app.added) st.added = app.added.join();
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
      st.note = big.length ? `Grande(s) demais, só neste aparelho: ${big.join(', ')}.`
        : st.clash?.length ? `Confira: preenchido diferente nos dois aparelhos, valeu o mais recente (${st.clash.join(', ')}).` : '';
      st.count = app.inbox || app.noCount ? undefined : now.size - big.length;
    } finally {
      db.close();
      // O app aberto relê a tela.
      if (changed) db.changed();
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
    await db.del(store, rid); local.delete(k); delete st.synced[k]; return true;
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
  if (value?.[app.key || 'id'] !== rid) return false;
  const hash = await tools.digest(text);
  if (mine?.hash === hash) { st.synced[k] = hash; return false; }
  const conflict = mine && (edited || st.synced[k] === undefined);
  if (mine && app.merge) {
    // Junta os dois; se o resultado difere do que chegou, é enviado logo abaixo.
    const merged = app.merge(mine.value, value, { conflict }), mergedText = JSON.stringify(merged);
    if (conflict && app.merge === mergeDay && clashes(mine.value, value)) st.clash = [...new Set([...(st.clash || []), rid.split('-').reverse().join('/')])].slice(-5);
    st.synced[k] = hash;
    if (mergedText === mine.text) return false;
    await db.put(store, merged); local.set(k, { value: merged, text: mergedText, hash: await tools.digest(mergedText) });
    return true;
  }
  if (st.synced[k] === hash) return false;
  const keepMine = conflict && (mine.value.updatedAt || '') >= (value.updatedAt || '');
  if (conflict && app.copyOnConflict.includes(store)) {
    const loser = keepMine ? value : mine.value;
    const copy = { ...loser, id: `${rid.slice(0, 60)}-c${(await tools.digest(JSON.stringify(loser))).slice(0, 8)}`, title: `${loser.title || 'Nota'} (conflito)`.slice(0, 120), taskId: null };
    await db.put(store, copy);
  }
  // Se o daqui vence, fica marcado como alterado e é enviado logo abaixo.
  st.synced[k] = hash;
  if (keepMine) return conflict && app.copyOnConflict.includes(store);
  await db.put(store, value); local.set(k, { value, text, hash });
  return true;
}
