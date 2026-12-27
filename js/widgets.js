// Blocos opcionais da tela inicial. Nada aqui sai do aparelho.
import { get, set } from './prefs.js';
import { size } from './size.js';

const NOTE = 'azure-den.nota';
export const LIST = [['nota', 'Nota rápida'], ['calendario', 'Calendário'], ['aparelho', 'Este aparelho']];
let box = null, month = 0, today = '';
const read = () => { try { return localStorage.getItem(NOTE) || ''; } catch { return ''; } };

function calendar() {
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + month, 1);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), title = first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const cells = [...Array(first.getDay()).fill(''), ...Array.from({ length: days }, (_, i) => i + 1)];
  return `<header><button type="button" data-month="-1" aria-label="Mês anterior">‹</button><h2>${title[0].toUpperCase()}${title.slice(1)}</h2><button type="button" data-month="1" aria-label="Próximo mês">›</button></header>
    <div class="month">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d) => `<b aria-hidden="true">${d}</b>`).join('')}${cells.map((d) => `<span${d && !month && d === now.getDate() ? ' class="today" aria-current="date"' : ''}>${d}</span>`).join('')}</div>`;
}
const HTML = {
  nota: () => '<header><h2>Nota rápida</h2></header><textarea id="note" rows="4" maxlength="2000" placeholder="Anote aqui" aria-label="Nota rápida"></textarea>',
  calendario: calendar,
  aparelho: () => '<header><h2>Este aparelho</h2></header><dl><div><dt>Bateria</dt><dd data-f="bateria">Lendo</dd></div><div><dt>Espaço livre</dt><dd data-f="espaco">Lendo</dd></div><div><dt>Rede</dt><dd data-f="rede">Lendo</dd></div></dl>',
};
async function facts() {
  const el = box?.querySelector('[data-w=aparelho]'); if (!el) return;
  const put = (k, v) => { el.querySelector(`[data-f=${k}]`).textContent = v; };
  put('rede', navigator.onLine ? 'Conectado' : 'Sem internet');
  try { const b = await navigator.getBattery(); put('bateria', `${Math.round(b.level * 100)}%${b.charging ? ', carregando' : ''}`); } catch { put('bateria', 'Não informada'); }
  try { const e = await navigator.storage.estimate(); put('espaco', e.quota ? size(Math.max(0, e.quota - e.usage)) : 'Não informado'); } catch { put('espaco', 'Não informado'); }
}
function draw() {
  const on = LIST.map(([id]) => id).filter((id) => get('widgets').includes(id));
  box.hidden = !on.length;
  document.getElementById('inicio').classList.toggle('has-widgets', !!on.length);
  box.innerHTML = on.map((id) => `<div class="widget" data-w="${id}">${HTML[id]()}</div>`).join('');
  const note = box.querySelector('#note'); if (note) note.value = read();
  today = new Date().toDateString(); facts();
}
export function toggle(id, on) {
  const now = get('widgets').filter((x) => x !== id);
  set('widgets', on ? [...now, id] : now); draw();
}
export function init(el) {
  box = el;
  box.addEventListener('input', (e) => { if (e.target.id === 'note') try { localStorage.setItem(NOTE, e.target.value); } catch { /* sem espaço */ } });
  box.addEventListener('click', (e) => {
    const step = e.target.closest('[data-month]')?.dataset.month; if (!step) return;
    month += Number(step); box.querySelector('[data-w=calendario]').innerHTML = calendar();
    box.querySelector(`[data-month="${step}"]`).focus();
  });
  addEventListener('online', facts); addEventListener('offline', facts);
  // O dia vira com o Den aberto; a nota não é tocada enquanto se escreve.
  const later = () => { if (!document.hidden && new Date().toDateString() !== today && document.activeElement?.id !== 'note') { month = 0; draw(); } else if (!document.hidden) facts(); };
  document.addEventListener('visibilitychange', later); setInterval(later, 6e4);
  draw();
}
