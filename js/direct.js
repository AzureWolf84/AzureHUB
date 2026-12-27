// Envio direto entre dois aparelhos (WebRTC). O arquivo não passa pelo servidor: ele só entrega
// o convite de conexão, cifrado. Blocos de 8 MB conferidos um a um permitem retomar de onde parou.
import * as acc from './account.js';

export const MAX = 5e9;
const SEG = 8 * 1024 * 1024, PIECE = 64 * 1024, WINDOW = 3, DIR = 'den-recebidos';
export const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];   // só revela o endereço de rede; não vê o arquivo

export const jobs = new Map();
let paint = () => {};
export const onJobs = (fn) => { paint = fn; return () => { if (paint === fn) paint = () => {}; }; };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const digest = async (data) => hex(await crypto.subtle.digest('SHA-256', data));

let lock = null;
async function awake() {
  const busy = [...jobs.values()].some((j) => j.state === 'enviando' || j.state === 'recebendo');
  try {
    if (busy && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    else if (!busy && lock) { await lock.release(); lock = null; }
  } catch { /* sem trava de tela neste aparelho */ }
}
function set(job, change) { Object.assign(job, change); awake(); paint(); }

/* Conexão */
export function gathered(pc) {
  return new Promise((ok) => {
    if (pc.iceGatheringState === 'complete') return ok();
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') ok(); });
    setTimeout(ok, 4000);
  });
}
async function route(pc) {
  try {
    const stats = await pc.getStats(), all = [...stats.values()];
    const transport = all.find((s) => s.type === 'transport' && s.selectedCandidatePairId);
    const pair = transport ? stats.get(transport.selectedCandidatePairId) : all.find((s) => s.type === 'candidate-pair' && s.nominated);
    const kinds = [stats.get(pair.localCandidateId)?.candidateType, stats.get(pair.remoteCandidateId)?.candidateType];
    return kinds.every((k) => k === 'host' || k === 'prflx') ? 'Direta, pela rede local' : 'Direta, pela internet';
  } catch { return 'Direta'; }
}
// Mensagens chegam uma a uma, na ordem; quem lê espera a próxima.
function inbox(channel) {
  const queue = [], waiting = []; let closed = false;
  channel.binaryType = 'arraybuffer';
  channel.addEventListener('message', (e) => { if (waiting.length) waiting.shift()(e.data); else queue.push(e.data); });
  const end = () => { closed = true; while (waiting.length) waiting.shift()(null); };
  channel.addEventListener('close', end); channel.addEventListener('error', end);
  return { next: () => (queue.length ? Promise.resolve(queue.shift()) : closed ? Promise.resolve(null) : new Promise((ok) => waiting.push(ok))), end };
}
const say = (channel, o) => channel.send(JSON.stringify(o));

/* Envio */
export async function send(file, to, toName) {
  const me = acc.info();
  const id = (await digest(new TextEncoder().encode([me.deviceId, to, file.name, file.size, file.lastModified].join('|')))).slice(0, 32);
  const old = jobs.get(id);
  if (old && ['aguardando', 'enviando', 'pausado'].includes(old.state)) return;
  const job = { id, out: true, name: file.name, size: file.size, done: 0, peer: toName, state: 'aguardando', note: '', route: '', file, to };
  jobs.set(id, job); paint();
  run(job);
}
async function run(job) {
  for (let attempt = 1; attempt <= 4 && !job.stop; attempt++) {
    try { await once(job); return; } catch (e) {
      if (job.stop) break;
      if (e.fatal) return set(job, { state: 'erro', note: e.message });
      set(job, { state: 'aguardando', note: attempt < 4 ? 'A conexão caiu. Tentando de novo.' : '' });
      await sleep(2000);
    }
  }
  if (!job.stop) set(job, { state: 'erro', note: 'Não conectou. Deixe Arquivos aberto no outro aparelho e toque em Tentar de novo.' });
}
const fatal = (message) => Object.assign(new Error(message), { fatal: true });
async function once(job) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  job.pc = pc;
  try {
    const channel = pc.createDataChannel('arquivo'), box = inbox(channel);
    pc.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(pc.connectionState)) box.end(); });
    await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
    await acc.rtcOffer(job.id, job.to, pc.localDescription.sdp);
    let answer = '';
    for (let i = 0; !answer; i++) {
      if (job.stop) return;
      if (i > 200) throw fatal('O outro aparelho não respondeu. Abra Arquivos nele e envie de novo.');
      await sleep(3000);
      try { answer = await acc.rtcPoll(job.id); } catch (e) { if (e.code !== 'rede') throw fatal(acc.why(e)); }
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: answer });
    await new Promise((ok, no) => {
      if (channel.readyState === 'open') return ok();
      const timer = setTimeout(() => no(new Error('tempo')), 30000);
      channel.addEventListener('open', () => { clearTimeout(timer); ok(); });
    });
    set(job, { state: job.paused ? 'pausado' : 'enviando', note: '', route: await route(pc) });
    say(channel, { t: 'meta', name: job.name.slice(0, 180), type: job.file.type.slice(0, 80), size: job.size });
    const reply = async () => { const m = await box.next(); if (m === null) throw new Error('caiu'); const o = JSON.parse(m); if (o.t === 'erro') throw fatal(o.note); return o; };
    const have = (await reply()).n, total = Math.ceil(job.size / SEG), started = Date.now(), from = have * SEG;
    let confirmed = have;
    const took = () => {
      const done = Math.min(job.size, confirmed * SEG), secs = (Date.now() - started) / 1000;
      set(job, { done, speed: secs > 1 ? (done - from) / secs : 0, resumed: have > 0 });
    };
    took();
    // As confirmações são lidas em paralelo, para o progresso acompanhar o destino.
    let broken = null;
    const acks = (async () => { while (confirmed < total) { await reply(); confirmed++; took(); } })().catch((e) => { broken = e; });
    channel.bufferedAmountLowThreshold = 1024 * 1024;
    for (let i = have; i < total; i++) {
      while (i - confirmed >= WINDOW && !broken && !job.stop) await sleep(50);
      while (job.paused && !job.stop) await sleep(300);
      if (job.stop) return;
      if (broken) throw broken;
      let data;
      try { data = await job.file.slice(i * SEG, (i + 1) * SEG).arrayBuffer(); } catch { throw fatal('Não foi possível ler o arquivo. Escolha-o de novo.'); }
      for (let at = 0; at < data.byteLength; at += PIECE) {
        if (channel.readyState !== 'open') throw new Error('caiu');
        if (channel.bufferedAmount > 4 * 1024 * 1024) await new Promise((ok) => { const go = () => { channel.removeEventListener('bufferedamountlow', go); channel.removeEventListener('close', go); ok(); }; channel.addEventListener('bufferedamountlow', go); channel.addEventListener('close', go); });
        channel.send(data.slice(at, at + PIECE));
      }
      say(channel, { t: 'seg', i, hash: await digest(data) });
    }
    await acks;
    if (broken) throw broken;
    set(job, { state: 'concluído', done: job.size, file: null });
    say(channel, { t: 'fim' });
    await Promise.race([box.next(), sleep(2000)]);
  } finally { pc.close(); }
}
export function pause(id) { const j = jobs.get(id); if (!j) return; j.paused = !j.paused; set(j, { state: j.paused ? 'pausado' : 'enviando' }); }
export function retry(id) { const j = jobs.get(id); if (!j?.file) return; j.stop = false; j.paused = false; set(j, { state: 'aguardando', note: '' }); run(j); }
export function cancel(id) { const j = jobs.get(id); if (!j) return; j.stop = true; j.pc?.close(); jobs.delete(id); awake(); paint(); }

/* Recebimento */
const home = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create: true });
async function write(dir, name, data) { const h = await dir.getFileHandle(name, { create: true }), w = await h.createWritable(); await w.write(data); await w.close(); }
const read = async (dir, name) => { try { return await (await dir.getFileHandle(name)).getFile(); } catch { return null; } };
// Só conta o bloco inteiro: o que ficou pela metade é pedido de novo.
async function complete(dir, size) {
  let n = 0;
  for (const total = Math.ceil(size / SEG); n < total; n++) { const f = await read(dir, `b${n}`); if (!f || f.size !== Math.min(SEG, size - n * SEG)) break; }
  return n;
}
const answering = new Set();
export async function listen(onVideo) {
  const names = new Map();
  const list = await acc.rtcList();
  if (list.length) for (const d of await acc.devices()) names.set(d.deviceId, d.name);
  for (const offer of list) {
    // Convite com vídeo é câmera: espera a pessoa tocar em Assistir.
    if (offer.sdp.includes('\nm=video')) { onVideo?.(offer, names.get(offer.from) || 'outro aparelho'); continue; }
    if (answering.has(offer.sid + offer.sdp.length + offer.at)) continue;
    answering.add(offer.sid + offer.sdp.length + offer.at);
    receive(offer, names.get(offer.from) || 'outro aparelho').catch(() => {
      const j = jobs.get(offer.sid);
      if (j && j.state !== 'recebido') set(j, { state: 'erro', note: 'A conexão caiu. O que já chegou fica guardado.' });
    });
  }
}
async function receive(offer, peer) {
  const id = offer.sid;
  jobs.get(id)?.pc?.close();
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const arrived = new Promise((ok) => pc.addEventListener('datachannel', (e) => ok([e.channel, inbox(e.channel)])));
  await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
  await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
  await acc.rtcAnswer(id, pc.localDescription.sdp);
  const [channel, box] = await Promise.race([arrived, sleep(40000).then(() => { throw new Error('tempo'); })]);
  pc.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(pc.connectionState)) box.end(); });
  try {
    const first = await box.next(); if (first === null) throw new Error('caiu');
    const meta = JSON.parse(first);
    if (!(meta.size > 0 && meta.size <= MAX)) throw new Error('tamanho');
    const dir = await (await home()).getDirectoryHandle(id, { create: true });
    const info = { name: String(meta.name), type: String(meta.type), size: meta.size, peer, at: Date.now() };
    await write(dir, 'meta', JSON.stringify(info));
    let have = await complete(dir, meta.size);
    const job = { id, out: false, name: info.name, size: meta.size, done: Math.min(meta.size, have * SEG), peer, state: 'recebendo', note: '', route: await route(pc), pc };
    jobs.set(id, job); set(job, {});
    const room = await navigator.storage.estimate();
    if (room.quota && room.quota - room.usage < (meta.size - job.done) * 1.05) {
      say(channel, { t: 'erro', note: 'Falta espaço no aparelho de destino.' });
      return set(job, { state: 'erro', note: 'Falta espaço neste aparelho.' });
    }
    say(channel, { t: 'have', n: have });
    let pieces = [];
    for (;;) {
      const m = await box.next(); if (m === null) throw new Error('caiu');
      if (typeof m !== 'string') { pieces.push(m); continue; }
      const o = JSON.parse(m);
      if (o.t === 'fim') break;
      const data = await new Blob(pieces).arrayBuffer(); pieces = [];
      if (o.i !== have || await digest(data) !== o.hash) { say(channel, { t: 'erro', note: 'Um bloco chegou alterado. Envie de novo.' }); throw new Error('bloco'); }
      await write(dir, `b${have}`, data); have++;
      say(channel, { t: 'ack', i: o.i });
      set(job, { done: Math.min(meta.size, have * SEG) });
    }
    set(job, { state: 'recebido', done: meta.size });
    say(channel, { t: 'ok' });
    await sleep(1500);
  } finally { pc.close(); }
}

/* O que já chegou (ou chegou pela metade) e está guardado neste aparelho */
export async function stored() {
  const out = [];
  try {
    const root = await home();
    for await (const [id, dir] of root.entries()) {
      const meta = await read(dir, 'meta'); if (!meta) continue;
      const info = JSON.parse(await meta.text()), n = await complete(dir, info.size), whole = n === Math.ceil(info.size / SEG);
      if (!whole && Date.now() - info.at > 7 * 864e5) { await root.removeEntry(id, { recursive: true }); continue; }
      out.push({ id, ...info, done: Math.min(info.size, n * SEG), whole });
    }
  } catch { /* navegador sem armazenamento de arquivos */ }
  return out.sort((a, b) => b.at - a.at);
}
export async function assemble(item) {
  const dir = await (await home()).getDirectoryHandle(item.id), parts = [];
  for (let i = 0; i < Math.ceil(item.size / SEG); i++) parts.push(await read(dir, `b${i}`));
  return new Blob(parts, { type: item.type || 'application/octet-stream' });
}
export async function discard(id) { jobs.delete(id); try { await (await home()).removeEntry(id, { recursive: true }); } catch { /* já não existe */ } paint(); }
