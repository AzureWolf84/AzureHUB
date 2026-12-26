// Tela "Rota": escolhe o destino aqui; a Garagem traça o caminho, abre o cronômetro e inicia a corrida.
// Os dois apps dividem o mesmo endereço, então o pedido fica só no armazenamento deste aparelho.
import * as cat from './catalog.js';
import { ICONS } from './icons.js';

const PEDIDO = 'garagem.rotaPendente';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ABBR = { r: 'rua', av: 'avenida', al: 'alameda', tv: 'travessa', trav: 'travessa', pc: 'praca', pca: 'praca', rod: 'rodovia', est: 'estrada', dr: 'doutor', prof: 'professor', eng: 'engenheiro', cel: 'coronel', sen: 'senador', pres: 'presidente', pe: 'padre', sto: 'santo', sta: 'santa' };
const words = (q) => norm(String(q).split(/,|\s[-–]\s|\bn[º°.]/i)[0]).replace(/\s+\d+$/, '').split(' ').filter(Boolean).map((w, i, a) => (ABBR[w] && a.length > 1 ? ABBR[w] : w));
const meters = (a, b) => Math.hypot((b[0] - a[0]) * 110540, (b[1] - a[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
const far = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
let index = null;
async function streets() {
  if (index) return index;
  const url = new URL('vias/nomes.json', cat.bySlugOf('garagem').url).href;
  const res = (await caches.match(url).catch(() => null)) || (await fetch(url));
  if (!res.ok) throw new Error('indisponível');
  const j = await res.json();
  index = { names: j.n, norm: j.n.map((n) => ` ${norm(n)} `), p: j.p };
  return index;
}
const position = () => new Promise((ok) => {
  if (!navigator.geolocation) return ok(null);
  navigator.geolocation.getCurrentPosition((p) => ok([p.coords.latitude, p.coords.longitude]), () => ok(null), { timeout: 8000, maximumAge: 60000 });
});
function saved() {
  try { const d = JSON.parse(localStorage.getItem('civicGarageData_v1')); return (d?.routes || []).filter((r) => r?.id && r.line?.length > 1).reverse(); } catch { return []; }
}
const row = (title, sub, data) => `<li><div><b>${esc(title)}</b><small>${esc(sub)}</small></div><button type="button" class="btn" ${data}>Iniciar</button></li>`;

export const routeScreen = {
  title: 'Rota', icon: ICONS.rota, size: [480, 640],
  html: () => {
    const list = saved();
    return `<div class="pad rota"><p>A corrida começa assim que a Garagem traçar o caminho a partir de onde você está. Defina antes de dirigir.</p>
    <form class="form" data-find><label class="field">Rua de destino<input type="search" name="q" maxlength="80" enterkeyhint="search" autocomplete="off" required></label><div class="row"><button type="submit" class="btn">Buscar</button></div></form>
    <p role="status" data-msg></p><ul class="rt" data-hits></ul>
    <h3>Rotas salvas na Garagem</h3>${list.length ? `<ul class="rt">${list.map((r) => row(r.name, `${String(r.km).replace('.', ',')} km`, `data-id="${esc(r.id)}"`)).join('')}</ul>` : '<p>Nenhuma rota salva ainda.</p>'}</div>`;
  },
  wire(el, ctx) {
    const msg = el.querySelector('[data-msg]'), hits = el.querySelector('[data-hits]');
    let found = [], busy = false;
    el.querySelector('[data-find]').addEventListener('submit', async (e) => {
      e.preventDefault(); if (busy) return;
      const w = words(e.target.elements.q.value);
      if (w.join('').length < 3) { msg.textContent = 'Escreva pelo menos 3 letras do nome da rua.'; return; }
      busy = true; msg.textContent = 'Procurando. Na primeira vez a lista de ruas tem cerca de 16 MB.'; hits.innerHTML = '';
      try {
        const [ix, at] = await Promise.all([streets(), position()]), ok = new Map(), exact = ` ${w.join(' ')} `;
        ix.norm.forEach((n, i) => { if (w.every((x) => n.includes(` ${x}`))) ok.set(i, n === exact ? 0 : 1); });
        found = ix.p.filter((p) => ok.has(p[0])).map((p) => { const to = [p[1] / 1e5, p[2] / 1e5]; return { name: ix.names[p[0]], to, rank: ok.get(p[0]), m: at ? meters(at, to) : 0 }; })
          .sort((a, b) => a.rank - b.rank || a.m - b.m).slice(0, 8);
        msg.textContent = !found.length ? 'Não achei essa rua no estado de São Paulo.' : at ? '' : 'Sem a sua posição, ruas de mesmo nome não podem ser ordenadas por distância.';
        hits.innerHTML = found.map((h, i) => row(h.name, at ? `a ${far(h.m)} em linha reta` : 'distância desconhecida', `data-hit="${i}"`)).join('');
      } catch { msg.textContent = 'Não foi possível abrir a lista de ruas. Verifique a conexão.'; }
      busy = false;
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hit],[data-id]'); if (!b || !el.querySelector('.rota').contains(b)) return;
      const hit = found[Number(b.dataset.hit)];
      const what = 'hit' in b.dataset ? { to: hit.to, name: hit.name.slice(0, 30) } : { id: b.dataset.id };
      try { localStorage.setItem(PEDIDO, JSON.stringify({ v: 1, at: Date.now(), ...what })); } catch { ctx.toast('O navegador não permitiu salvar a rota'); return; }
      ctx.open('app-garagem');
    });
  },
};
