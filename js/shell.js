// Painel do sistema: apps abertos, controles rápidos e histórico de avisos. Tudo fica no aparelho.
import { ICONS } from './icons.js';
import { get, set } from './prefs.js';
import { applyTheme } from './theme.js';
import * as alerts from './alerts.js';
import * as lock from './lock.js';
import * as wm from './windows.js';

const KEY = 'azure-den.avisos-lista', SEEN = 'azure-den.avisos-vistos', MAX = 30, HOUR = 36e5;
const THEMES = { auto: 'do aparelho', light: 'dia', dark: 'noite' };
let ctx = {}, panel = null, wake = null, awake = false;

const read = () => { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l.filter((n) => n && typeof n.text === 'string') : []; } catch { return []; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem espaço: o painel segue sem histórico */ } };
const unread = () => { let seen = 0; try { seen = Number(localStorage.getItem(SEEN) || 0); } catch { /* sem acesso */ } return read().filter((n) => n.t > seen).length; };

export function badge() {
  const b = document.getElementById('painel'); if (!b) return;
  const n = unread();
  b.querySelector('.count').textContent = n ? String(Math.min(n, 9)) : '';
  b.setAttribute('aria-label', n ? `Painel, ${n} avisos novos` : 'Painel');
}
// O mesmo aviso repetido em menos de uma hora só atualiza o horário.
export function record(text, screen) {
  const now = Date.now(), list = read().filter((n) => !(n.text === text && now - n.t < HOUR));
  write(KEY, JSON.stringify([{ t: now, text, screen }, ...list].slice(0, MAX)));
  badge(); if (panel) draw();
}

async function holdScreen() {
  if (!awake || document.hidden || (wake && !wake.released)) return;
  try { wake = await navigator.wakeLock.request('screen'); } catch { awake = false; ctx.toast('O aparelho não permitiu manter a tela ligada'); if (panel) draw(); }
}
const CONTROLS = [
  { id: 'tema', label: () => `Tema ${THEMES[get('theme')]}`, run() { const k = Object.keys(THEMES); set('theme', k[(k.indexOf(get('theme')) + 1) % k.length]); applyTheme(); } },
  { id: 'avisos', show: () => alerts.supported, on: () => alerts.on(), label: () => 'Avisos do sistema', async run() { if (!(await alerts.toggle())) ctx.toast('A permissão de notificação está bloqueada no navegador'); } },
  { id: 'tela', show: () => 'wakeLock' in navigator, on: () => awake, label: () => 'Manter tela ligada', async run() { awake = !awake; if (awake) await holdScreen(); else { await wake?.release(); wake = null; } } },
  { id: 'cheia', show: () => document.fullscreenEnabled, on: () => !!document.fullscreenElement, label: () => 'Tela cheia', async run() { close(); await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => ctx.toast('A tela cheia foi recusada')); } },
  { id: 'bloquear', label: () => (lock.enabled() ? 'Bloquear agora' : 'Ativar bloqueio'), run() { close(); if (lock.enabled()) lock.lockNow(); else ctx.open('ajustes'); } },
  { id: 'inicio', label: () => 'Organizar início', run() { close(); ctx.arrange(); } },
  { id: 'sistema', label: () => 'Sistema', run() { close(); ctx.open('sistema'); } },
  { id: 'recarregar', label: () => 'Recarregar o Den', run() { location.reload(); } },
];

const when = (t) => { const d = new Date(t), hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? hm : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hm}`; };
async function status() {
  const el = panel?.querySelector('.status'); if (!el) return;
  const parts = [navigator.onLine ? 'Com internet' : 'Sem internet'];
  try { const b = await navigator.getBattery(); parts.push(`bateria ${Math.round(b.level * 100)}%${b.charging ? ', carregando' : ''}`); } catch { /* navegador não informa */ }
  el.textContent = parts.join(', ');
}
function draw() {
  const open = wm.list(), list = read(), e = ctx.esc;
  const focus = document.activeElement?.closest?.('.shell [data-c]')?.dataset.c;
  panel.innerHTML = `<div class="head"><h2>Painel</h2><p class="status"></p><button type="button" class="wm" data-x aria-label="Fechar">${ICONS.close}</button></div>
    <section><h3>Abertos</h3>${open.length ? `<ul class="open">${open.map((w) => `<li><button type="button" class="go" data-go-win="${e(w.id)}">${w.icon || ICONS[w.id] || ICONS.apps}<span>${e(w.title)}</span></button><button type="button" class="wm" data-end="${e(w.id)}" aria-label="Encerrar ${e(w.title)}">${ICONS.close}</button></li>`).join('')}</ul>` : '<p class="hint">Nada aberto.</p>'}</section>
    <section><h3>Controles</h3><div class="controls">${CONTROLS.filter((c) => !c.show || c.show()).map((c) => `<button type="button" data-c="${c.id}"${c.on ? ` aria-pressed="${c.on()}"` : ''}>${c.label()}</button>`).join('')}</div></section>
    <section><h3>Avisos</h3>${list.length ? `<ul class="news">${list.map((n) => `<li><button type="button" data-news="${e(n.screen || '')}"><span>${e(n.text)}</span><time>${when(n.t)}</time></button></li>`).join('')}</ul><button type="button" class="link" data-clear>Limpar avisos</button>` : '<p class="hint">Nenhum aviso.</p>'}</section>
    ${wm.isPhone() ? '' : '<p class="hint keys">Ctrl+Alt+P abre este painel. Alt e a tecla acima do Tab troca de janela. Ctrl+Alt e as setas encaixam a janela.</p>'}`;
  if (focus) panel.querySelector(`[data-c="${focus}"]`)?.focus();
  status();
}
export function close() { if (!panel) return; const p = panel; panel = null; p.close(); p.remove(); }
export function toggle() {
  if (panel) return close();
  if (document.querySelector('dialog[open]')) return;
  panel = document.createElement('dialog'); panel.className = 'shell'; panel.setAttribute('aria-label', 'Painel');
  panel.addEventListener('close', () => { if (panel && !panel.open) { panel.remove(); panel = null; } });
  panel.addEventListener('click', async (ev) => {
    if (ev.target === panel) return close(); // toque fora
    const b = ev.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if ('x' in d) close();
    else if (d.goWin) { close(); ctx.open(d.goWin); }
    else if (d.end) { ctx.closeScreen(d.end); draw(); }
    else if (d.c) { await CONTROLS.find((c) => c.id === d.c).run(); if (panel) draw(); }
    else if ('news' in d) { if (d.news) { close(); ctx.open(d.news); } }
    else if ('clear' in d) { write(KEY, '[]'); draw(); }
  });
  document.body.append(panel); draw(); panel.showModal();
  write(SEEN, String(Date.now())); badge();
}

export function init(context) {
  ctx = context;
  const b = document.getElementById('painel');
  b.innerHTML = `${ICONS.sino}<span class="count"></span>`; b.addEventListener('click', toggle); badge();
  document.addEventListener('visibilitychange', holdScreen);
  addEventListener('online', status); addEventListener('offline', status);
  addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.code === 'KeyP') { e.preventDefault(); toggle(); return; }
    if (document.querySelector('dialog[open]')) return;
    if (e.altKey && !e.ctrlKey && e.code === 'Backquote') { e.preventDefault(); wm.cycle(); }
    else if (e.ctrlKey && e.altKey && e.key.startsWith('Arrow') && !wm.isPhone()) { e.preventDefault(); wm.arrow(e.key); }
  });
}
