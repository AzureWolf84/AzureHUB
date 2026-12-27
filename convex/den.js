// Única porta pública do servidor: todo pedido vem assinado pela chave do aparelho.
// O servidor guarda só dados cifrados no aparelho; a chave de leitura nunca chega aqui.
import { v } from 'convex/values';
import { action, internalMutation, internalQuery } from './_generated/server.js';
import { internal } from './_generated/api.js';

const WINDOW = 5 * 60e3, PAIR_TTL = 2 * 60e3;
// Envios: arquivo até 25 MB (mais o cabeçalho da cifra), 200 MB guardados e 700 MB baixados por mês (plano gratuito).
const DROP = { file: 25e6 + 64, stored: 200e6, month: 700e6, count: 50, data: 40000, textTtl: 7 * 864e5, fileTtl: 864e5 };
const LIMIT = { devices: 12, records: 2000, data: 200000, batch: 20, pull: 50, audit: 500 };
// Operações de quem ainda não é aparelho da conta: a chave vem no pedido e prova a posse dela.
// Resumo (SHA-256) do código de criação, aleatório e longo. Só vale enquanto não existe conta.
const SETUP_HASH = 'b31f86f4d52ae17be257acd1ff3ca90905547e2afb6a2ff8712aaf9f1bb0bb20';
const OPEN = new Set(['create', 'join', 'joinPoll', 'recover']);

const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const str = (x, max, min = 0) => (typeof x === 'string' && x.length >= min && x.length <= max ? x : null);
const fail = (err) => ({ err });

async function verify(keyText, sig, message) {
  try {
    const key = await crypto.subtle.importKey('jwk', JSON.parse(keyText), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64(sig), new TextEncoder().encode(message));
  } catch { return false; }
}

export const call = action({
  args: { op: v.string(), deviceId: v.string(), ts: v.number(), nonce: v.string(), body: v.string(), sig: v.string(), key: v.optional(v.string()) },
  handler: async (ctx, a) => {
    if (a.body.length > LIMIT.batch * (LIMIT.data + 500) || !str(a.deviceId, 64, 16) || !str(a.nonce, 64, 16) || !str(a.op, 20, 1) || (a.key && a.key.length > 400)) return fail('pedido');
    if (!(Math.abs(Date.now() - a.ts) <= WINDOW)) return fail('relogio');
    const key = OPEN.has(a.op) ? a.key : await ctx.runQuery(internal.den.keyOf, { deviceId: a.deviceId });
    if (!key) return fail(OPEN.has(a.op) ? 'pedido' : 'removido');
    if (!(await verify(key, a.sig, [a.op, a.deviceId, a.ts, a.nonce, a.body].join('\n')))) return fail('assinatura');
    return await ctx.runMutation(internal.den.run, { op: a.op, deviceId: a.deviceId, nonce: a.nonce, body: a.body, key });
  },
});

export const keyOf = internalQuery({
  args: { deviceId: v.string() },
  handler: async (ctx, { deviceId }) => (await ctx.db.query('devices').withIndex('by_deviceId', (q) => q.eq('deviceId', deviceId)).unique())?.key || null,
});

const account = (ctx) => ctx.db.query('account').first();
const deviceOf = (ctx, id) => ctx.db.query('devices').withIndex('by_deviceId', (q) => q.eq('deviceId', String(id))).unique();
const pairOf = (ctx, id) => ctx.db.query('pairs').withIndex('by_pairId', (q) => q.eq('pairId', String(id))).unique();

async function log(ctx, who, what) {
  await ctx.db.insert('audit', { at: Date.now(), who, what });
  const old = await ctx.db.query('audit').withIndex('by_at').order('desc').take(LIMIT.audit + 5);
  for (const row of old.slice(LIMIT.audit)) await ctx.db.delete(row._id);
}
async function addDevice(ctx, { deviceId, key, name, kind, role }) {
  if (await deviceOf(ctx, deviceId)) return false;
  if ((await ctx.db.query('devices').take(LIMIT.devices + 1)).length >= LIMIT.devices) return false;
  await ctx.db.insert('devices', { deviceId, key, name: str(name, 40) || 'Aparelho', kind: str(kind, 20) || '', role, createdAt: Date.now(), lastSeen: Date.now(), battery: '', net: '', ring: 0 });
  return true;
}

const month = () => new Date().toISOString().slice(0, 7);
const liveDrops = (ctx) => ctx.db.query('drops').withIndex('by_expires', (q) => q.gt('expires', Date.now())).take(DROP.count + 1);
const dropOf = (ctx, id) => ctx.db.query('drops').withIndex('by_drop', (q) => q.eq('id', String(id))).unique();
const visible = (d, me) => d && d.expires > Date.now() && (d.from === me.deviceId || d.to === '' || d.to === me.deviceId);
async function dropErase(ctx, d) {
  if (d.file) await ctx.storage.delete(d.file);
  await ctx.db.delete(d._id);
}
const usedNow = async (ctx) => { const row = await ctx.db.query('usage').first(); return row?.month === month() ? row.bytes : 0; };
// Envio e recebimento contam no mesmo teto mensal.
async function charge(ctx, bytes) {
  const row = await ctx.db.query('usage').first(), used = row?.month === month() ? row.bytes : 0;
  if (used + bytes > DROP.month) return false;
  const next = { month: month(), bytes: used + bytes };
  if (row) await ctx.db.replace(row._id, next); else await ctx.db.insert('usage', next);
  return true;
}
const signalOf = (ctx, sid) => ctx.db.query('signals').withIndex('by_sid', (q) => q.eq('sid', String(sid))).unique();
async function expire(ctx) {
  for (const s of await ctx.db.query('signals').withIndex('by_expires', (q) => q.lte('expires', Date.now())).take(20)) await ctx.db.delete(s._id);
  for (const d of await ctx.db.query('drops').withIndex('by_expires', (q) => q.lte('expires', Date.now())).take(20)) await dropErase(ctx, d);
}

const NOTES = {
  backup: 'Gerou um backup', restaurar: 'Restaurou um backup',
  'resumo-on': 'Ligou o resumo de um app', 'resumo-off': 'Desligou o resumo de um app',
  'sync-on': 'Ligou a sincronização de um app', 'sync-off': 'Desligou a sincronização de um app',
};
const OPS = {
  async create(ctx, b, { deviceId, key }) {
    if (await account(ctx)) return fail('ja-existe');
    if (!same(await sha(String(b.setup).trim().toLowerCase()), SETUP_HASH)) return fail('codigo');
    if (!str(b.proof, 100, 40) || !str(b.wrap, 400, 20)) return fail('pedido');
    await ctx.db.insert('account', { recoveryHash: await sha(b.proof), recoveryWrap: b.wrap, seq: 0, count: 0, createdAt: Date.now() });
    await addDevice(ctx, { deviceId, key, name: b.name, kind: b.kind, role: 'dono' });
    await log(ctx, str(b.name, 40) || 'Aparelho', 'Criou a conta');
    return { role: 'dono' };
  },
  async recover(ctx, b, { deviceId, key }) {
    const acc = await account(ctx);
    if (!acc || !same(await sha(String(b.proof)), acc.recoveryHash)) return fail('codigo');
    if (!(await addDevice(ctx, { deviceId, key, name: b.name, kind: b.kind, role: 'dono' }))) return fail('limite');
    await log(ctx, str(b.name, 40) || 'Aparelho', 'Entrou com o código de recuperação');
    return { role: 'dono', wrap: acc.recoveryWrap };
  },
  async join(ctx, b, { deviceId, key }) {
    const p = await pairOf(ctx, b.pairId);
    if (!p || p.expires < Date.now() || p.state !== 'open' || !same(await sha(String(b.proof)), p.proofHash)) return fail('convite');
    await ctx.db.patch(p._id, { state: 'asked', deviceId, key, name: str(b.name, 40) || 'Aparelho', kind: str(b.kind, 20) || '' });
    return { asked: true };
  },
  async joinPoll(ctx, b, { deviceId, key }) {
    const p = await pairOf(ctx, b.pairId);
    if (!p || p.expires < Date.now() || p.deviceId !== deviceId || p.key !== key) return fail('convite');
    if (p.state === 'asked') return { asked: true };
    await ctx.db.delete(p._id);
    return p.state === 'ok' ? { role: p.role, wrap: p.wrap } : fail('recusado');
  },
  async beat(ctx, b, { me, acc }) {
    await ctx.db.patch(me._id, { lastSeen: Date.now(), battery: str(b.battery, 30) ?? me.battery, net: str(b.net, 20) ?? me.net, ring: 0 });
    // Marcador do último envio para este aparelho: não lê a lista a cada 30 s.
    const inbox = me.role === 'dono' && acc.dropFrom !== me.deviceId && (!acc.dropTo || acc.dropTo === me.deviceId) ? acc.dropAt || 0 : 0;
    return { role: me.role, name: me.name, ring: me.ring > Date.now() - 2 * 60e3, seq: me.role === 'dono' ? acc.seq : 0, inbox };
  },
  async devices(ctx, b, { me }) {
    const all = me.role === 'dono' ? await ctx.db.query('devices').take(LIMIT.devices) : [me];
    return { list: all.map((d) => ({ deviceId: d.deviceId, name: d.name, kind: d.kind, role: d.role, lastSeen: d.lastSeen, battery: d.battery, net: d.net })) };
  },
  async rename(ctx, b, { me }) {
    const d = await deviceOf(ctx, b.deviceId), name = str(b.name, 40, 1);
    if (!d || !name || (me.role !== 'dono' && d._id !== me._id)) return fail('negado');
    await ctx.db.patch(d._id, { name }); await log(ctx, me.name, `Renomeou ${d.name} para ${name}`); return {};
  },
  async ring(ctx, b, { me }) {
    const d = await deviceOf(ctx, b.deviceId); if (!d || me.role !== 'dono') return fail('negado');
    await ctx.db.patch(d._id, { ring: Date.now() }); await log(ctx, me.name, `Fez tocar ${d.name}`); return {};
  },
  async remove(ctx, b, { me }) {
    const d = await deviceOf(ctx, b.deviceId);
    if (!d || (me.role !== 'dono' && d._id !== me._id)) return fail('negado');
    await ctx.db.delete(d._id); await log(ctx, me.name, d._id === me._id ? 'Saiu da conta' : `Removeu ${d.name}`); return {};
  },
  async pairStart(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    if (!str(b.pairId, 64, 16) || !str(b.proofHash, 64, 64)) return fail('pedido');
    for (const p of await ctx.db.query('pairs').take(20)) await ctx.db.delete(p._id);
    await ctx.db.insert('pairs', { pairId: b.pairId, proofHash: b.proofHash, expires: Date.now() + PAIR_TTL, state: 'open', deviceId: '', key: '', name: '', kind: '', role: '', wrap: '' });
    return { expires: Date.now() + PAIR_TTL };
  },
  async pairPeek(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    const p = await pairOf(ctx, b.pairId);
    if (!p || p.expires < Date.now()) return fail('convite');
    return { state: p.state, name: p.name, kind: p.kind, key: p.key };
  },
  async pairDecide(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    const p = await pairOf(ctx, b.pairId);
    // A chave aprovada precisa ser a mesma que o dono conferiu na tela.
    if (!p || p.expires < Date.now() || p.state !== 'asked' || p.key !== b.key) return fail('convite');
    if (!b.allow) { await ctx.db.patch(p._id, { state: 'no' }); await log(ctx, me.name, `Recusou ${p.name}`); return {}; }
    const role = b.role === 'restrito' ? 'restrito' : 'dono';
    // Aparelho restrito nunca recebe a chave de leitura.
    const wrap = role === 'dono' ? str(b.wrap, 400, 20) : '';
    if (wrap === null) return fail('pedido');
    if (!(await addDevice(ctx, { deviceId: p.deviceId, key: p.key, name: p.name, kind: p.kind, role }))) return fail('limite');
    await ctx.db.patch(p._id, { state: 'ok', role, wrap });
    await log(ctx, me.name, `Aprovou ${p.name}${role === 'restrito' ? ' como restrito' : ''}`);
    return {};
  },
  async pull(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    const since = Number.isFinite(b.since) ? b.since : 0;
    const out = []; let size = 0, more = false;
    // Lê um por um e para cedo: registros grandes estourariam o limite de leitura de uma vez.
    for await (const r of ctx.db.query('records').withIndex('by_seq', (q) => q.gt('seq', since))) {
      if (out.length >= LIMIT.pull || (out.length && size + r.data.length > 3e6)) { more = true; break; }
      size += r.data.length; out.push({ key: r.key, data: r.data, seq: r.seq, deleted: r.deleted });
    }
    return { rows: out, more };
  },
  async push(ctx, b, { me, acc }) {
    if (me.role !== 'dono') return fail('negado');
    if (!Array.isArray(b.rows) || b.rows.length > LIMIT.batch) return fail('pedido');
    // Confere tudo antes de gravar qualquer coisa.
    const rows = b.rows.map((r) => ({ key: str(r?.key, 140, 1), data: r?.deleted ? '' : str(r?.data, LIMIT.data, 1), deleted: !!r?.deleted }));
    if (rows.some((r) => !r.key || r.data === null)) return fail('grande');
    if (acc.count + rows.length > LIMIT.records) return fail('limite');
    let { seq, count } = acc; const out = {};
    for (const r of rows) {
      const old = await ctx.db.query('records').withIndex('by_key', (q) => q.eq('key', r.key)).unique();
      seq += 1; const row = { ...r, seq };
      if (old) await ctx.db.replace(old._id, row); else { await ctx.db.insert('records', row); count += 1; }
      out[r.key] = seq;
    }
    await ctx.db.patch(acc._id, { seq, count });
    return { seqs: out, seq };
  },
  async dropUpload(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    await expire(ctx);
    const live = await liveDrops(ctx);
    if (!(b.size > 0) || b.size > DROP.file) return fail('grande');
    if (live.length >= DROP.count || live.reduce((n, d) => n + d.size, 0) + b.size > DROP.stored) return fail('cheio');
    return { url: await ctx.storage.generateUploadUrl() };
  },
  async dropSend(ctx, b, { me, acc }) {
    if (me.role !== 'dono') return fail('negado');
    await expire(ctx);
    const to = str(b.to, 64), data = str(b.data, DROP.data, 1);
    if (!str(b.id, 32, 32) || to === null || !data || !['texto', 'arquivo'].includes(b.kind)) return fail('pedido');
    if (await dropOf(ctx, b.id)) return fail('repetido');
    if (to && !(await deviceOf(ctx, to))) return fail('pedido');
    const live = await liveDrops(ctx);
    if (live.length >= DROP.count) return fail('cheio');
    let file = '', size = 0;
    if (b.kind === 'arquivo') {
      // O tamanho que vale é o do que de fato foi guardado.
      const fileId = ctx.db.system.normalizeId('_storage', String(b.file));
      const meta = fileId && await ctx.db.system.get(fileId);
      if (!meta || await ctx.db.query('drops').withIndex('by_file', (q) => q.eq('file', fileId)).first()) return fail('pedido');
      if (meta.size > DROP.file || live.reduce((n, d) => n + d.size, 0) + meta.size > DROP.stored) { await ctx.storage.delete(fileId); return fail('cheio'); }
      if (!(await charge(ctx, meta.size))) { await ctx.storage.delete(fileId); return fail('cota'); }
      file = fileId; size = meta.size;
    }
    const at = Date.now();
    await ctx.db.insert('drops', { id: b.id, from: me.deviceId, fromName: me.name, to, kind: b.kind, data, file, size, at, expires: at + (file ? DROP.fileTtl : DROP.textTtl), got: [] });
    await ctx.db.patch(acc._id, { dropAt: at, dropFrom: me.deviceId, dropTo: to });
    await log(ctx, me.name, file ? 'Enviou um arquivo' : 'Enviou um texto');
    return {};
  },
  // Registro do que acontece só no aparelho. O texto é fixo aqui: o aparelho não escreve frase livre.
  async note(ctx, b, { me }) {
    const what = Object.hasOwn(NOTES, b.what) ? NOTES[b.what] : null;
    if (!what) return fail('pedido');
    const app = str(b.app, 20, 1);
    await log(ctx, me.name, app && /^[a-z]+$/.test(app) ? `${what}: ${app}` : what);
    return {};
  },
  async dropList(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    await expire(ctx);
    const list = (await liveDrops(ctx)).filter((d) => visible(d, me)).sort((a, c) => c.at - a.at);
    return { list: list.map((d) => ({ id: d.id, from: d.from, fromName: d.fromName, to: d.to, kind: d.kind, data: d.data, size: d.size, at: d.at, expires: d.expires, got: d.got })),
      used: await usedNow(ctx), limit: DROP.month };
  },
  async dropGet(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    const d = await dropOf(ctx, b.id);
    if (!visible(d, me) || !d.file) return fail('sumiu');
    if (!(await charge(ctx, d.size))) return fail('cota');
    return { url: await ctx.storage.getUrl(d.file) };
  },
  async dropAck(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    const d = await dropOf(ctx, b.id);
    if (!visible(d, me) || d.from === me.deviceId || d.got.includes(me.deviceId)) return {};
    // Arquivo com destino único sai do servidor assim que chega.
    if (d.file && d.to === me.deviceId) await dropErase(ctx, d);
    else await ctx.db.patch(d._id, { got: [...d.got, me.deviceId] });
    return {};
  },
  async dropDelete(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    const d = await dropOf(ctx, b.id);
    if (d) await dropErase(ctx, d);
    return {};
  },
  async rtcOffer(ctx, b, { me, acc }) {
    if (me.role !== 'dono') return fail('negado');
    await expire(ctx);
    const offer = str(b.offer, DROP.data, 1), target = await deviceOf(ctx, b.to);
    if (!str(b.sid, 32, 32) || !offer || !target || target.role !== 'dono' || target.deviceId === me.deviceId) return fail('pedido');
    const old = await signalOf(ctx, b.sid);
    if (old && old.from !== me.deviceId) return fail('negado');
    if (old) await ctx.db.delete(old._id);
    else if ((await ctx.db.query('signals').take(20)).length >= 20) return fail('limite');
    const at = Date.now();
    await ctx.db.insert('signals', { sid: b.sid, from: me.deviceId, to: target.deviceId, offer, answer: '', at, expires: at + 10 * 60e3 });
    if (!old) { await ctx.db.patch(acc._id, { dropAt: at, dropFrom: me.deviceId, dropTo: target.deviceId }); await log(ctx, me.name, `Enviou direto para ${target.name}`); }
    return {};
  },
  async rtcList(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    const rows = await ctx.db.query('signals').withIndex('by_to', (q) => q.eq('to', me.deviceId)).take(20);
    return { list: rows.filter((s) => !s.answer && s.expires > Date.now()).map((s) => ({ sid: s.sid, from: s.from, offer: s.offer, at: s.at })) };
  },
  async rtcAnswer(ctx, b, { me }) {
    const s = await signalOf(ctx, b.sid), answer = str(b.answer, DROP.data, 1);
    if (me.role !== 'dono' || !s || s.to !== me.deviceId || !answer) return fail('sumiu');
    await ctx.db.patch(s._id, { answer });
    return {};
  },
  async rtcPoll(ctx, b, { me }) {
    const s = await signalOf(ctx, b.sid);
    if (me.role !== 'dono' || !s || s.from !== me.deviceId || s.expires < Date.now()) return fail('sumiu');
    if (s.answer) await ctx.db.delete(s._id);
    return { answer: s.answer };
  },
  async history(ctx, b, { me }) {
    if (me.role !== 'dono') return fail('negado');
    return { list: (await ctx.db.query('audit').withIndex('by_at').order('desc').take(30)).map((r) => ({ at: r.at, who: r.who, what: r.what })) };
  },
};

// De hora em hora: apaga o que venceu e o que subiu e nunca virou envio.
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    await expire(ctx);
    for (const f of await ctx.db.system.query('_storage').take(100)) {
      if (f._creationTime < Date.now() - 36e5 && !(await ctx.db.query('drops').withIndex('by_file', (q) => q.eq('file', f._id)).first())) await ctx.storage.delete(f._id);
    }
  },
});

export const run = internalMutation({
  args: { op: v.string(), deviceId: v.string(), nonce: v.string(), body: v.string(), key: v.string() },
  handler: async (ctx, a) => {
    if (!Object.hasOwn(OPS, a.op)) return fail('pedido');
    // Um pedido assinado vale uma vez.
    const used = await ctx.db.query('nonces').withIndex('by_n', (q) => q.eq('n', a.nonce)).first();
    if (used) return fail('repetido');
    await ctx.db.insert('nonces', { n: a.nonce, exp: Date.now() + 2 * WINDOW });
    for (const old of await ctx.db.query('nonces').withIndex('by_exp', (q) => q.lt('exp', Date.now())).take(5)) await ctx.db.delete(old._id);
    let body; try { body = JSON.parse(a.body); } catch { return fail('pedido'); }
    if (!body || typeof body !== 'object') return fail('pedido');
    if (OPEN.has(a.op)) return OPS[a.op](ctx, body, a);
    const me = await deviceOf(ctx, a.deviceId), acc = await account(ctx);
    if (!me || !acc || me.key !== a.key) return fail('removido');
    return OPS[a.op](ctx, body, { ...a, me, acc });
  },
});
