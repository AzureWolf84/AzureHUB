// Peças comuns do gerenciador: ordem, grade, miniaturas, detalhes e a área de transferência.
import { esc } from './catalog.js';
import { kindOf } from './viewer.js';

export const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2).replace('.', ',')} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : n ? `${Math.max(1, Math.round(n / 1e3))} KB` : '0 KB');
export const MARK = { folder: 'Pasta', image: 'Imagem', video: 'Vídeo', audio: 'Áudio', pdf: 'PDF', text: 'Texto', '': 'Arquivo' };
export const FOLDER = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 19V5h6l2 3h10v11z"/></svg>';
export const ext = (name) => (name.includes('.') ? name.split('.').pop() : '?').slice(0, 4);

// Uma só área de transferência: o que se copia em Meus arquivos cola no aparelho, e o contrário.
export const clipboard = { value: null };

const KEY = 'azure-den-arquivos-vista';
const BY = [['nome', 'Nome'], ['data', 'Data'], ['tamanho', 'Tamanho'], ['tipo', 'Tipo']];
export function prefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* sem preferência salva */ }
  return { by: BY.some(([id]) => id === p.by) ? p.by : 'nome', desc: !!p.desc, grid: !!p.grid };
}
export const setPrefs = (patch) => { try { localStorage.setItem(KEY, JSON.stringify({ ...prefs(), ...patch })); } catch { /* segue sem guardar */ } };

// Pastas sempre primeiro; o critério escolhido vale dentro de cada grupo.
export function sort(rows, { by, desc } = prefs()) {
  const name = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true });
  const cmp = { nome: name, data: (a, b) => (a.at || 0) - (b.at || 0), tamanho: (a, b) => (a.size || 0) - (b.size || 0), tipo: (a, b) => ext(a.name).localeCompare(ext(b.name)) }[by];
  return [...rows].sort((a, b) => (a.type === b.type ? (cmp(a, b) || name(a, b)) * (desc ? -1 : 1) : a.type === 'folder' ? -1 : 1));
}
export const viewBar = () => {
  const p = prefs();
  return `<label>Ordenar<select data-v="by">${BY.map(([id, label]) => `<option value="${id}"${p.by === id ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    <button type="button" class="btn small alt" data-v="desc">${p.desc ? 'Decrescente' : 'Crescente'}</button><button type="button" class="btn small alt" data-v="grid">${p.grid ? 'Ver em lista' : 'Ver em grade'}</button>`;
};
// Liga a barra de ordem e redesenha quando ela muda.
export function wireView(bar, redraw) {
  const paint = () => { bar.innerHTML = viewBar(); };
  bar.addEventListener('change', (e) => { if (e.target.matches('[data-v=by]')) { setPrefs({ by: e.target.value }); redraw(); } });
  bar.addEventListener('click', (e) => {
    const v = e.target.closest('button[data-v]')?.dataset.v; if (!v) return;
    setPrefs({ [v]: !prefs()[v] }); paint(); redraw();
  });
  paint();
}

/* Miniaturas: só imagens de até 20 MB, feitas quando aparecem na tela e guardadas enquanto o Den estiver aberto. */
const made = new Map();
async function shrink(blob) {
  const bmp = await createImageBitmap(blob), k = Math.min(1, 192 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return c.toDataURL('image/webp', 0.7);
}
// get(el) devolve o arquivo da linha; key(el) muda quando o conteúdo muda.
export function thumbs(list, key, get) {
  const paint = (el, url) => { const i = document.createElement('img'); i.src = url; i.alt = ''; i.className = 'mini'; el.replaceWith(i); };
  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      const k = key(target);
      (async () => {
        const blob = await get(target); if (!blob || blob.size > 20e6) return;
        const url = await shrink(blob); made.set(k, url);
        if (target.isConnected) paint(target, url);
      })().catch(() => { /* imagem que o navegador não lê fica com o nome da extensão */ });
    }
  });
  for (const el of list.querySelectorAll('[data-thumb]')) { const k = key(el); if (made.has(k)) paint(el, made.get(k)); else seen.observe(el); }
  return () => seen.disconnect();
}
export const icon = (n) => (n.type === 'folder' ? FOLDER : `<span class="ext"${kindOf(n.name, n.mime) === 'image' ? ' data-thumb' : ''}>${esc(ext(n.name))}</span>`);

export function details(title, rows) {
  const d = document.createElement('dialog'); d.className = 'openwith details'; d.setAttribute('aria-label', `Detalhes de ${title}`);
  d.innerHTML = `<h2>Detalhes</h2><dl>${rows.filter(([, v]) => v !== '' && v != null).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl><button type="button" class="btn alt">Fechar</button>`;
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('button')) d.close(); });
  document.body.append(d); d.showModal();
}
export async function dimensions(blob) {
  try { const b = await createImageBitmap(blob), out = `${b.width} × ${b.height}`; b.close(); return out; } catch { return ''; }
}
