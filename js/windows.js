import { ICONS } from './icons.js';
import { get, set } from './prefs.js';
import { zoneAt, zoneRect, nextZone } from './snap.js';

const layer = document.getElementById('windows');
const phone = matchMedia('(max-width: 759px)');
const open = new Map();
let z = 1, active = null, notify = () => {}, ctx = {};
export const isPhone = () => phone.matches;

// Mantém a janela sempre alcançável, mesmo depois de girar a tela ou trocar de monitor.
export function fit(r, W, H) {
  const w = Math.min(Math.max(r.w, 320), W), h = Math.min(Math.max(r.h, 220), H);
  return { w, h, x: Math.min(Math.max(r.x, 0), W - w), y: Math.min(Math.max(r.y, 0), H - h) };
}
const box = () => [layer.clientWidth, layer.clientHeight];
function place(w) {
  // A janela encaixada acompanha o tamanho da área; a solta só é mantida ao alcance.
  const [W, H] = box(), r = w.max ? { x: 0, y: 0, w: W, h: H } : (w.rect = fit(w.snap ? zoneRect(w.snap, W, H) : w.rect, W, H));
  Object.assign(w.el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  w.el.classList.toggle('max', w.max);
  const b = w.el.querySelector('[data-act=max]'); b.setAttribute('aria-label', w.max ? 'Restaurar tamanho' : 'Maximizar'); b.title = b.getAttribute('aria-label');
}
const save = (w) => set('windows', { ...get('windows'), [w.id]: { ...w.rect, max: w.max, snap: w.snap || '' } });
// Encaixa (ou solta, com zona vazia), guardando o tamanho solto para devolver depois.
function snapTo(w, zone) {
  if (!w.snap && !w.max) w.free = { ...w.rect };
  w.max = zone === 'max'; w.snap = w.max ? '' : zone;
  if (!zone && w.free) w.rect = { ...w.free };
  place(w); save(w);
}
export function arrow(key) {
  const w = open.get(active); if (!w) return;
  const zone = nextZone(w.max ? 'max' : w.snap || '', key);
  if (zone === 'min') minimize(w.id); else if (zone !== null) snapTo(w, zone);
}
export const list = () => [...open.values()].map(({ id, title, icon, min }) => ({ id, title, icon, min }));
// Passa para a janela seguinte, na ordem em que foram abertas.
export function cycle() {
  const ids = [...open.keys()]; if (!ids.length) return;
  const id = ids[(ids.indexOf(active) + 1) % ids.length];
  if (isPhone()) ctx.open(id); else focus(id);
}
const changed = () => notify({ visible: [...open.values()].filter((w) => !w.min), active, all: [...open.values()] });

export function focus(id) {
  const w = open.get(id); if (!w) return;
  w.min = false; w.el.hidden = false; w.el.style.zIndex = ++z; active = id;
  for (const o of open.values()) o.el.classList.toggle('active', o === w);
  changed();
}
function next() {
  const top = [...open.values()].filter((w) => !w.min).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
  active = null; if (top) focus(top.id); else changed();
}
export function minimize(id) { const w = open.get(id); if (!w) return; w.min = true; w.el.hidden = true; next(); }
export function close(id) {
  const w = open.get(id); if (!w) return;
  open.delete(id); w.off?.(); w.el.classList.add('closing'); w.el.inert = true;
  setTimeout(() => w.el.remove(), 170); next();
}
export function minimizeAll() { for (const w of open.values()) { w.min = true; w.el.hidden = true; } active = null; changed(); }

let ghost = null;
function zoneOf(ev) { const at = layer.getBoundingClientRect(), [W, H] = box(); return zoneAt(ev.clientX - at.left, ev.clientY - at.top, W, H); }
function showZone(ev) {
  const zone = zoneOf(ev);
  if (!zone) { ghost?.remove(); ghost = null; return; }
  if (!ghost) { ghost = document.createElement('div'); ghost.className = 'snapghost'; layer.append(ghost); }
  const r = zoneRect(zone, ...box());
  Object.assign(ghost.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, zIndex: z });
}
function drag(w, e, resize) {
  if (isPhone() || e.button > 0 || (w.max && resize)) return;
  const [W, H] = box(), sx = e.clientX, sy = e.clientY, t = e.currentTarget; let start = { ...w.rect }, moved = false;
  t.setPointerCapture(e.pointerId); layer.classList.add('dragging');
  const move = (ev) => {
    const dx = ev.clientX - sx, dy = ev.clientY - sy;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    // Arrastar uma janela maximizada ou encaixada devolve o tamanho solto, debaixo do dedo.
    if (!moved && !resize && (w.max || w.snap)) { const free = w.free || w.rect, at = layer.getBoundingClientRect(); start = { ...free, x: sx - at.left - free.w / 2, y: 0 }; }
    if (!moved) { w.max = false; w.snap = ''; }
    moved = true;
    if (!resize) showZone(ev);
    w.rect = fit(resize ? { ...start, w: Math.min(start.w + dx, W - start.x), h: Math.min(start.h + dy, H - start.y) } : { ...start, x: start.x + dx, y: start.y + dy }, W, H);
    place(w);
  };
  const up = (ev) => {
    layer.classList.remove('dragging');
    t.removeEventListener('pointermove', move); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', up);
    ghost?.remove(); ghost = null;
    if (!moved) return;
    const zone = !resize && ev.type === 'pointerup' ? zoneOf(ev) : null;
    if (zone) { w.free = { ...start }; w.max = zone === 'max'; w.snap = w.max ? '' : zone; place(w); }
    else place(w);
    save(w);
  };
  t.addEventListener('pointermove', move); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
}

// No celular há uma tela por vez: as do Den saem, os apps ficam abertos por trás.
function clearPhone(id) {
  for (const w of [...open.values()]) if (w.id !== id) { if (w.app) { w.min = true; w.el.hidden = true; } else { open.delete(w.id); w.off?.(); w.el.remove(); } }
}
export function maximize(id) { const w = open.get(id); if (w) { w.max = true; place(w); } }
export function home() { if (isPhone()) { clearPhone(null); active = null; changed(); } else minimizeAll(); }
export function show(id) {
  if (open.has(id)) { if (isPhone()) clearPhone(id); return focus(id); }
  const def = ctx.define(id); if (!def) return false;
  if (isPhone()) clearPhone(id);
  const el = document.createElement('section');
  el.className = def.app ? 'win appwin' : 'win'; el.dataset.id = id; el.tabIndex = -1; el.setAttribute('role', 'region'); el.setAttribute('aria-label', def.title);
  const title = ctx.esc(def.title);
  el.innerHTML = `<div class="bar">${def.icon || ''}<h2>${title}</h2>${def.tools || ''}<button type="button" class="wm min" data-act="min" aria-label="Minimizar" title="Minimizar">${ICONS.min}</button><button type="button" class="wm" data-act="max">${ICONS.max}</button><button type="button" data-act="close" aria-label="Fechar" title="Fechar">${ICONS.close}</button></div><div class="body">${def.html()}</div><div class="grip" aria-hidden="true"></div>`;
  const [W, H] = box(), n = open.size, old = get('windows')[id], num = (v) => Number.isFinite(v);
  const ok = old && [old.x, old.y, old.w, old.h].every(num);
  const w = { id, el, app: !!def.app, title: def.short || def.title, icon: def.icon, min: false, max: !!(ok && old.max), snap: (ok && /^(left|right|tl|tr|bl|br)$/.test(old.snap) && old.snap) || '', rect: ok ? { x: old.x, y: old.y, w: old.w, h: old.h } : { w: def.size[0], h: def.size[1], x: (W - def.size[0]) / 2 + n * 30, y: Math.max(12, (H - def.size[1]) / 3) + n * 30 } };
  open.set(id, w); layer.append(el); place(w);
  const bar = el.querySelector('.bar'), toggle = () => snapTo(w, w.max ? '' : 'max');
  bar.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) drag(w, e, false); });
  bar.addEventListener('dblclick', (e) => { if (!e.target.closest('button') && !isPhone()) toggle(); });
  el.querySelector('.grip').addEventListener('pointerdown', (e) => drag(w, e, true));
  // Sem isto, um texto já selecionado vira arrasto nativo e o navegador cancela o gesto.
  for (const h of [bar, el.querySelector('.grip')]) h.addEventListener('mousedown', (e) => { if (!e.target.closest('button')) e.preventDefault(); });
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener('pointerdown', () => { if (active !== id && open.has(id)) focus(id); });
  bar.addEventListener('click', (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (act === 'min') ctx.minimizeScreen(id); else if (act === 'max') toggle(); else if (act === 'close') ctx.closeScreen(id);
  });
  w.off = def.wire?.(el, ctx);
  focus(id); el.focus({ preventScroll: true });
}
export const state = () => ({ active, ids: [...open.keys()], app: !!open.get(active)?.app });
export function init(context, onChange) {
  ctx = context; notify = onChange;
  // Toque dentro de um app não chega ao Den; o foco no quadro é o sinal para trazer a janela à frente.
  addEventListener('blur', () => setTimeout(() => { const id = document.activeElement?.tagName === 'IFRAME' && document.activeElement.closest('.win')?.dataset.id; if (id && id !== active) focus(id); }));
  phone.addEventListener('change', () => { if (phone.matches && active) clearPhone(active); changed(); });
  new ResizeObserver(() => { for (const w of open.values()) place(w); }).observe(layer);
}
