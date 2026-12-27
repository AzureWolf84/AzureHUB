// Conta do Den. A chave que assina é deste aparelho e não sai dele; a chave que cifra os dados
// passa de um aparelho a outro dentro do convite (QR Code), sem o servidor conseguir lê-la.
import { on as alertsOn } from './alerts.js';
import * as apps from './appsync.js';
import { SERVER } from './config.js';
import * as cat from './catalog.js';
import * as days from './day.js';

const enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? enc.encode(s) : s));
const hex = (u) => [...u].map((x) => x.toString(16).padStart(2, '0')).join('');

async function derive(secret, label) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('azure-den'), info: enc.encode(label) }, base, 256));
}
const aes = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
// O nome do registro entra na conferência: o servidor não troca um registro por outro.
async function seal(raw, bytes, label) { const iv = random(12); return `${b64(iv)}.${b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(label) }, await aes(raw), bytes))}`; }
async function unseal(raw, text, label) { const [iv, data] = text.split('.'); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(label) }, await aes(raw), unb64(data))); }

/* Guarda local, em banco próprio */
const opened = new Promise((ok) => {
  try {
    const r = indexedDB.open('azure-den-conta', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('me');
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
  } catch { ok(null); }
});
async function store(mode, fn) {
  const db = await opened; if (!db) throw new Error('armazenamento');
  return new Promise((ok, no) => { const t = db.transaction('me', mode), q = fn(t.objectStore('me')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
}

let me = null;
const listeners = new Set();
export const onAccount = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const changed = () => { for (const fn of listeners) fn(); };
export const enabled = !!SERVER;
export const info = () => me && { deviceId: me.deviceId, role: me.role, name: me.name, state: me.state, recovery: me.recovery || '', daySync: me.daySync || [], apps: me.apps || {}, syncedAt: me.syncedAt || 0, problem: me.problem || '' };
const save = async () => { if (me) await store('readwrite', (s) => { s.put(me, 'me'); }); };

async function newIdentity() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { deviceId: hex(random(16)), sign: pair.privateKey, publicKey: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }) };
}
export class Refused extends Error { constructor(code) { super(code); this.code = code; } }
export const WHY = {
  'sem-codigo': 'O servidor ainda não tem o código de criação (DEN_SETUP_CODE).', 'ja-existe': 'A conta já existe. Entre por convite ou pelo código de recuperação.',
  cheio: 'O espaço de envios está cheio. Apague itens da lista.', cota: 'O limite gratuito de arquivos deste mês acabou.', sumiu: 'Esse item não está mais disponível.', codigo: 'Código incorreto.', convite: 'Convite vencido ou já usado. Gere outro.', recusado: 'O pedido foi recusado.', limite: 'Limite atingido.', grande: 'Um item é grande demais para sincronizar.',
  relogio: 'O relógio deste aparelho está errado. Acerte a data e a hora.', removido: 'Este aparelho foi removido da conta.', negado: 'Este aparelho não tem essa permissão.', rede: 'Sem resposta do servidor.',
};
export const why = (e) => WHY[e?.code] || 'Não foi possível concluir.';

async function ask(who, op, body = {}, open = false) {
  const ts = Date.now(), nonce = hex(random(16)), text = JSON.stringify(body);
  const sig = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, who.sign, enc.encode([op, who.deviceId, ts, nonce, text].join('\n'))));
  let out;
  try {
    const r = await fetch(`${SERVER}/api/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: 'den:call', format: 'json', args: { op, deviceId: who.deviceId, ts, nonce, body: text, sig, ...(open ? { key: who.publicKey } : {}) } }) });
    const j = await r.json(); if (j.status !== 'success') throw new Error('falha'); out = j.value;
  } catch { throw new Refused('rede'); }
  if (out?.err) throw new Refused(out.err);
  return out;
}
// Pedido de um aparelho já conectado. Removido à distância: apaga as chaves deste aparelho.
async function call(op, body) {
  if (!me || me.state !== 'on') throw new Refused('removido');
  try { return await ask(me, op, body); } catch (e) { if (e.code === 'removido') await forget('removido'); throw e; }
}
export async function forget(problem = '') {
  for (const app of Object.values(apps.SYNC_APPS)) if (app.flag) localStorage.removeItem(app.flag);
  me = null; await store('readwrite', (s) => { s.delete('me'); });
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('azure-den.remoto.')) localStorage.removeItem(k); if (problem) localStorage.setItem('azure-den.conta.aviso', problem); } catch { /* sem acesso */ }
  changed(); days.refreshDay();
}
export function takeNotice() { try { const p = localStorage.getItem('azure-den.conta.aviso'); if (p) localStorage.removeItem('azure-den.conta.aviso'); return p ? WHY[p] : ''; } catch { return ''; } }

/* Código de recuperação: 160 bits em letras sem ambiguidade */
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function recoveryCode() { const u = random(32); return Array.from({ length: 32 }, (_, i) => ABC[u[i] % 32]).join('').replace(/(.{4})(?=.)/g, '$1-'); }
const normal = (code) => String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');

async function connected(identity, extra) { me = { ...identity, state: 'on', cursor: 0, synced: {}, daySync: [], apps: {}, ...extra }; await save(); changed(); }

export async function create(setup, name, kind) {
  const who = await newIdentity(), vault = random(32), code = recoveryCode(), secret = enc.encode(normal(code));
  const r = await ask(who, 'create', { setup: setup.trim(), name, kind, proof: b64(await derive(secret, 'prova')), wrap: await seal(await derive(secret, 'embrulho'), vault, 'cofre') }, true);
  await connected(who, { role: r.role, name, vault, recovery: code });
  return code;
}
export async function recover(code, name, kind) {
  const who = await newIdentity(), secret = enc.encode(normal(code));
  if (normal(code).length !== 32) throw new Refused('codigo');
  const r = await ask(who, 'recover', { proof: b64(await derive(secret, 'prova')), name, kind }, true);
  await connected(who, { role: r.role, name, vault: await unseal(await derive(secret, 'embrulho'), r.wrap, 'cofre') });
}
export async function recoverySeen() { delete me.recovery; await save(); changed(); }

/* Convite */
export const checkCode = async (publicKey) => { const d = await sha(publicKey); return String((((d[0] << 16) | (d[1] << 8) | d[2]) % 1000000)).padStart(6, '0'); };
export const parseInvite = (text) => String(text).trim().match(/(?:#par=)?\b([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/);

export async function invite() {
  const pairId = hex(random(16)), secret = random(32);
  const r = await call('pairStart', { pairId, proofHash: hex(await sha(b64(await derive(secret, 'prova')))) });
  return { pairId, secret, expires: r.expires, code: `${pairId}.${b64(secret)}` };
}
export async function peek(inv) { const r = await call('pairPeek', { pairId: inv.pairId }); return r.state === 'asked' ? { ...r, check: await checkCode(r.key) } : r; }
export async function decide(inv, req, allow, role) {
  await call('pairDecide', { pairId: inv.pairId, key: req.key, allow, role, wrap: allow && role === 'dono' ? await seal(await derive(inv.secret, 'embrulho'), me.vault, 'cofre') : '' });
}

let waiting = null, devicesAt = 0, onDevice = () => {};
export async function join(text, name, kind) {
  const m = parseInvite(text); if (!m) throw new Refused('convite');
  const who = await newIdentity(), secret = unb64(m[2]);
  await ask(who, 'join', { pairId: m[1], proof: b64(await derive(secret, 'prova')), name, kind }, true);
  waiting = { who, secret, pairId: m[1], name };
  return checkCode(who.publicKey);
}
export const isWaiting = () => !!waiting;
export function cancelJoin() { waiting = null; }
export async function joinPoll() {
  if (!waiting) return false;
  const w = waiting;
  let r; try { r = await ask(w.who, 'joinPoll', { pairId: w.pairId }, true); } catch (e) { if (e.code !== 'rede') waiting = null; throw e; }
  if (r.asked || waiting !== w) return false;
  waiting = null;
  await connected(w.who, { role: r.role, name: w.name, vault: r.wrap ? await unseal(await derive(w.secret, 'embrulho'), r.wrap, 'cofre') : null });
  return true;
}

/* Aparelhos */
export const devices = async () => (await call('devices')).list;
export const history = async () => (await call('history')).list;
// Registro: falhar aqui (sem rede, servidor antigo) nunca atrapalha a ação em si.
export const note = async (what, app = '') => { if (me?.state === 'on') await call('note', { what, app }).catch(() => {}); };
export const rename = async (deviceId, name) => { await call('rename', { deviceId, name }); if (deviceId === me.deviceId) { me.name = name; await save(); } };
export const ring = (deviceId) => call('ring', { deviceId });
export async function remove(deviceId) { await call('remove', { deviceId }); if (deviceId === me.deviceId) await forget(); }

/* Sincronização: projetos seus, favoritos e, se você ligar, o resumo de cada app. */
const RESUMO = 'azure-den.resumo.', REMOTE = 'azure-den.remoto.';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sem espaço: fica para a próxima */ } };
const digest = async (s) => hex(await sha(s)).slice(0, 24);
const MAX_PLAIN = 140000;   // em bytes; cifrado fica abaixo do limite do servidor

function locals() {
  const out = new Map();
  for (const item of cat.ownItems()) {
    let row = item, text = JSON.stringify(row);
    if (enc.encode(text).length > MAX_PLAIN) { const { icon, image, ...light } = row; text = JSON.stringify(light); }
    if (enc.encode(text).length <= MAX_PLAIN) out.set(`item:${item.id}`, text);
  }
  const favs = cat.favIds(); if (favs) out.set('favs', JSON.stringify(favs));
  return out;
}
export async function setDaySync(id, on) {
  const now = new Set(me.daySync); if (on) now.add(id); else now.delete(id);
  me.daySync = [...now];
  // Desligar apaga a cópia recebida e, se foi este aparelho que enviou, também a do servidor.
  if (!on) { lsSet(REMOTE + id, null); if (me.daySent?.[id]) { me.dayOff = [...new Set([...(me.dayOff || []), id])]; delete me.daySent[id]; } }
  else { me.dayOff = (me.dayOff || []).filter((x) => x !== id); me.refetch = true; }
  await save(); changed(); note(on ? 'resumo-on' : 'resumo-off', id); await sync();
}

// Liga ou desliga, neste aparelho, o envio dos dados de um app.
export async function setAppSync(id, on) {
  me.apps = me.apps || {};
  if (on) me.apps[id] = { on: true, cursor: 0, synced: {}, note: '' }; else delete me.apps[id];
  const flag = apps.SYNC_APPS[id]?.flag; // o app só monta o pacote se estiver ligado
  if (flag) { if (on) localStorage.setItem(flag, '1'); else localStorage.removeItem(flag); }
  await save(); changed(); note(on ? 'sync-on' : 'sync-off', id); await sync();
}
const appTools = () => ({ call, digest,
  seal: (text, key) => seal(me.vault, enc.encode(text), key),
  open: async (data, key) => dec.decode(await unseal(me.vault, data, key)) });
async function appsOnce() {
  if (!me || me.state !== 'on' || me.role !== 'dono' || !Object.keys(me.apps || {}).length) return;
  await apps.run(me.apps, appTools()); me.syncedAt = Date.now(); await save(); changed();
}

async function apply(row) {
  const { key, deleted } = row;
  const value = deleted ? null : JSON.parse(dec.decode(await unseal(me.vault, row.data, key)));
  if (key.startsWith('resumo:')) {
    const id = key.slice(7);
    if (deleted) lsSet(REMOTE + id, null); else if (me.daySync.includes(id)) lsSet(REMOTE + id, JSON.stringify(value));
    return;
  }
  if (key === 'favs') { if (value) cat.setFavs(value); }
  else if (key.startsWith('item:')) await cat.replaceItem(key.slice(5), value);
}

async function once() {
  if (!me || me.state !== 'on' || me.role !== 'dono') return;
  // 1. O que mudou aqui desde a última sincronização.
  const before = locals(), dirty = new Set();
  for (const [k, text] of before) if (me.synced[k] !== await digest(text)) dirty.add(k);
  const gone = Object.keys(me.synced).filter((k) => !before.has(k));
  // 2. Recebe. Mudado nos dois lados: vale o deste aparelho. Aparelho recém-chegado: vale a conta.
  const floor = me.cursor;
  for (let more = true, since = me.refetch ? 0 : floor; more;) {
    const r = await call('pull', { since });
    for (const row of r.rows) {
      since = row.seq;
      // Releitura para buscar resumos: o resto, que já foi aplicado, não é aplicado de novo.
      if (row.seq <= floor && !row.key.startsWith('resumo:')) continue;
      // Dados de dentro dos apps têm a própria passada (appsync.js).
      if (row.key.startsWith('app:')) { me.cursor = Math.max(me.cursor, row.seq); continue; }
      const mine = dirty.has(row.key) && me.synced[row.key] !== undefined;
      if (!mine && !gone.includes(row.key)) {
        try {
          await apply(row);
          if (!row.key.startsWith('resumo:')) { const now = locals().get(row.key); if (now === undefined) delete me.synced[row.key]; else me.synced[row.key] = await digest(now); dirty.delete(row.key); }
        } catch { /* registro ilegível: ignora e segue */ }
      }
      me.cursor = Math.max(me.cursor, row.seq);
    }
    more = r.more && r.rows.length > 0;
  }
  // 3. Envia o que mudou.
  const out = [], done = [];
  const after = locals();
  for (const k of dirty) if (after.has(k)) { const text = after.get(k); out.push({ key: k, data: await seal(me.vault, enc.encode(text), k) }); done.push([k, await digest(text)]); }
  for (const k of gone) if (!after.has(k)) { out.push({ key: k, deleted: true, data: '' }); done.push([k, null]); }
  for (const id of me.dayOff || []) out.push({ key: `resumo:${id}`, deleted: true, data: '' });
  me.daySent = me.daySent || {};
  delete me.refetch;
  for (const id of me.daySync.filter((x) => days.granted().includes(x))) {
    const raw = lsGet(RESUMO + id); if (!raw || raw.length > 4000) continue;
    let local, remote; try { local = JSON.parse(raw); remote = JSON.parse(lsGet(REMOTE + id) || 'null'); } catch { continue; }
    if (!(local?.em > (me.daySent[id] || 0)) || (remote?.em || 0) >= local.em) continue;
    out.push({ key: `resumo:${id}`, data: await seal(me.vault, enc.encode(JSON.stringify({ ...local, de: me.name })), `resumo:${id}`) }); me.daySent[id] = local.em;
  }
  for (let i = 0; i < out.length; i += 10) await call('push', { rows: out.slice(i, i + 10) });
  for (const [k, h] of done) if (h === null) delete me.synced[k]; else me.synced[k] = h;
  me.dayOff = []; me.syncedAt = Date.now();
  await save(); days.refreshDay(); changed();
}
let running = null, again = false;
export function sync() {
  if (running) { again = true; return running; }
  running = (async () => {
    try { do { again = false; await once(); await appsOnce(); if (me?.problem) { me.problem = ''; await save(); changed(); } } while (again); }
    catch (e) { if (me) { me.problem = why(e); me.daySent = {}; await save(); changed(); } }
    finally { running = null; }
  })();
  return running;
}

/* Presença: a cada 30 s com o Den à vista. */
const newSummary = () => me.daySync.some((id) => { try { return JSON.parse(lsGet(RESUMO + id)).em > (me.daySent?.[id] || 0); } catch { return false; } });
let onRing = () => {}, onInbox = () => {};
export async function beat() {
  if (!me || me.state !== 'on' || (document.hidden && !alertsOn()) || !navigator.onLine) return;
  let battery = '';
  try { const b = await navigator.getBattery(); battery = `${Math.round(b.level * 100)}%${b.charging ? ', carregando' : ''}`; } catch { /* nem todo navegador informa */ }
  try {
    const r = await call('beat', { battery, net: navigator.connection?.effectiveType || '' });
    if (r.name !== me.name || r.role !== me.role) { me.name = r.name; me.role = r.role; await save(); changed(); }
    if (r.ring) onRing();
    if ((r.inbox || 0) > (me.inboxSeen || 0)) { me.inboxSeen = r.inbox; await save(); onInbox(); }
    if (me.role === 'dono' && Date.now() - devicesAt > 10 * 60e3) await newcomers().catch(() => {});   // falha aqui não trava a sincronização
    if (me.role === 'dono' && (r.seq > me.cursor || newSummary() || Date.now() - (me.syncedAt || 0) > 5 * 60e3 || await apps.pending(me.apps || {}, digest))) await sync();
  } catch { /* tenta de novo no próximo ciclo */ }
}
// Aparelho que não estava na última conferência. A lista é pequena e lida a cada 10 minutos.
async function newcomers() {
  const list = await devices(), known = me.known;
  devicesAt = Date.now();
  me.known = list.map((d) => d.deviceId); await save();
  for (const d of list) if (known && !known.includes(d.deviceId) && d.deviceId !== me.deviceId) onDevice(d.name);
}
/* Envios entre aparelhos */
export const FILE_MAX = 25e6;
export async function sendText(text, to) {
  const id = hex(random(16));
  await call('dropSend', { id, to, kind: 'texto', data: await seal(me.vault, enc.encode(JSON.stringify({ text })), `drop:${id}`) });
}
// Miniatura pequena, que viaja cifrada junto do nome: o destino a vê sem baixar o arquivo.
async function thumbnail(file) {
  if (!file.type.startsWith('image/')) return '';
  try {
    const bitmap = await createImageBitmap(file, { resizeWidth: 96, resizeQuality: 'medium' });
    const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: Math.min(bitmap.height, 160) });
    canvas.getContext('2d').drawImage(bitmap, 0, 0); bitmap.close();
    const url = canvas.toDataURL('image/jpeg', 0.6);
    return url.length < 12000 ? url : '';
  } catch { return ''; }
}
export async function sendFile(file, to) {
  if (file.size > FILE_MAX) throw new Refused('grande');
  const id = hex(random(16)), iv = random(12);
  const key = await aes(me.vault);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`drop:${id}:file`) }, key, await file.arrayBuffer());
  const body = new Blob([iv, sealed]);
  const { url } = await call('dropUpload', { size: body.size });
  let stored;
  try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body }); if (!r.ok) throw new Error('falha'); stored = await r.json(); } catch { throw new Refused('rede'); }
  await call('dropSend', { id, to, kind: 'arquivo', file: stored.storageId, data: await seal(me.vault, enc.encode(JSON.stringify({ name: file.name.slice(0, 180), type: file.type.slice(0, 80), size: file.size, thumb: await thumbnail(file) })), `drop:${id}`) });
}
export async function listDrops() {
  const out = [], r = await call('dropList');
  out.usage = r.limit ? { used: r.used, limit: r.limit } : null; // servidor antigo não informa
  for (const d of r.list) {
    try { out.push({ ...d, ...JSON.parse(dec.decode(await unseal(me.vault, d.data, `drop:${d.id}`))), size: d.size, mine: d.from === me.deviceId }); } catch { /* ilegível: não mostra */ }
  }
  return out;
}
export async function fetchDrop(d) {
  const { url } = await call('dropGet', { id: d.id });
  let bytes;
  try { const r = await fetch(url); if (!r.ok) throw new Error('falha'); bytes = new Uint8Array(await r.arrayBuffer()); } catch { throw new Refused('rede'); }
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: enc.encode(`drop:${d.id}:file`) }, await aes(me.vault), bytes.subarray(12));
  return new Blob([plain], { type: d.type || 'application/octet-stream' });
}
export const ackDrop = (id) => call('dropAck', { id });
export const deleteDrop = (id) => call('dropDelete', { id });

/* Conexão direta: o convite vai cifrado, para o servidor não poder se pôr no meio. */
export const rtcOffer = async (sid, to, sdp) => call('rtcOffer', { sid, to, offer: await seal(me.vault, enc.encode(sdp), `rtc:${sid}:oferta`) });
export async function rtcList() {
  const out = [];
  for (const s of (await call('rtcList')).list) {
    try { out.push({ sid: s.sid, from: s.from, at: s.at, sdp: dec.decode(await unseal(me.vault, s.offer, `rtc:${s.sid}:oferta`)) }); } catch { /* não é da conta */ }
  }
  return out;
}
export const rtcAnswer = async (sid, sdp) => call('rtcAnswer', { sid, answer: await seal(me.vault, enc.encode(sdp), `rtc:${sid}:resposta`) });
export async function rtcPoll(sid) {
  const { answer } = await call('rtcPoll', { sid });
  return answer ? dec.decode(await unseal(me.vault, answer, `rtc:${sid}:resposta`)) : '';
}

export async function start(ringer, arrived = () => {}, joined = () => {}) {
  if (!enabled) return;
  onRing = ringer; onInbox = arrived; onDevice = joined;
  try { me = (await store('readonly', (s) => s.get('me'))) || null; } catch { me = null; }
  changed();
  let timer = 0;
  cat.onChange(() => { clearTimeout(timer); timer = setTimeout(sync, 1500); });
  setInterval(beat, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) beat(); });
  addEventListener('online', beat);
  beat();   // sem esperar: o Den abre mesmo sem rede
}
