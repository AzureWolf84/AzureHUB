import * as cat from './catalog.js';
import * as fs from './files.js';
import { goTo } from './screens-mine.js';
import { iconOf, actionWord } from './screens-apps.js';
import { ICONS } from './icons.js';
const box = document.getElementById('palette'), input = document.getElementById('palette-input'), out = document.getElementById('palette-list');
let rows = [], at = 0, ctx = {}, screens = [], files = [];

function results(q) {
  const apps = (q.trim() ? cat.search(q) : cat.favs()).slice(0, 8).map((i) => ({ icon: iconOf(i), title: i.name, sub: `${actionWord(i)}. ${i.about}`, run: () => ctx.launch(i) }));
  const words = cat.plain(q).split(/\s+/).filter(Boolean);
  const places = q.trim() ? screens.filter((s) => words.every((w) => cat.plain(`${s.title} ${s.words}`).includes(w))).map((s) => ({ icon: ICONS[s.icon], title: s.title, sub: s.sub || 'Tela do Azure Den', run: () => ctx.open(s.id) })) : [];
  const found = words.length ? files.filter((n) => !n.trashed && fs.alive(files, n.id) && words.every((w) => cat.plain(n.name).includes(w))).sort((a, b) => (b.used || b.at) - (a.used || a.at)).slice(0, 6)
    .map((n) => ({ icon: ICONS.arquivos, title: n.name, sub: `${n.type === 'folder' ? 'Pasta' : 'Arquivo'} em ${['Meus arquivos', ...fs.pathOf(files, n.parent).map((p) => p.name)].join(' / ')}`, run: () => { goTo(n.id); ctx.open('arquivos'); } })) : [];
  return [...apps, ...places, ...found];
}
function draw() {
  rows = results(input.value); at = Math.min(at, Math.max(0, rows.length - 1));
  out.innerHTML = rows.length ? rows.map((r, n) => `<li role="option" id="pr-${n}" aria-selected="${n === at}" data-n="${n}">${r.icon}<span><b>${cat.esc(r.title)}</b><span>${cat.esc(r.sub)}</span></span></li>`).join('') : `<li class="none" role="presentation">Nada encontrado para “${cat.esc(input.value)}”</li>`;
  input.setAttribute('aria-activedescendant', rows.length ? `pr-${at}` : '');
}
const pick = (n) => { const r = rows[n]; if (!r) return; box.close(); r.run(); };
export function openPalette() { if (box.open) return; input.value = ''; at = 0; draw(); box.showModal(); input.focus(); fs.all().then((all) => { files = all; if (box.open) draw(); }).catch(() => {}); }
export function initPalette(context, list) {
  ctx = context; screens = list;
  input.addEventListener('input', () => { at = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (rows.length) at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; draw(); out.children[at]?.scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter') { e.preventDefault(); pick(at); }
  });
  out.addEventListener('click', (e) => { const li = e.target.closest('[data-n]'); if (li) pick(+li.dataset.n); });
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); } });
}
