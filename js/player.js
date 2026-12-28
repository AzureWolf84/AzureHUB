// Motor do player: um único elemento de mídia, que continua tocando com a janela fechada.
import { kindOf } from './viewer.js';

export const isMedia = (name, mime = '') => ['audio', 'video'].includes(kindOf(name, mime));
let el = null, holder = null, url = '', queue = [], at = -1, shuffle = false, repeat = 'off', order = [], error = '', ticket = 0;
const listeners = new Set();
const tell = () => { for (const fn of listeners) fn(); };
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const state = () => ({ queue: queue.map((q) => q.name), at, name: queue[at]?.name || '', video: !!queue[at] && kindOf(queue[at].name, queue[at].mime) === 'video', playing: !!el && !el.paused && !el.ended, shuffle, repeat, error });

export function media() {
  if (el) return el;
  holder = document.createElement('div'); holder.hidden = true; document.body.append(holder);
  el = document.createElement('video'); el.controls = true; el.playsInline = true; el.preload = 'metadata'; holder.append(el);
  el.addEventListener('play', () => { session(); tell(); });
  el.addEventListener('pause', tell);
  el.addEventListener('ended', () => next(true));
  el.addEventListener('error', () => { if (el.getAttribute('src')) { error = 'Este formato não toca neste navegador.'; tell(); } });
  return el;
}
// A tela empresta o elemento e devolve ao fechar; movido dentro do documento, ele não para.
export const mount = (box) => box.append(media());
export const release = () => { if (el) holder.append(el); };

const shuffled = (first) => { const rest = queue.map((_, i) => i).filter((i) => i !== first); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; } return [first, ...rest]; };
async function load(i, autoplay = true) {
  const item = queue[i]; if (!item) return;
  const mine = ++ticket; at = i; error = ''; media().pause(); tell();
  let blob = null;
  try { blob = await item.load(); } catch { /* tratado abaixo */ }
  if (mine !== ticket) return;
  if (url) URL.revokeObjectURL(url);
  url = '';
  if (!blob) { el.removeAttribute('src'); el.load(); error = 'O arquivo não está mais disponível.'; tell(); return; }
  url = URL.createObjectURL(blob); el.src = url;
  if (autoplay) el.play().catch(() => tell());
  session(); tell();
}
export function play(items, start = 0) {
  queue = items.slice(); if (!queue.length) return;
  order = shuffle ? shuffled(start) : queue.map((_, i) => i);
  return load(start);
}
export function add(items) {
  if (!queue.length) return play(items);
  for (const item of items) { queue.push(item); order.push(queue.length - 1); }
  tell();
}
export const jump = (i) => load(i);
export function toggle() {
  if (at < 0) return;
  if (el.paused) el.play().catch(() => {}); else el.pause();
}
function step(dir, ended) {
  if (at < 0) return;
  if (ended && repeat === 'one') { el.currentTime = 0; el.play().catch(() => {}); return; }
  let pos = order.indexOf(at) + dir;
  if (pos >= order.length) { if (ended && repeat !== 'all') { tell(); return; } pos = 0; }
  if (pos < 0) pos = order.length - 1;
  return load(order[pos]);
}
export const next = (ended = false) => step(1, ended);
// Passados 3 segundos, "anterior" volta ao começo da faixa.
export function prev() { if (el && el.currentTime > 3) { el.currentTime = 0; return; } return step(-1, false); }
export function toggleShuffle() { shuffle = !shuffle; order = shuffle && at >= 0 ? shuffled(at) : queue.map((_, i) => i); tell(); }
export function cycleRepeat() { repeat = { off: 'all', all: 'one', one: 'off' }[repeat]; tell(); }
export function clear() {
  ticket++; queue = []; order = []; at = -1; error = '';
  if (el) { el.pause(); el.removeAttribute('src'); el.load(); }
  if (url) URL.revokeObjectURL(url);
  url = '';
  if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; }
  tell();
}
// Controles na tela de bloqueio e nos fones.
function session() {
  if (!('mediaSession' in navigator) || !queue[at]) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: queue[at].name.replace(/\.[^.]+$/, ''), artist: 'Azure Den', artwork: [{ src: new URL('../icons/icon-512.png', import.meta.url).href, sizes: '512x512', type: 'image/png' }] });
  const on = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* ação não suportada */ } };
  on('play', () => el.play().catch(() => {}));
  on('pause', () => el.pause());
  on('previoustrack', prev);
  on('nexttrack', () => next());
  on('seekto', (d) => { if (Number.isFinite(d.seekTime)) el.currentTime = d.seekTime; });
}
