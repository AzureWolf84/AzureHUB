// Aba OneDrive da tela Arquivos: navegar, baixar e guardar no Den. Não altera nada na nuvem.
import * as od from './onedrive.js';
import * as files from './files.js';
import { esc } from './catalog.js';

const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2).replace('.', ',')} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export function oneDrive(root, ctx) {
  let path = [], items = [], next = '', turn = 0, opened = false, alive = true;
  const $ = (s) => root.querySelector(s);

  function intro(note = '') {
    root.innerHTML = `<section><h3>OneDrive</h3>${note ? `<p class="note">${esc(note)}</p>` : ''}<p>Veja e baixe seus arquivos do OneDrive por aqui. O acesso é somente leitura: o Den não altera nem apaga nada na sua nuvem.</p><p class="hint">Só com internet. A Microsoft pede o login de novo depois de 24 horas.</p><div class="row"><button type="button" class="btn" data-do="connect">Conectar ao OneDrive</button></div></section>`;
  }
  function draw() {
    $('[data-where]').textContent = ['OneDrive', ...path.map((p) => p.name)].join(' / ');
    $('[data-do=up]').hidden = !path.length;
    $('[data-do=more]').hidden = !next;
    $('[data-list]').innerHTML = items.map((x) => `<li class="device"><div><b>${esc(x.name)}</b><small>${x.folder ? `Pasta${x.count === undefined ? '' : `, ${x.count} ${x.count === 1 ? 'item' : 'itens'}`}` : size(x.size)}</small></div><div class="row">${x.folder ? `<button type="button" class="btn small" data-do="open" data-id="${esc(x.id)}">Abrir</button>` : `<button type="button" class="btn small" data-do="down" data-id="${esc(x.id)}">Baixar</button>${x.size <= files.MAX ? `<button type="button" class="btn alt small" data-do="keep" data-id="${esc(x.id)}">Guardar no Den</button>` : ''}`}</div></li>`).join('') || '<li>Pasta vazia.</li>';
  }
  async function load(more) {
    const mine = ++turn;
    if (!more) { items = []; next = ''; $('[data-list]').innerHTML = '<li>Lendo</li>'; }
    try {
      const page = await od.list(path.at(-1)?.id, more ? next : '');
      if (mine !== turn || !alive) return;
      items = more ? [...items, ...page.items] : page.items; next = page.next; draw();
    } catch (e) {
      if (mine !== turn || !alive) return;
      if (!od.connected()) return intro(e.message);
      draw(); $('[data-list]').innerHTML = `<li><div>${esc(e.message)}</div><div class="row"><button type="button" class="btn alt small" data-do="again">Tentar de novo</button></div></li>`;
    }
  }
  function open() {
    if (opened) return;
    if (!od.connected()) return intro();
    opened = true; path = [];
    root.innerHTML = `<section><h3 data-where>OneDrive</h3><div class="row"><button type="button" class="btn alt small" data-do="up" hidden>Voltar</button><button type="button" class="btn alt small" data-do="again">Atualizar lista</button><button type="button" class="btn alt small" data-do="leave">Desconectar</button></div><ul class="devices" data-list></ul><div class="row"><button type="button" class="btn alt" data-do="more" hidden>Carregar mais</button></div></section>`;
    load();
  }
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    const what = b.dataset.do, x = items.find((i) => i.id === b.dataset.id);
    if (what === 'connect') { b.disabled = true; return od.connect().catch(() => { b.disabled = false; ctx.toast('Este navegador não permitiu abrir o login'); }); }
    if (what === 'leave') { od.disconnect(); opened = false; turn++; return intro('Desconectado neste aparelho.'); }
    if (what === 'open' && x) { path.push(x); return load(); }
    if (what === 'up') { path.pop(); return load(); }
    if (what === 'again') return load();
    if (what === 'more') { b.disabled = true; await load(true); b.disabled = false; return; }
    if (!x) return;
    b.disabled = true;
    try {
      const url = await od.link(x.id);
      if (what === 'down') { const a = document.createElement('a'); a.href = url; a.download = x.name; a.rel = 'noreferrer'; a.click(); ctx.toast('Download iniciado'); }
      else {
        b.textContent = 'Guardando';
        const res = await fetch(url, { referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error(`O OneDrive respondeu com erro ${res.status}.`);
        await files.add('', x.name, await res.blob()); dispatchEvent(new Event('den-files')); ctx.toast('Guardado em Meus arquivos');
      }
    } catch (err) {
      ctx.toast(err.name === 'QuotaExceededError' ? 'Sem espaço neste aparelho' : err instanceof TypeError ? 'Não consegui baixar. Use o botão Baixar.' : err.message);
      if (!od.connected()) { opened = false; intro(err.message); }
    }
    b.textContent = what === 'keep' ? 'Guardar no Den' : 'Baixar'; b.disabled = false;
  });
  return { open, off: () => { alive = false; } };
}
