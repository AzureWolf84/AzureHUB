// Aba "Aparelho": navegar e organizar pastas reais que a pessoa abriu para o Den.
import * as device from './device.js';
import * as fs from './files.js';
import { view, download, kindOf } from './viewer.js';
import { esc } from './catalog.js';
import { size, MARK, FOLDER, icon, sort, wireView, prefs, thumbs, details, dimensions, clipboard } from './fsview.js';
import { edit, editable, textOf } from './editor.js';
import { openWith } from './openwith.js';

const button = (m, i, label, extra = 'alt') => `<button type="button" class="btn small ${extra}" data-d="${m}" data-i="${i}">${label}</button>`;

// Navegador sem acesso a pastas: o possível é trazer cópias para dentro do Den.
function importOnly(root, ctx) {
  const folder = 'webkitdirectory' in document.createElement('input');
  root.innerHTML = `<section><h3>Pastas do aparelho</h3><p>Este navegador não deixa um site alterar pastas do aparelho (o Chrome e o Edge atualizados deixam). Aqui dá para trazer cópias para Meus arquivos.</p>
    <div class="row"><label class="btn file">Importar arquivos<input type="file" multiple data-take="files"></label>${folder ? '<label class="btn alt file">Importar uma pasta<input type="file" webkitdirectory data-take="folder"></label>' : ''}</div></section>`;
  root.addEventListener('change', async (e) => {
    const kind = e.target.dataset.take; if (!kind) return;
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    try {
      const big = files.find((x) => x.size > fs.MAX);
      if (big) throw new Error(`"${big.name}" passa de 500 MB.`);
      if (kind === 'folder') {
        const parts = (f) => (f.webkitRelativePath || f.name).split('/');
        await fs.addTree('', parts(files[0]).length > 1 ? parts(files[0])[0] : 'Pasta importada', files.map((f) => ({ path: parts(f).length > 1 ? parts(f).slice(1) : parts(f), blob: f })));
      } else for (const f of files) await fs.add('', f.name, f);
      dispatchEvent(new Event('den-files'));
      ctx.toast(files.length === 1 ? '1 arquivo em Meus arquivos' : `${files.length} arquivos em Meus arquivos`);
    } catch (x) { ctx.toast(x?.message || 'Não foi possível importar'); }
  });
  return { open() {}, off() {} };
}

export function deviceTab(root, ctx) {
  let trail = [], rows = [], shown = [], picking = false, picked = new Set(), acting = null, renaming = false, sure = '', term = '', busy = false, bin = null, count = 0, unwatch = () => {}, turn = 0;
  if (!device.supported()) return importOnly(root, ctx);
  root.innerHTML = `<div data-roots></div><div data-inside hidden>
    <div class="tools"><label class="find"><input type="search" data-find placeholder="Procurar nesta pasta" aria-label="Procurar nesta pasta" autocomplete="off"></label></div>
    <div class="row">${button('newdir', '', 'Nova pasta')}${button('newtext', '', 'Novo texto')}<button type="button" class="btn small alt" data-d="pick" aria-pressed="false">Selecionar</button>${button('refresh', '', 'Atualizar')}<label class="btn small alt file">Trazer arquivos<input type="file" multiple data-bring></label><button type="button" class="btn small alt" data-d="bin">Lixeira</button></div>
    <div class="row viewbar" data-view></div><div class="row bar" data-bar hidden></div>
    <form class="inline" data-newform hidden><input maxlength="120" placeholder="Nome da pasta" aria-label="Nome da nova pasta"><button class="btn small">Criar</button></form>
    <p class="hint" role="status" data-progress hidden></p><nav class="crumbs" aria-label="Local no aparelho"></nav><ul class="nodes"></ul></div>
    <div data-trash hidden></div>`;
  const $ = (s) => root.querySelector(s);
  const here = () => trail.at(-1);
  const fail = (e) => ctx.toast(e?.name === 'NotAllowedError' ? 'O aparelho não deu permissão' : e?.name === 'QuotaExceededError' ? 'Falta espaço neste aparelho.' : e?.message || 'O aparelho não permitiu a operação');

  async function home() {
    const list = await device.roots(), open = await Promise.all(list.map((r) => device.allowed(r.handle, false).catch(() => false)));
    $('[data-roots]').innerHTML = `<section><h3>Pastas do aparelho</h3><p class="hint">O Den só enxerga as pastas que você abrir aqui, e nada é enviado para fora. O Android não libera a raiz do armazenamento nem a pasta Download inteira: abra uma subpasta e use "Trazer arquivos" para pegar o que estiver em qualquer lugar.</p>
      <p class="hint">${matchMedia('(display-mode: standalone)').matches ? 'Se o Chrome perguntar, escolha "Permitir em todas as visitas".' : 'Para a permissão não ser pedida de novo, instale o Den como app ou escolha "Permitir em todas as visitas" quando o Chrome perguntar.'}</p>
      <div class="row">${button('add', '', 'Abrir pasta do aparelho', '')}</div>
      <ul class="nodes">${list.map((r) => `<li><button type="button" class="node" data-d="root" data-i="${esc(r.id)}">${FOLDER}<span><b>${esc(r.name)}</b><small>${open[list.indexOf(r)] ? 'Acesso liberado' : 'Toque para liberar o acesso'}</small></span></button>${button('forget', esc(r.id), 'Tirar da lista')}</li>`).join('')}</ul></section>`;
    $('[data-roots]').hidden = false; $('[data-inside]').hidden = $('[data-trash]').hidden = true;
  }
  function draw() {
    const clip = clipboard.value, k = picked.size;
    const q = term.toLowerCase();
    shown = sort(q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows);
    $('[data-d=bin]').textContent = count ? `Lixeira (${count})` : 'Lixeira';
    const pick = $('[data-d=pick]'); pick.setAttribute('aria-pressed', String(picking)); pick.classList.toggle('alt', !picking);
    const bar = $('[data-bar]');
    bar.hidden = !picking && !clip;
    const some = (m, label, extra = 'alt') => `<button type="button" class="btn small ${extra}" data-d="${m}"${k ? '' : ' disabled'}>${label}</button>`;
    bar.innerHTML = picking ? `<b role="status">${k === 1 ? '1 marcado' : `${k} marcados`}</b><button type="button" class="btn small alt" data-d="all">Todos</button>${some('copy', 'Copiar')}${some('cut', 'Recortar')}${some('bulktrash', 'Excluir')}${some('bulk', sure === 'bulk' ? 'Confirmar: apagar de vez' : 'Apagar de vez', 'danger')}`
      : clip ? `<span class="hint">Há itens para ${clip.cut ? 'mover' : 'copiar'}${clip.from === 'den' ? ' de Meus arquivos' : ''}.</span><button type="button" class="btn small" data-d="paste">Colar aqui</button><button type="button" class="btn small alt" data-d="drop">Cancelar</button>` : '';
    $('.crumbs').innerHTML = [['Pastas', -1], ...trail.map((h, i) => [h.name, i])].map(([name, i]) => (i === trail.length - 1 ? `<b aria-current="true">${esc(name)}</b>` : `<button type="button" class="link" data-d="up" data-i="${i}">${esc(name)}</button><span aria-hidden="true">/</span>`)).join('');
    const ul = $('[data-inside] .nodes');
    ul.classList.toggle('grid', prefs().grid);
    ul.innerHTML = shown.map((r, i) => {
      const facts = r.type === 'folder' ? 'Pasta' : `${MARK[kindOf(r.name, r.mime)]}, ${size(r.size)}${r.at ? `. ${new Date(r.at).toLocaleDateString('pt-BR')}` : ''}`;
      const open = acting === r.name;
      const acts = !open ? '' : renaming ? `<input data-name maxlength="120" value="${esc(r.name)}" aria-label="Novo nome">${button('savename', i, 'Salvar', '')}${button('cancel', i, 'Cancelar')}`
        : `${r.type === 'file' ? button('with', i, 'Abrir com') : ''}${r.type === 'file' && editable(r.name, r.mime || '', r.size) ? button('edit', i, 'Editar') : ''}${button('info', i, 'Detalhes')}${button('rename', i, 'Renomear')}${button('copy1', i, 'Copiar')}${button('cut1', i, 'Recortar')}${r.type === 'file' ? button('todden', i, 'Guardar no Den') + button('save', i, 'Baixar para Download') : ''}${button('trash1', i, 'Excluir')}${button('delete', i, sure === r.name ? 'Confirmar: apagar de vez' : 'Apagar de vez', 'danger')}`;
      return `<li${picked.has(r.name) ? ' class="picked"' : ''}><button type="button" class="node" data-d="open" data-i="${i}" aria-label="${picking ? 'Marcar' : 'Abrir'} ${esc(r.name)}"${picking ? ` aria-pressed="${picked.has(r.name)}"` : ''}>${picking ? '<span class="tick"></span>' : ''}${icon(r)}<span><b>${esc(r.name)}</b><small>${facts}</small></span></button>
        ${picking ? '' : `<button type="button" class="ghost" data-d="more" data-i="${i}" aria-expanded="${open}" aria-label="Opções de ${esc(r.name)}">⋯</button>`}${open ? `<div class="row acts">${acts}</div>` : ''}</li>`;
    }).join('') || `<li class="none">${term ? 'Nada encontrado nesta pasta.' : 'Pasta vazia.'}</li>`;
    const at = (el) => shown[Number(el.closest('li')?.querySelector('.node')?.dataset.i)];
    unwatch(); unwatch = thumbs(ul, (el) => { const r = at(el); return r ? `ap:${trail.map((h) => h.name).join('/')}/${r.name}:${r.at}:${r.size}` : ''; }, (el) => at(el)?.handle.getFile());
  }
  function drawBin() {
    $('[data-trash]').innerHTML = `<div class="row">${button('back', '', 'Voltar', '')}${bin.length ? button('empty', '', sure === 'empty' ? 'Confirmar: apagar tudo' : 'Esvaziar lixeira', 'danger') : ''}</div>
      <h3>Lixeira de ${esc(trail[0].name)}</h3><p class="hint">Os itens ficam na subpasta "${device.TRASH}" e ocupam espaço até você esvaziar.</p>
      <ul class="nodes">${bin.map((r, i) => `<li>${r.type === 'folder' ? FOLDER : icon(r)}<span class="node"><span><b>${esc(r.name)}</b><small>Estava em ${esc([trail[0].name, ...r.path].join(' / '))}. ${new Date(r.at).toLocaleDateString('pt-BR')}</small></span></span>
        <div class="row acts">${button('restore', i, 'Restaurar', '')}${button('purge', i, sure === `purge${r.id}` ? 'Confirmar: apagar de vez' : 'Apagar de vez', 'danger')}</div></li>`).join('') || '<li class="none">A lixeira está vazia.</li>'}</ul>`;
  }
  // Mostra quantos arquivos já passaram em operações demoradas.
  let steps = 0;
  const tick = (verb) => { const p = $('[data-progress]'); p.hidden = false; p.textContent = `${++steps} arquivos ${verb}`; };
  async function load() {
    const mine = ++turn;
    $('[data-roots]').hidden = true; $('[data-inside]').hidden = !!bin; $('[data-trash]').hidden = !bin;
    if (bin) { const items = await device.trashed(trail[0]); if (mine === turn) { bin = items; drawBin(); } return; }
    const [list, gone] = await Promise.all([device.children(here()), device.trashed(trail[0])]);
    if (mine !== turn) return;
    count = gone.length;
    rows = list.filter((r) => !(trail.length === 1 && r.type === 'folder' && r.name === device.TRASH)); for (const name of picked) if (!rows.some((r) => r.name === name)) picked.delete(name);
    draw();
  }
  const go = async () => { bin = null; acting = null; renaming = false; sure = ''; picking = false; picked.clear(); term = $('[data-find]').value = ''; await load(); };
  async function long(text, job) {
    if (busy) { ctx.toast('Aguarde a operação atual terminar'); return; }
    busy = true; steps = 0; if (text) ctx.toast(text);
    try { await job(); } finally { busy = false; $('[data-progress]').hidden = true; }
  }
  const item = (r) => ({ handle: r.handle, parent: here() });

  root.addEventListener('input', (e) => { if (e.target.matches('[data-find]')) { term = e.target.value.trim(); acting = null; draw(); } });
  root.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-bring]')) return;
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    try { await long('Trazendo', async () => { for (const f of files) { await device.create(here(), f.name, f); tick('copiados'); } ctx.toast('Arquivos copiados para esta pasta'); }).finally(load); }
    catch (x) { fail(x); }
  });
  $('[data-newform]').addEventListener('submit', async (e) => {
    e.preventDefault(); const input = e.target.querySelector('input');
    try { if (await device.mkdir(here(), input.value)) { input.value = ''; e.target.hidden = true; await load(); } } catch (x) { fail(x); }
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const m = b.dataset.d, i = b.dataset.i, r = shown[Number(i)];
    if (sure && !['delete', 'bulk', 'purge', 'empty'].includes(m)) sure = '';
    const g = bin?.[Number(i)];
    try {
      if (m === 'add') { const picked2 = await device.pick(); trail = [picked2.handle]; await go(); }
      else if (m === 'root') {
        const found = (await device.roots()).find((x) => x.id === i);
        if (!found) await home();
        else if (!(await device.allowed(found.handle, true))) ctx.toast('O aparelho não deu permissão');
        else { trail = [found.handle]; await go(); }
      } else if (m === 'forget') { await device.forget(i); await home(); }
      else if (m === 'up') { if (Number(i) < 0) { trail = []; bin = null; turn++; await home(); } else { trail = trail.slice(0, Number(i) + 1); await go(); } }
      else if (m === 'refresh') await load();
      else if (m === 'newdir') { const f = $('[data-newform]'); f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input').focus(); }
      else if (m === 'newtext') {
        let handle = await device.create(here(), 'Novo texto.txt', new Blob(['']));
        await load(); edit(handle.name, '', async (text) => { await device.write(handle, new Blob([text])); await load(); }, ctx);
      }
      else if (m === 'pick') { picking = !picking; acting = null; picked.clear(); draw(); }
      else if (m === 'all') { const every = shown.every((x) => picked.has(x.name)); for (const x of shown) every ? picked.delete(x.name) : picked.add(x.name); draw(); }
      else if (m === 'open' && picking) { picked.has(r.name) ? picked.delete(r.name) : picked.add(r.name); draw(); }
      else if (m === 'open') { if (r.type === 'folder') { trail.push(r.handle); await go(); } else view(r.name, await r.handle.getFile()); }
      else if (m === 'more') { acting = acting === r.name ? null : r.name; renaming = false; draw(); }
      else if (m === 'rename') { renaming = true; draw(); }
      else if (m === 'cancel') { renaming = false; draw(); }
      else if (m === 'savename') { const name = $('[data-name]').value; await long('Renomeando', async () => { await device.rename(here(), r.handle, name, tick); acting = null; renaming = false; }).finally(load); }
      else if (m === 'copy' || m === 'cut') { clipboard.value = { from: 'device', items: rows.filter((x) => picked.has(x.name)).map(item), cut: m === 'cut' }; picking = false; picked.clear(); draw(); }
      else if (m === 'copy1' || m === 'cut1') { clipboard.value = { from: 'device', items: [item(r)], cut: m === 'cut1' }; acting = null; draw(); }
      else if (m === 'drop') { clipboard.value = null; draw(); }
      else if (m === 'paste') {
        const clip = clipboard.value;
        await long(clip.cut ? 'Movendo' : 'Copiando', async () => {
          const done = clip.from === 'den' ? await device.fromDen(clip.ids, here(), clip.cut) : await device.paste(clip.items, here(), clip.cut, tick);
          if (clip.cut) clipboard.value = null;
          ctx.toast(done ? (clip.cut ? 'Movido' : 'Copiado') : 'Nada para colar aqui');
          if (clip.from === 'den') dispatchEvent(new Event('den-files'));
        }).finally(load);
      }
      else if (m === 'todden') { await long('Copiando para o Den', async () => { await fs.add('', r.name, await r.handle.getFile()); dispatchEvent(new Event('den-files')); ctx.toast('Guardado em Meus arquivos'); }); }
      else if (m === 'save') download(r.name, await r.handle.getFile());
      else if (m === 'trash1') { await long('', async () => { await device.toTrash(trail[0], trail.slice(1).map((h) => h.name), here(), r.handle, tick); acting = null; ctx.toast('Na lixeira'); }).finally(load); }
      else if (m === 'bulktrash') {
        await long('', async () => {
          for (const x of rows.filter((y) => picked.has(y.name))) await device.toTrash(trail[0], trail.slice(1).map((h) => h.name), here(), x.handle, tick);
          picked.clear(); picking = false; ctx.toast('Na lixeira');
        }).finally(load);
      }
      else if (m === 'bin') { bin = []; acting = null; picking = false; picked.clear(); await load(); }
      else if (m === 'back') { bin = null; await load(); }
      else if (m === 'restore') { await long('', async () => { await device.restore(trail[0], g, tick); ctx.toast('Restaurado'); }).finally(load); }
      else if (m === 'purge') {
        if (sure !== `purge${g.id}`) { sure = `purge${g.id}`; drawBin(); }
        else { sure = ''; await long('', () => device.purge(trail[0], g.id)).finally(load); }
      }
      else if (m === 'empty') {
        if (sure !== 'empty') { sure = 'empty'; drawBin(); }
        else { sure = ''; await long('Esvaziando', async () => { await device.emptyTrash(trail[0]); ctx.toast('Lixeira vazia'); }).finally(load); }
      }
      else if (m === 'delete') {
        if (sure !== r.name) { sure = r.name; draw(); }
        else { sure = ''; await long('', async () => { await device.remove(here(), r.name); acting = null; ctx.toast('Apagado'); }); await load(); }
      }
      else if (m === 'bulk') {
        if (sure !== 'bulk') { sure = 'bulk'; draw(); }
        else { sure = ''; await long('Apagando', async () => { for (const name of [...picked]) await device.remove(here(), name); picked.clear(); picking = false; ctx.toast('Apagado'); }).finally(load); }
      }
      else if (m === 'with') openWith(r.name, await r.handle.getFile(), ctx);
      else if (m === 'edit') { const text = await textOf(await r.handle.getFile()); edit(r.name, text, async (now) => { await device.write(r.handle, new Blob([now])); await load(); }, ctx); }
      else if (m === 'info') {
        const file = r.type === 'file' ? await r.handle.getFile() : null, inside = r.type === 'folder' ? await device.children(r.handle) : [];
        details(r.name, [['Nome', r.name], ['Tipo', MARK[r.type === 'folder' ? 'folder' : kindOf(r.name, r.mime)]], ['Tamanho', file ? size(file.size) : ''], ['Itens dentro', r.type === 'folder' ? String(inside.length) : ''],
          ['Dimensões', file && kindOf(r.name, r.mime) === 'image' ? await dimensions(file) : ''], ['Onde', trail.map((h) => h.name).join(' / ')], ['Alterado em', file ? new Date(file.lastModified).toLocaleString('pt-BR') : '']]);
      }
    } catch (x) { if (x?.name !== 'AbortError') fail(x); }
  });
  wireView($('[data-view]'), () => draw());
  return {
    open() { if (trail.length) load().catch(fail); else home().catch(fail); },
    off() { unwatch(); },
  };
}
