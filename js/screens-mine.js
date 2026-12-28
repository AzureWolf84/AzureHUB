// Aba "Meus arquivos": pastas, lixeira de 30 dias e busca. Nada sai do aparelho.
import * as fs from './files.js';
import { view, download, kindOf } from './viewer.js';
import { esc } from './catalog.js';
import { ICONS } from './icons.js';
import { openWith } from './openwith.js';
import { zip, unzip } from './zip.js';

// A área de transferência e o destino pedido pelo Procurar valem enquanto o Den estiver aberto.
let clip = null, wanted = '';
export const goTo = (id) => { wanted = id; dispatchEvent(new Event('den-reveal')); };
export const pending = () => !!wanted;

const FOLDER = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 19V5h6l2 3h10v11z"/></svg>';
const MARK = { folder: 'Pasta', image: 'Imagem', video: 'Vídeo', audio: 'Áudio', pdf: 'PDF', text: 'Texto', '': 'Arquivo' };
const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2).replace('.', ',')} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : n ? `${Math.max(1, Math.round(n / 1e3))} KB` : '0 KB');
const day = (t) => new Date(t).toLocaleDateString('pt-BR');
const button = (m, id, label, extra = 'alt') => `<button type="button" class="btn small ${extra}" data-m="${m}" data-id="${id}">${label}</button>`;

export function mine(root, ctx) {
  let list = [], at = '', trash = false, recents = false, picking = false, picked = new Set(), busy = false, term = '', acting = '', mode = '', sure = '', alive = true;
  root.innerHTML = `<div class="tools"><label class="find">${ICONS.busca}<input type="search" data-find placeholder="Procurar arquivo" aria-label="Procurar arquivo" autocomplete="off"></label></div>
    <div class="row"><label class="btn file">Adicionar arquivos<input type="file" multiple data-add></label>${button('new', '', 'Nova pasta')}<button type="button" class="btn small alt" data-m="recents" aria-pressed="false">Recentes</button><button type="button" class="btn small alt" data-m="pick" aria-pressed="false">Selecionar</button><button type="button" class="btn small alt" data-m="bin"></button></div>
    <div class="row bar" data-bar hidden></div>
    <form class="inline" data-newform hidden><input maxlength="120" placeholder="Nome da pasta" aria-label="Nome da pasta"><button class="btn small">Criar</button></form>
    <nav class="crumbs" aria-label="Local"></nav><ul class="nodes"></ul><p class="hint" data-space></p>`;
  const $ = (s) => root.querySelector(s);
  const icon = (n) => (n.type === 'folder' ? FOLDER : `<span class="ext">${esc((n.name.includes('.') ? n.name.split('.').pop() : '?').slice(0, 4))}</span>`);
  const facts = (n) => [n.type === 'folder' ? ((k) => (k === 1 ? '1 item' : `${k} itens`))(fs.childrenOf(list, n.id).length) : `${MARK[kindOf(n.name, n.mime)]}, ${size(n.size)}`, trash ? `Apaga de vez em ${Math.max(0, Math.ceil((n.trashed + fs.KEEP - Date.now()) / 864e5))} dias` : day(n.at), (term || recents) && !trash && n.parent ? `em ${fs.pathOf(list, n.parent).map((p) => p.name).join(' / ')}` : ''].filter(Boolean).join('. ');
  function actions(n) {
    if (trash) return `${button('restore', n.id, 'Restaurar', '')}${button('destroy', n.id, sure === n.id ? 'Confirmar' : 'Apagar de vez', 'danger')}`;
    if (mode === 'move') {
      const out = new Set(fs.under(list, n.id)), folders = [['', 'Início'], ...list.filter((x) => x.type === 'folder' && !out.has(x.id) && fs.alive(list, x.id)).map((x) => [x.id, fs.pathOf(list, x.id).map((p) => p.name).join(' / ')])].filter(([id]) => id !== n.parent);
      return folders.length ? `<select aria-label="Mover para">${folders.map(([id, name]) => `<option value="${id}">${esc(name)}</option>`).join('')}</select>${button('moveto', n.id, 'Mover', '')}${button('cancel', n.id, 'Cancelar')}` : `<span class="hint">Crie uma pasta antes.</span>${button('cancel', n.id, 'Cancelar')}`;
    }
    if (mode === 'rename') return `<input data-name maxlength="120" value="${esc(n.name)}" aria-label="Novo nome">${button('saveName', n.id, 'Salvar', '')}${button('cancel', n.id, 'Cancelar')}`;
    return `${n.type === 'file' ? button('with', n.id, 'Abrir com') : ''}${/\.zip$/i.test(n.name) && n.type === 'file' ? button('unzip', n.id, 'Extrair') : ''}${button('rename', n.id, 'Renomear')}${button('move', n.id, 'Mover')}${n.type === 'file' ? button('get', n.id, 'Baixar') : ''}${button('trash', n.id, 'Lixeira')}`;
  }
  function draw() {
    if (!alive) return;
    if (at && !(list.some((n) => n.id === at) && fs.alive(list, at))) at = '';
    const bin = fs.trashOf(list), found = term ? list.filter((n) => !n.trashed && fs.alive(list, n.id) && n.name.toLowerCase().includes(term.toLowerCase())) : null;
    const rows = trash ? bin : found || (recents ? fs.recent(list) : fs.childrenOf(list, at));
    for (const id of picked) if (!rows.some((n) => n.id === id)) picked.delete(id);
    for (const [m, on] of [['recents', recents], ['pick', picking]]) { const b = $(`[data-m=${m}]`); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('alt', !on); b.hidden = trash; }
    const bar = $('[data-bar]'), k = picked.size, some = (m, label, extra = 'alt') => `<button type="button" class="btn small ${extra}" data-m="${m}"${k ? '' : ' disabled'}>${label}</button>`;
    bar.hidden = trash || (!picking && !clip);
    bar.innerHTML = picking ? `<b role="status">${k === 1 ? '1 marcado' : `${k} marcados`}</b><button type="button" class="btn small alt" data-m="all">Todos</button>${some('copy', 'Copiar')}${some('cut', 'Recortar')}${some('zip', 'Compactar')}${some('share', 'Compartilhar')}${some('bulk', 'Lixeira', 'danger')}`
      : clip ? `<span class="hint">${clip.ids.length === 1 ? '1 item' : `${clip.ids.length} itens`} para ${clip.cut ? 'mover' : 'copiar'}.</span>${recents || found ? '<span class="hint">Volte a uma pasta para colar.</span>' : '<button type="button" class="btn small" data-m="paste">Colar aqui</button>'}<button type="button" class="btn small alt" data-m="drop">Cancelar</button>` : '';
    $('[data-m=bin]').textContent = trash ? 'Voltar aos arquivos' : `Lixeira (${bin.length})`;
    $('.file').hidden = $('[data-m=new]').hidden = trash;
    $('.crumbs').innerHTML = trash ? `<h3>Lixeira</h3>${bin.length ? button('empty', '', sure === 'empty' ? 'Confirmar: apagar tudo' : 'Esvaziar', 'danger') : ''}`
      : found ? `<h3>Resultados</h3>` : recents ? `<h3>Recentes</h3>` : [['', 'Início'], ...fs.pathOf(list, at).map((n) => [n.id, n.name])].map(([id, name], i, all) => (i === all.length - 1 ? `<b aria-current="true">${esc(name)}</b>` : `<button type="button" class="link" data-m="go" data-id="${id}">${esc(name)}</button><span aria-hidden="true">/</span>`)).join('');
    $('.nodes').innerHTML = rows.map((n) => `<li${picked.has(n.id) ? ' class="picked"' : ''}><button type="button" class="node" data-m="open" data-id="${n.id}" aria-label="${picking ? 'Marcar' : 'Abrir'} ${esc(n.name)}"${picking ? ` aria-pressed="${picked.has(n.id)}"` : ''}>${picking ? '<span class="tick" aria-hidden="true"></span>' : ''}${icon(n)}<span><b>${esc(n.name)}</b><small>${esc(facts(n))}</small></span></button>
      ${trash || picking ? '' : `<button type="button" class="ghost" data-m="more" data-id="${n.id}" aria-expanded="${acting === n.id}" aria-label="Opções de ${esc(n.name)}">⋯</button>`}${trash || acting === n.id ? `<div class="row acts">${actions(n)}</div>` : ''}</li>`).join('')
      || `<li class="none">${trash ? 'A lixeira está vazia.' : term ? 'Nada encontrado.' : recents ? 'Nenhum arquivo ainda.' : 'Pasta vazia. Adicione arquivos ou crie uma pasta.'}</li>`;
    const used = list.reduce((s, n) => s + (n.size || 0), 0);
    $('[data-space]').textContent = `${size(used)} guardados só neste aparelho, incluindo a lixeira. Para ter uma cópia, use Backup.`;
  }
  const load = async () => { list = await fs.all(); draw(); };
  const fail = (e) => ctx.toast(e?.message || 'O navegador não permitiu salvar');
  // Arquivos marcados (pastas entram com tudo o que têm), com o caminho dentro do pacote.
  async function packing(ids) {
    const out = [], used = [];
    const walk = async (n, base) => {
      if (n.type === 'folder') { out.push({ path: `${base}${n.name}/`, dir: true, at: n.at }); for (const c of fs.childrenOf(list, n.id)) await walk(c, `${base}${n.name}/`); }
      else out.push({ path: `${base}${n.name}`, blob: await fs.blobOf(n.id), at: n.at });
    };
    for (const id of ids) { const n = list.find((x) => x.id === id); if (!n) continue; const name = fs.freeName(used, '', n.name); used.push({ parent: '', name }); await walk({ ...n, name }, ''); }
    return out;
  }
  async function long(text, job) {
    if (busy) return; busy = true; ctx.toast(text);
    try { await job(); } finally { busy = false; }
  }
  // Procurar do Den pediu um item: abre a pasta dele e, se for arquivo, o visualizador.
  async function reveal() {
    const n = list.find((x) => x.id === wanted); if (!n) return;
    wanted = ''; trash = recents = picking = false; term = $('[data-find]').value = ''; picked.clear();
    at = n.type === 'folder' ? n.id : n.parent; draw();
    if (n.type === 'file') { const blob = await fs.blobOf(n.id); if (blob) { await fs.touch(n.id); view(n.name, blob); } }
  }
  root.addEventListener('input', (e) => { if (e.target.matches('[data-find]')) { term = e.target.value.trim(); acting = ''; draw(); } });
  root.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-add]')) return;
    const files = [...e.target.files]; e.target.value = '';
    let ok = 0;
    for (const f of files) { try { await fs.add(at, f.name, f); ok++; } catch (x) { fail(x); } }
    if (ok) ctx.toast(ok === 1 ? 'Arquivo guardado' : `${ok} arquivos guardados`);
    await load();
  });
  $('[data-newform]').addEventListener('submit', async (e) => {
    e.preventDefault(); const input = e.target.querySelector('input');
    try { if (await fs.mkdir(at, input.value)) { input.value = ''; e.target.hidden = true; await load(); } } catch (x) { fail(x); }
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const m = b.dataset.m, id = b.dataset.id, n = list.find((x) => x.id === id);
    if (m !== sure && sure && !['destroy', 'empty'].includes(m)) sure = '';
    try {
      if (m === 'new') { const f = $('[data-newform]'); f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input').focus(); return; }
      if (m === 'bin') { trash = !trash; acting = ''; recents = picking = false; picked.clear(); }
      else if (m === 'recents') { recents = !recents; acting = ''; picked.clear(); term = $('[data-find]').value = ''; draw(); return; }
      else if (m === 'pick') { picking = !picking; acting = ''; picked.clear(); draw(); return; }
      else if (m === 'all') { const ids = [...root.querySelectorAll('.nodes .node')].map((x) => x.dataset.id); const every = ids.every((x) => picked.has(x)); for (const x of ids) every ? picked.delete(x) : picked.add(x); draw(); return; }
      else if (m === 'open' && picking) { picked.has(id) ? picked.delete(id) : picked.add(id); draw(); return; }
      else if (m === 'copy' || m === 'cut') { clip = { ids: [...picked], cut: m === 'cut' }; picking = false; picked.clear(); draw(); return; }
      else if (m === 'drop') { clip = null; draw(); return; }
      else if (m === 'paste') {
        const ids = clip.ids.filter((x) => list.some((y) => y.id === x) && fs.alive(list, x));
        if (!ids.length) { clip = null; ctx.toast('O que foi copiado não existe mais'); }
        else if (clip.cut) {
          if (at && ids.some((x) => fs.under(list, x).includes(at))) throw new Error('Não dá para mover uma pasta para dentro dela mesma.');
          for (const x of ids) await fs.move(x, at); clip = null; ctx.toast('Movido');
        } else await long('Copiando', async () => { await fs.copy(ids, at); ctx.toast('Copiado'); });
      }
      else if (m === 'bulk') { for (const x of picked) await fs.trash(x); picked.clear(); picking = false; ctx.toast('Foi para a lixeira. Fica 30 dias.'); }
      else if (m === 'zip') {
        const ids = [...picked], one = list.find((x) => x.id === ids[0]);
        const name = ids.length === 1 ? `${one.name.replace(/(?<=.)\.[^.]+$/, '')}.zip` : 'arquivos.zip';
        await long('Compactando', async () => { await fs.add(recents || term ? '' : at, name, await zip(await packing(ids))); picking = false; picked.clear(); ctx.toast('Pacote criado'); });
      }
      else if (m === 'share') {
        const chosen = [...picked].map((x) => list.find((y) => y.id === x));
        if (chosen.some((x) => x.type === 'folder')) throw new Error('Pasta não é compartilhada direto. Use Compactar antes.');
        const files = [];
        for (const x of chosen) files.push(new File([await fs.blobOf(x.id)], x.name, { type: x.mime || 'application/octet-stream' }));
        if (!navigator.canShare?.({ files })) throw new Error('O aparelho não aceita compartilhar estes arquivos. Compacte antes.');
        try { await navigator.share({ files }); } catch (x) { if (x.name !== 'AbortError') throw x; }
        return;
      }
      else if (m === 'with') { const blob = await fs.blobOf(id); if (blob) { await fs.touch(id); openWith(n.name, blob, ctx); list = await fs.all(); draw(); } return; }
      else if (m === 'unzip') {
        await long('Extraindo', async () => { const blob = await fs.blobOf(id); await fs.addTree(n.parent, n.name.replace(/\.zip$/i, ''), await unzip(blob)); acting = ''; ctx.toast('Extraído'); });
      }
      else if (m === 'go') { at = id; acting = ''; picked.clear(); }
      else if (m === 'more') { acting = acting === id ? '' : id; mode = ''; }
      else if (m === 'rename' || m === 'move') mode = m;
      else if (m === 'cancel') mode = '';
      else if (m === 'open') {
        if (trash) return;
        if (n.type === 'folder') { at = id; term = $('[data-find]').value = ''; acting = ''; recents = false; }
        else { const blob = await fs.blobOf(id); if (blob) { await fs.touch(id); view(n.name, blob); list = await fs.all(); draw(); } return; }
      } else if (m === 'get') { const blob = await fs.blobOf(id); if (blob) download(n.name, blob); return; }
      else if (m === 'saveName') { await fs.rename(id, root.querySelector('[data-name]').value); acting = mode = ''; }
      else if (m === 'moveto') { await fs.move(id, b.parentElement.querySelector('select').value); acting = mode = ''; }
      else if (m === 'trash') { await fs.trash(id); acting = ''; ctx.toast('Foi para a lixeira. Fica 30 dias.'); }
      else if (m === 'restore') { await fs.restore(id); ctx.toast('Restaurado'); }
      else if (m === 'destroy') { if (sure !== id) sure = id; else { sure = ''; await fs.destroy(id); } }
      else if (m === 'empty') { if (sure !== 'empty') sure = 'empty'; else { sure = ''; await fs.destroy(...fs.trashOf(list).map((x) => x.id)); } }
      await load();
    } catch (x) { fail(x); }
  });
  addEventListener('den-reveal', reveal);
  fs.purge().catch(() => {}).then(load).then(reveal).catch(() => { $('.nodes').innerHTML = '<li class="none">O navegador não permitiu abrir o armazenamento.</li>'; });
  addEventListener('den-files', load);
  return () => { alive = false; removeEventListener('den-files', load); removeEventListener('den-reveal', reveal); };
}
