// Início dos Arquivos: todos os lugares, quanto cada tipo ocupa, favoritos e recentes.
import * as fs from './files.js';
import * as games from './games.js';
import * as device from './device.js';
import { connected } from './onedrive.js';
import { goTo } from './screens-mine.js';
import { kindOf } from './viewer.js';
import { esc } from './catalog.js';
import { size, icon, ext } from './fsview.js';

const TYPES = [['image', 'Imagens'], ['video', 'Vídeos'], ['audio', 'Áudio'], ['doc', 'Documentos'], ['pack', 'Pacotes'], ['other', 'Outros']];
const typeOf = (n) => { const k = kindOf(n.name, n.mime); return k === 'pdf' || k === 'text' || /^(docx?|xlsx?|pptx?|odt|ods)$/i.test(ext(n.name)) ? 'doc' : k || (/^(zip|rar|7z|gz|tar)$/i.test(ext(n.name)) ? 'pack' : 'other'); };
const items = (n) => (n === 1 ? '1 arquivo' : `${n} arquivos`);

export function homeTab(root, ctx, show) {
  let turn = 0;
  async function open() {
    const mine = ++turn;
    const [list, played, roots, quota] = await Promise.all([fs.all(), games.list().catch(() => []), device.supported() ? device.roots().catch(() => []) : [], navigator.storage?.estimate?.().catch(() => null)]);
    if (mine !== turn) return;
    const live = list.filter((n) => n.type === 'file' && fs.alive(list, n.id)), bin = list.filter((n) => n.type === 'file' && !fs.alive(list, n.id));
    const sum = (rows) => rows.reduce((s, n) => s + (n.size || 0), 0);
    const bars = [...TYPES.map(([id, label]) => [label, sum(live.filter((n) => typeOf(n) === id))]), ['Jogos', sum(played)], ['Lixeira', sum(bin)]].filter(([, v]) => v);
    const top = Math.max(1, ...bars.map(([, v]) => v));
    const place = (go, title, note) => `<button type="button" class="place" data-h="${go}"><b>${title}</b><small>${note}</small></button>`;
    const line = (n) => `<li><button type="button" class="node" data-h="file" data-id="${n.id}">${icon(n)}<span><b>${esc(n.name)}</b><small>${esc(['Meus arquivos', ...fs.pathOf(list, n.parent).map((p) => p.name)].join(' / '))}</small></span></button></li>`;
    const favs = list.filter((n) => n.fav && fs.alive(list, n.id)), recent = fs.recent(list, 5);
    root.innerHTML = `<div class="places">
      ${place('meus', 'Meus arquivos', `${items(live.length)}, ${size(sum(live))}`)}
      ${place('aparelho', 'Aparelho', !device.supported() ? 'Indisponível neste navegador' : roots.length ? (roots.length === 1 ? esc(roots[0].name) : `${roots.length} pastas`) : 'Abrir uma pasta')}
      ${place('nuvem', 'OneDrive', connected() ? 'Conectado' : 'Não conectado')}
      ${place('jogos', 'Jogos', `${played.length === 1 ? '1 jogo' : `${played.length} jogos`}, ${size(sum(played))}`)}
      ${place('envios', 'Envios', 'Entre seus aparelhos')}</div>
      <section><h3>Espaço</h3>${bars.length ? `<ul class="usage">${bars.map(([label, v]) => `<li><span>${label}</span><meter min="0" max="${top}" value="${v}">${size(v)}</meter><b>${size(v)}</b></li>`).join('')}</ul>` : '<p class="hint">Nada guardado no Den ainda.</p>'}
        ${quota?.quota ? `<p class="hint">O Den usa ${size(quota.usage)} de ${size(quota.quota)} que o navegador reserva para ele.</p>` : ''}</section>
      ${favs.length ? `<section><h3>Favoritos</h3><ul class="nodes">${favs.slice(0, 8).map(line).join('')}</ul></section>` : ''}
      ${recent.length ? `<section><h3>Recentes</h3><ul class="nodes">${recent.map(line).join('')}</ul></section>` : ''}`;
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-h]'); if (!b) return;
    const to = b.dataset.h;
    if (to === 'file') goTo(b.dataset.id);
    else if (to === 'jogos') ctx.open('emulador');
    else show(to);
  });
  const again = () => { if (!root.hidden) open(); };
  addEventListener('den-files', again);
  return { open, off() { turn++; removeEventListener('den-files', again); } };
}
