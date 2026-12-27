// Área de trabalho do início: ícones que se movem, pastas e menu por toque longo.
import * as cat from './catalog.js';
import * as desk from './desk.js';
import * as wm from './windows.js';
import { iconOf, opener } from './screens-apps.js';
import { get, set } from './prefs.js';
import { ICONS } from './icons.js';
import * as widgets from './widgets.js';

const HOLD = 450, SLACK = 8;
let ctx = {}, el = null, list = [], press = null, sheet = null, quiet = 0, late = false, pointer = '';
const { esc } = cat;
const app = (id) => cat.favs().find((i) => i.id === id);
const nameOf = (e) => (e.ids ? e.name : app(e.id)?.name || '');

function tile(e, n) {
  const extra = `data-i="${n}" draggable="false"`;
  if (!e.ids) { const i = app(e.id); return opener(i, 'app', `${iconOf(i)}<span>${esc(i.short)}</span>`, `title="${esc(i.name)}" ${extra}`); }
  const apps = e.ids.map(app);
  return `<button type="button" class="app folder" ${extra} data-slugs="${esc(apps.map((i) => i.slug).join(' '))}" aria-label="Pasta ${esc(e.name)}, ${apps.length} apps"><span class="minis">${apps.slice(0, 4).map(iconOf).join('')}</span><span>${esc(e.name)}</span></button>`;
}
export function mark() {
  const open = new Set(wm.state().ids);
  for (const b of el?.querySelectorAll('[data-i]') || []) b.classList.toggle('on', (b.dataset.slugs || b.dataset.ficha || '').split(' ').some((s) => open.has(`app-${s}`)));
}
export function paint() {
  if (!el) return;
  if (press?.dragging) { late = true; return; } // não troca os ícones debaixo do dedo
  list = desk.group(cat.favs().map((i) => i.id), get('folders'));
  el.innerHTML = list.length ? `${list.map(tile).join('')}<button type="button" class="link arrange" data-arrange>Organizar</button>` : '<p>Toque na estrela de um app para trazê-lo ao início.</p>';
  mark();
}
function apply(next) {
  if (next === list) return;
  const { ids, folders } = desk.flatten(next);
  if (!set('folders', folders)) ctx.toast('O navegador não permitiu salvar');
  cat.setFavs(ids); paint();
}

/* Folhas: menu do ícone, pasta aberta e organização */
function shut() { if (!sheet) return; const s = sheet; sheet = null; s.close(); s.remove(); }
function openSheet(label, html, onClick) {
  shut();
  const born = Date.now(), d = document.createElement('dialog');
  d.className = 'sheet'; d.setAttribute('aria-label', label);
  d.innerHTML = `<div class="head"><h2>${esc(label)}</h2><button type="button" class="wm" data-x aria-label="Fechar">${ICONS.close}</button></div>${html}`;
  d.addEventListener('close', () => { d.remove(); if (sheet === d) sheet = null; });
  d.addEventListener('click', (e) => {
    // O toque longo ainda pode soltar um clique sobre a folha recém-aberta: fundo ou botão.
    if (Date.now() - born < 350) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.target === d) return shut();
    if (e.target.closest('[data-x]')) return shut();
    onClick(e, d);
  });
  document.body.append(d); sheet = d; d.showModal();
}
const buttons = (items) => `<div class="menu-list">${items.map(([k, t]) => `<button type="button" data-do="${k}">${t}</button>`).join('')}</div>`;
function menu(n) {
  const e = list[n]; if (!e) return;
  const i = !e.ids && app(e.id);
  openSheet(nameOf(e), buttons([
    ['open', 'Abrir'], ...(i ? [['info', 'Ver ficha']] : [['rename', 'Renomear']]),
    ...(n > 0 ? [['prev', 'Mover para antes']] : []), ...(n < list.length - 1 ? [['next', 'Mover para depois']] : []),
    ...(list.length > 1 ? [['join', 'Juntar em pasta com…']] : []),
    ...(i ? [['remove', 'Tirar do início']] : [['dissolve', 'Desfazer a pasta']]),
  ]), (ev) => {
    const k = ev.target.closest('[data-do]')?.dataset.do; if (!k) return;
    if (k === 'join') return joinSheet(n);
    shut();
    if (k === 'open') { if (e.ids) folder(n); else ctx.launch(i); }
    else if (k === 'info') ctx.open(`ficha-${i.slug}`);
    else if (k === 'rename') folder(n, true);
    else if (k === 'prev') apply(desk.move(list, n, n - 1));
    else if (k === 'next') apply(desk.move(list, n, n + 2));
    else if (k === 'remove') { cat.toggleFav(e.id); ctx.toast('Saiu dos favoritos'); }
    else if (k === 'dissolve') apply(desk.dissolve(list, n));
    el.querySelector(`[data-i="${Math.min(k === 'prev' ? n - 1 : k === 'next' ? n + 1 : n, list.length - 1)}"]`)?.focus({ preventScroll: true });
  });
}
function joinSheet(n) {
  openSheet('Juntar com', buttons(list.map((e, k) => [k, esc(nameOf(e))]).filter(([k]) => k !== n)), (ev) => {
    const k = ev.target.closest('[data-do]')?.dataset.do; if (k === undefined) return;
    shut(); apply(desk.merge(list, n, Number(k)));
  });
}
function folder(n, renaming = false) {
  const f = list[n]; if (!f?.ids) return;
  openSheet(f.name, `<ul class="inside">${f.ids.map(app).map((i) => `<li>${opener(i, 'app', `${iconOf(i)}<span>${esc(i.short)}</span>`, `title="${esc(i.name)}"`)}<button type="button" class="link" data-out="${esc(i.id)}" aria-label="Tirar ${esc(i.name)} da pasta">Tirar</button></li>`).join('')}</ul>
    <label class="field">Nome da pasta<input id="folder-name" maxlength="24" autocomplete="off" value="${esc(f.name)}"></label>`, (ev, d) => {
    const out = ev.target.closest('[data-out]')?.dataset.out;
    if (out) { apply(desk.takeOut(list, n, out)); if (list[n]?.ids) folder(n); else shut(); return; }
    // O app abre pelo clique geral do Den; a pasta só sai da frente.
    if (ev.target.closest('.app')) d.close();
  });
  const input = sheet.querySelector('#folder-name');
  input.addEventListener('change', () => { apply(desk.rename(list, n, input.value)); input.value = list[n].name; sheet.querySelector('h2').textContent = list[n].name; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
  if (renaming) input.select();
}
export function arrange() {
  openSheet('Organizar o início', `<p class="hint">Arraste um ícone para mudar a ordem. Solte um sobre o outro para criar uma pasta. No toque, segure antes de arrastar; segurar e soltar abre o menu.</p>
    <h3>Blocos na tela</h3>${widgets.LIST.map(([id, title]) => `<label class="check"><input type="checkbox" data-widget="${id}" ${get('widgets').includes(id) ? 'checked' : ''}><span>${title}</span></label>`).join('')}
    <p class="hint">Ícones em pastas e blocos valem para este aparelho.</p>`, () => {});
  sheet.addEventListener('change', (e) => { if (!e.target.dataset.widget) return; widgets.toggle(e.target.dataset.widget, e.target.checked); });
}

/* Arrastar e toque longo */
function aim(x, y) {
  const t = document.elementFromPoint(x, y)?.closest('[data-i]');
  if (!t || !el.contains(t)) return null;
  const n = Number(t.dataset.i), r = t.getBoundingClientRect(), at = (x - r.left) / r.width;
  if (n === press.n) return null;
  return { el: t, n, kind: at > 0.3 && at < 0.7 ? 'into' : at <= 0.3 ? 'before' : 'after' };
}
function show(target) {
  for (const b of el.querySelectorAll('.into,.before,.after')) b.classList.remove('into', 'before', 'after');
  if (target) target.el.classList.add(target.kind);
}
function reset() {
  if (!press) return;
  clearTimeout(press.timer); press.el.classList.remove('lift'); press.ghost?.remove(); show(null); press = null;
  if (late) { late = false; paint(); }
}
const hush = () => { quiet = Date.now() + 400; };
function down(e) {
  pointer = e.pointerType;
  const t = e.target.closest('[data-i]'); if (!t || e.button !== 0) return;
  reset(); quiet = 0;
  press = { el: t, n: Number(t.dataset.i), id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', armed: false, dragging: false };
  if (press.touch) press.timer = setTimeout(() => { press.armed = true; press.el.classList.add('lift'); navigator.vibrate?.(12); }, HOLD);
}
function drag(e) {
  if (!press || e.pointerId !== press.id) return;
  if (!press.dragging) {
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < SLACK) return;
    if (press.touch && !press.armed) return reset(); // era rolagem
    press.dragging = true;
    const g = press.el.cloneNode(true); g.classList.add('ghosticon'); g.removeAttribute('data-i'); g.removeAttribute('data-app'); g.style.width = `${press.el.offsetWidth}px`;
    document.body.append(g); press.ghost = g; press.el.classList.add('lift');
  }
  press.ghost.style.left = `${e.clientX}px`; press.ghost.style.top = `${e.clientY}px`;
  press.target = aim(e.clientX, e.clientY); show(press.target);
}
function up(e) {
  if (!press || e.pointerId !== press.id) return;
  const { dragging, armed, target, n } = press;
  if (dragging || armed) hush();
  reset();
  if (dragging) { if (target) apply(target.kind === 'into' ? desk.merge(list, n, target.n) : desk.move(list, n, target.n + (target.kind === 'after' ? 1 : 0))); }
  else if (armed) menu(n);
}
function cancel(e) {
  if (!press || e.pointerId !== press.id) return;
  const { dragging, armed, n } = press;
  if (armed) hush();
  reset();
  if (armed && !dragging) menu(n);
}

export function init(context) {
  ctx = context; el = document.getElementById('shortcuts');
  el.addEventListener('pointerdown', down);
  addEventListener('pointermove', drag); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
  el.addEventListener('touchmove', (e) => { if (press?.armed) e.preventDefault(); }, { passive: false });
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener('keydown', () => { pointer = ''; });
  el.addEventListener('contextmenu', (e) => {
    const t = e.target.closest('[data-i]'); if (!t) return;
    e.preventDefault();
    if (pointer !== 'touch' && pointer !== 'pen') menu(Number(t.dataset.i)); // no toque, quem abre é o toque longo
  });
  el.addEventListener('click', (e) => {
    if (Date.now() < quiet) { e.preventDefault(); e.stopPropagation(); return; }
    const f = e.target.closest('.folder'); if (f) folder(Number(f.dataset.i));
    else if (e.target.closest('[data-arrange]')) arrange();
  });
  widgets.init(document.getElementById('widgets'));
  cat.onChange(paint);
  paint();
}
