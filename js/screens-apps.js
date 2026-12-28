import { android, BROWSERS, chosen, intent } from './browser.js';
import * as lock from './lock.js';
import * as cat from './catalog.js';
import * as gh from './github.js';
import { ICONS } from './icons.js';
import { get, set } from './prefs.js';
const { esc } = cat;

export const iconOf = (i) => (i.icon ? `<img src="${esc(i.icon)}" width="54" height="54" alt="" loading="lazy">` : `<span class="tile" aria-hidden="true">${esc([...i.name][0]?.toUpperCase() || '?')}</span>`);
export const day = (v) => { const m = String(v || '').match(/^(\d{4})-(\d\d)-(\d\d)$/), d = m ? new Date(+m[1], m[2] - 1, +m[3]) : new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, ''); };
export const canEmbed = (i) => i.mode === 'app' && (cat.isHosted(i.url) || new URL(i.url).origin === location.origin);
const isNew = (i) => i.detected && !i.seen;
function status(i) {
  if (i.mode === 'note') return ['off', 'Só ficha, uso local'];
  if (i.locked) return ['off', 'Repositório privado'];
  const s = cat.cached(`status:${i.id}`);
  if (s) return s.ok ? ['ok', 'No ar'] : ['bad', s.code ? `Com falha (erro ${s.code})` : 'Sem resposta'];
  if (i.mode === 'app' && cat.isHosted(i.url)) return ['off', 'Abre dentro do Den'];
  return ['off', i.mode === 'link' ? `Abre em ${i.source === 'Outro' || !i.source ? 'outro endereço' : i.source}` : 'Ainda não conferido'];
}
const statusTag = (i) => { const [k, t] = status(i); return `<span class="state ${k}">${t}</span>`; };
const starBtn = (i) => { const on = cat.isFav(i.id); return `<button type="button" class="star${on ? ' on' : ''}" data-fav="${esc(i.id)}" aria-pressed="${on}" aria-label="${on ? 'Tirar' : 'Pôr'} ${esc(i.name)} ${on ? 'dos' : 'nos'} favoritos" title="${on ? 'Tirar dos favoritos' : 'Pôr nos favoritos'}">${ICONS.star}</button>`; };
export function favClick(id, toast) {
  const r = cat.toggleFav(id);
  toast(r === 'full' ? `O início comporta ${cat.MAX_FAVS} favoritos. Tire um antes.` : r === 'on' ? 'Favorito no início' : 'Saiu dos favoritos');
}
// Um só jeito de abrir: janela do Den, nova aba ou ficha.
export const opener = (i, cls, inner, extra = '') => (i.mode === 'link'
  ? `<a class="${cls}" href="${esc(i.url)}" target="_blank" rel="noopener" data-ficha="${esc(i.slug)}" ${extra}>${inner}</a>`
  : `<button type="button" class="${cls}" data-${i.mode === 'app' ? 'app' : 'open-ficha'}="${esc(i.slug)}" data-ficha="${esc(i.slug)}" ${extra}>${inner}</button>`);
export const actionWord = (i) => (i.mode === 'note' ? 'Ver ficha' : i.locked ? 'Abrir no GitHub' : 'Abrir');

/* ---------- Tela Apps ---------- */
let filter = 'Todos', term = '';
export function showCategory(c) { filter = c; term = ''; const el = document.querySelector('.win[data-id=apps]'); if (el) { el.querySelector('#apps-find').value = ''; appsList(el); } }
function card(i) {
  return `<li class="card">${opener(i, 'cover', `${i.image ? `<img class="shot" src="${esc(i.image)}" alt="" loading="lazy">` : `<span class="shot none">${i.locked ? ICONS.lock : iconOf(i)}</span>`}<span class="word">${actionWord(i)}</span>`, `aria-label="${actionWord(i)}: ${esc(i.name)}"`)}
    <div class="info">${iconOf(i)}<div><b>${esc(i.name)}${isNew(i) ? ' <em>Novo</em>' : ''}</b><p>${esc(i.about) || 'Sem descrição. Escreva uma na ficha.'}</p></div></div>
    <div class="foot">${statusTag(i)}${starBtn(i)}<button type="button" class="btn alt small" data-open-ficha="${esc(i.slug)}" aria-label="Ficha: ${esc(i.name)}">Ficha</button></div></li>`;
}
export function appsList(el) {
  const base = filter === 'Ocultos' ? cat.hiddenItems() : cat.items(), hid = cat.hiddenItems().length;
  if (filter === 'Ocultos' && !hid) { filter = 'Todos'; return appsList(el); }
  const inCat = (c) => base.filter((i) => c === 'Todos' || c === 'Ocultos' || i.category === c);
  const found = cat.search(term, inCat(filter)), view = get('view');
  el.querySelector('.chips').innerHTML = ['Todos', ...cat.CATEGORIES, ...(hid ? ['Ocultos'] : [])].map((c) => `<button type="button" data-cat="${c}" aria-pressed="${c === filter}">${c} <span>${c === 'Ocultos' ? hid : c === 'Todos' ? cat.items().length : cat.items().filter((i) => i.category === c).length}</span></button>`).join('');
  for (const b of el.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  el.querySelector('.emu-entry').hidden = filter !== 'Jogos';
  const box = el.querySelector('.results');
  box.innerHTML = !found.length
    ? `<div class="empty"><h3>${term ? `Nada encontrado para “${esc(term)}”` : 'Nenhum projeto nesta categoria'}</h3><p>${term ? 'Procure por outra palavra ou veja todas as categorias.' : 'Adicione um projeto ou mude a categoria na ficha de um app.'}</p><button type="button" class="btn alt" data-reset>Ver todos</button></div>`
    : view === 'icons'
      ? `<ul class="icons">${found.map((i) => `<li>${opener(i, 'app', `${iconOf(i)}<span>${esc(i.short)}</span>`, `title="${esc(i.name)}"`)}</li>`).join('')}</ul><p class="hint">Segure um ícone, ou clique com o botão direito, para ver a ficha.</p>`
      : `<ul class="cards">${found.map(card).join('')}</ul>`;
  const g = cat.cached('github');
  el.querySelector('.fresh').textContent = g ? `GitHub conferido em ${day(new Date(g.at))}, ${new Date(g.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Dados do GitHub de 26 de dez de 2026';
}
export const appsScreen = {
  title: 'Apps', size: [980, 640],
  html: () => `<div class="tools"><label class="find">${ICONS.busca}<input id="apps-find" type="search" placeholder="Procurar app" aria-label="Procurar app" autocomplete="off"></label>
    <div class="toggle" role="group" aria-label="Exibição"><button type="button" data-view="cards" aria-label="Cartões" title="Cartões">${ICONS.cards}</button><button type="button" data-view="icons" aria-label="Ícones" title="Ícones">${ICONS.apps}</button></div>
    <button type="button" class="btn" data-new>Adicionar</button></div><div class="chips" role="group" aria-label="Categoria"></div><div class="row emu-entry" hidden><button type="button" class="btn alt" data-emu>Abrir o emulador</button></div><div class="results"></div>
    <p class="hint"><span class="fresh"></span> <button type="button" class="link" data-refresh>Conferir agora</button></p>`,
  wire(el, ctx) {
    const input = el.querySelector('#apps-find'); input.value = term;
    input.addEventListener('input', () => { term = input.value; appsList(el); });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.cat) { filter = b.dataset.cat; appsList(el); el.querySelector(`[data-cat="${filter}"]`).focus(); }
      else if (b.dataset.view) { set('view', b.dataset.view); appsList(el); }
      else if ('reset' in b.dataset) { term = input.value = ''; filter = 'Todos'; appsList(el); }
      else if ('new' in b.dataset) ctx.open('novo');
      else if ('emu' in b.dataset) ctx.open('emulador');
      else if ('refresh' in b.dataset) { b.disabled = true; await ctx.refresh(true); b.disabled = false; }
    });
    appsList(el); const off = cat.onChange(() => appsList(el));
    gh.checkStatus();
    return off;
  },
};

/* ---------- Ficha ---------- */
function fichaBody(i) {
  const facts = [['Versão', i.version || 'Não informada'], ['Última atualização', day(i.updated) || 'Não informada'], ['Situação', status(i)[1]], ['Origem', i.source || 'Outro'], ['Categoria', i.category]];
  return `<div class="ficha"><div class="lead">${i.image ? `<img class="full" src="${esc(i.image)}" alt="Tela de ${esc(i.name)}">` : ''}<div class="main">
    <div class="who">${iconOf(i)}<div><h3>${esc(i.name)}</h3><p>${esc(i.about) || 'Sem descrição.'}</p></div></div>
    <div class="row">${i.mode === 'note' ? '' : opener(i, 'btn', actionWord(i))}<button type="button" class="btn alt" data-favorite>${cat.isFav(i.id) ? 'Tirar dos favoritos' : 'Pôr nos favoritos'}</button><button type="button" class="btn alt" data-edit>Editar</button></div>
    ${i.guarded ? `<p class="note">${ICONS.lock}<span>${lock.enabled() ? 'Pede sua biometria sempre que abrir pelo Den.' : 'Ative o bloqueio em Ajustes para pedir biometria ao abrir.'}</span></p>` : ''}
    ${i.mode === 'note' ? `<p class="note">${ICONS.lock}<span>Fica só no computador do trabalho. Por decisão do projeto, não é publicado.</span></p>` : ''}
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div></div>
    ${i.use.length ? `<section><h3>Como usar</h3><ol>${i.use.map((u) => `<li>${esc(u)}</li>`).join('')}</ol></section>` : ''}
    <section><h3>Pendências</h3>${i.pending.length ? `<ul class="todo">${i.pending.map((p) => `<li><label><input type="checkbox" data-done="${esc(p.id)}" ${p.done ? 'checked' : ''}><span>${esc(p.text)}</span></label><button type="button" class="ghost" data-drop="${esc(p.id)}" aria-label="Apagar pendência: ${esc(p.text)}">${ICONS.close}</button></li>`).join('')}</ul>` : '<p>Nada pendente.</p>'}
    <form class="inline" data-pending><input id="pend-${esc(i.slug)}" maxlength="200" placeholder="O que falta neste projeto?" aria-label="Nova pendência" autocomplete="off"><button class="btn alt">Anotar</button></form></section>
    ${i.history.length ? `<section><h3>Histórico</h3><ol class="log">${i.history.map((h) => `<li><b>${esc(h.title)}</b>${h.date ? ` <span>${day(h.date)}</span>` : ''}${h.notes?.length ? `<ul>${h.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol></section>` : ''}
    <section><h3>Endereços</h3><ul class="links">${i.url ? `<li><a href="${esc(i.url)}" target="_blank" rel="noopener">${i.locked ? 'Repositório no GitHub' : 'Endereço do app'}</a><span>${esc(i.url.replace(/^https:\/\//, ''))}</span></li>` : ''}
    ${i.repo ? `<li><a href="https://github.com/AzureWolf84/${esc(i.repo)}" target="_blank" rel="noopener">Código no GitHub</a><span>AzureWolf84/${esc(i.repo)}</span></li>` : ''}
    ${i.testUrl ? `<li><a href="${esc(i.testUrl)}" target="_blank" rel="noopener">Versão de teste</a><span>Artefato do Claude, só com a sua conta</span></li>` : ''}</ul></section></div>`;
}
export const fichaScreen = (slug) => {
  const first = cat.bySlugOf(slug); if (!first) return null;
  return {
    title: `Ficha: ${first.short}`, size: [760, 620], html: () => '<div data-body></div>',
    wire(el, ctx) {
      const box = el.querySelector('[data-body]'), item = () => cat.byId(first.id);
      const draw = () => { const i = item(); if (!i) { ctx.closeScreen(`ficha-${slug}`); return; } const typed = box.querySelector('[data-pending] input')?.value || '', had = box.contains(document.activeElement) && document.activeElement.id?.startsWith('pend-'); box.innerHTML = fichaBody(i); const n = box.querySelector('[data-pending] input'); n.value = typed; if (had) n.focus(); };
      const save = async (patch, ok) => { try { await cat.saveItem(first.id, patch); if (ok) ctx.toast(ok); return true; } catch { ctx.toast('O navegador não permitiu salvar'); return false; } };
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if ('favorite' in b.dataset) favClick(first.id, ctx.toast);
        else if ('edit' in b.dataset) ctx.open(`editar-${slug}`);
        else if (b.dataset.drop) { const old = item().pending; save({ pending: old.filter((p) => p.id !== b.dataset.drop) }).then((ok) => ok && ctx.toast('Pendência apagada', 'Desfazer', () => save({ pending: old }))); }
      });
      box.addEventListener('change', (e) => { const id = e.target.dataset.done; if (id) save({ pending: item().pending.map((p) => (p.id === id ? { ...p, done: e.target.checked } : p)) }); });
      box.addEventListener('submit', async (e) => { e.preventDefault(); const n = e.target.querySelector('input'), t = n.value.trim(); if (!t) return; n.value = ''; if (!await save({ pending: [...item().pending, { id: `p${Date.now().toString(36)}`, text: t, done: false }] })) box.querySelector('[data-pending] input').value = t; });
      draw(); const off = cat.onChange(draw);
      if (isNew(first)) save({ seen: true });
      gh.loadHistory(first).catch(() => {}); gh.checkStatus([first]);
      return off;
    },
  };
};

/* ---------- Adicionar e editar ---------- */
async function shrink(file, side, square) {
  if (!/^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/.test(file.type)) throw new Error('Escolha uma imagem PNG, JPG ou WebP.');
  if (file.size > 25e6) throw new Error('A imagem passa de 25 MB.');
  const img = new Image(), src = URL.createObjectURL(file);
  try { img.src = src; await img.decode(); } catch { throw new Error('Não consegui ler essa imagem.'); } finally { URL.revokeObjectURL(src); }
  const w = img.naturalWidth || side, hh = img.naturalHeight || side, c = document.createElement('canvas'), g = () => c.getContext('2d');
  if (square) { c.width = c.height = side; const m = Math.min(w, hh); g().drawImage(img, (w - m) / 2, (hh - m) / 2, m, m, 0, 0, side, side); }
  else { const k = Math.min(1, side / w, 1100 / hh); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hh * k)); g().drawImage(img, 0, 0, c.width, c.height); }
  const out = c.toDataURL('image/webp', 0.8); return out.startsWith('data:image/webp') ? out : c.toDataURL('image/png');
}
export const formScreen = (slug) => {
  const i = slug ? cat.bySlugOf(slug) : null; if (slug && !i) return null;
  const v = i || { category: 'Pessoal', source: 'Claude', use: [] }, fixed = !!i?.repo;
  const opts = (list, cur) => list.map((o) => `<option${o === cur ? ' selected' : ''}>${o}</option>`).join('');
  return {
    title: i ? `Editar: ${i.short}` : 'Adicionar projeto', size: [620, 640],
    html: () => `<form class="form" novalidate autocomplete="off"><p class="error" role="alert" hidden></p>
      <label class="field">Nome<input id="f-name" maxlength="60" autocomplete="off" value="${esc(v.name)}"></label>
      <label class="field">Nome curto, para o ícone<input id="f-short" maxlength="16" autocomplete="off" value="${esc(i ? v.short : '')}"></label>
      <div class="pair"><label class="field">Categoria<select id="f-category">${opts(cat.CATEGORIES, v.category)}</select></label>${fixed ? '' : `<label class="field">Onde foi feito<select id="f-source">${opts(cat.SOURCES, v.source)}</select></label>`}</div>
      ${fixed ? '' : `<label class="field">Endereço<input id="f-url" type="url" inputmode="url" placeholder="https://" autocomplete="off" value="${esc(v.url)}"><small>Deixe vazio para guardar só a ficha.</small></label>`}
      <label class="field">Descrição curta<input id="f-about" maxlength="140" autocomplete="off" value="${esc(v.about)}"></label>
      <label class="field">Como usar, um passo por linha<textarea id="f-use" rows="4" maxlength="1900">${esc(v.use.join('\n'))}</textarea></label>
      <label class="field">Endereço da versão de teste<input id="f-test" type="url" inputmode="url" placeholder="https://" autocomplete="off" value="${esc(v.testUrl)}"></label>
      <div class="pair"><label class="field">Ícone<input id="f-icon" type="file" accept="image/*"></label><label class="field">Imagem da tela<input id="f-image" type="file" accept="image/*"></label></div>
      ${fixed ? '' : `<label class="check"><input id="f-locked" type="checkbox" ${v.locked ? 'checked' : ''}><span>É um repositório privado no GitHub</span></label>`}
      <div class="row"><button class="btn">${i ? 'Salvar alterações' : 'Adicionar projeto'}</button>${i ? `<button type="button" class="btn alt" data-hide>${i.hidden ? 'Mostrar no catálogo' : 'Ocultar do catálogo'}</button>` : ''}${i?.mine ? '<button type="button" class="btn danger" data-remove>Excluir</button>' : ''}</div></form>`,
    wire(el, ctx) {
      const $ = (k) => el.querySelector(`#f-${k}`), err = el.querySelector('.error'), self = i ? `editar-${slug}` : 'novo';
      const fail = (t, k) => { err.textContent = t; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); $(k)?.focus(); };
      el.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault(); err.hidden = true;
        const name = $('name').value.trim(), url = $('url')?.value.trim() || '', test = $('test').value.trim();
        if (!name) return fail('Dê um nome ao projeto.', 'name');
        if (url && !cat.safeUrl(url)) return fail('O endereço precisa começar com https://', 'url');
        if (test && !cat.safeUrl(test)) return fail('O endereço da versão de teste precisa começar com https://', 'test');
        const p = { name, short: $('short').value.trim() || name.slice(0, 16), category: $('category').value, about: $('about').value, use: $('use').value.split('\n'), testUrl: test };
        if (!fixed) Object.assign(p, { url, source: $('source').value, locked: $('locked').checked }, i ? {} : { updated: new Date().toISOString() });
        try {
          if ($('icon').files[0]) p.icon = await shrink($('icon').files[0], 144, true);
          if ($('image').files[0]) p.image = await shrink($('image').files[0], 720, false);
        } catch (x) { return fail(x.message, 'icon'); }
        try { const s = await cat.saveItem(i ? i.id : cat.newId(name), p); ctx.closeScreen(self); ctx.toast(i ? 'Alterações salvas' : 'Projeto adicionado'); if (!i) ctx.open(`ficha-${s.slug}`); } catch { fail('O navegador não permitiu salvar. Verifique o espaço livre.'); }
      });
      el.querySelector('[data-hide]')?.addEventListener('click', async () => { const to = !i.hidden; await cat.saveItem(i.id, { hidden: to }); ctx.closeScreen(self); ctx.toast(to ? 'Oculto do catálogo' : 'De volta ao catálogo', 'Desfazer', () => cat.saveItem(i.id, { hidden: !to })); });
      el.querySelector('[data-remove]')?.addEventListener('click', async () => { const old = await cat.removeItem(i.id); ctx.closeScreen(self); ctx.toast(`${i.name} excluído`, 'Desfazer', () => cat.saveItem(old.id, old)); });
    },
  };
};

/* ---------- App dentro do Den ---------- */
const queries = new Map();   // ação pedida para a próxima abertura do app
export const askNext = (slug, query) => queries.set(slug, query);
export const withQuery = (url, query) => { const u = new URL(url); for (const [k, v] of Object.entries(query || {})) u.searchParams.set(k, v); return u.href; };
// Com um navegador escolhido nos Ajustes, o menu oferece só ele; sem escolha, os dois de sempre.
const awayItems = (url) => (!android ? '' : (chosen() ? [chosen()] : [BROWSERS.chrome, BROWSERS.samsung]).map(([name, pkg]) => `<a role="menuitem" href="${esc(intent(url, pkg))}">Abrir no ${name}</a>`).join(''));
// Apps que a pessoa mandou abrir sempre no Firefox (só Android; vale neste aparelho).
const firefoxLink = (url) => intent(url, BROWSERS.firefox[1]);
const goesAway = (slug) => android && get('away').includes(slug);
// O toque no ícone já sai direto. Os outros caminhos (busca, endereço) caem no painel com o botão.
const follow = (link) => { const a = link.cloneNode(true); document.body.append(a); a.click(); a.remove(); };
export function openAway(slug) {
  const i = cat.bySlugOf(slug); if (!goesAway(slug) || !i || i.mode !== 'app') return false;
  const link = document.createElement('a'); link.href = firefoxLink(i.url);
  if (i.guarded && lock.enabled()) lock.verify().then((ok) => { if (ok) follow(link); }); else follow(link);
  return true;
}

export const appScreen = (slug) => {
  const i = cat.bySlugOf(slug); if (!i || i.mode !== 'app') return null;
  const out = goesAway(slug), embed = canEmbed(i) && !out, hosted = cat.isHosted(i.url);
  const menu = `<div class="menu" role="menu" hidden><a role="menuitem" href="${esc(i.url)}" target="_blank" rel="noopener">Abrir em nova aba</a>${awayItems(i.url)}${android ? `<button type="button" role="menuitemcheckbox" aria-checked="${out}" data-always>${out ? 'Parar de abrir sempre no Firefox' : 'Sempre abrir no Firefox'}</button>` : ''}<button type="button" role="menuitem" data-copy>Copiar endereço</button>${embed ? '<button type="button" role="menuitem" data-reload>Recarregar o app</button>' : ''}<button type="button" role="menuitem" data-open-ficha="${esc(slug)}">Ver ficha</button><p>Cada navegador guarda dados próprios. Aberto em outro, o app aparece sem os seus registros.</p></div>`;
  return {
    app: true, title: i.name, short: i.short, icon: iconOf(i), size: i.wide ? [1040, 680] : [480, 680],
    tools: `<button type="button" data-more aria-label="Mais opções" title="Mais opções" aria-haspopup="menu" aria-expanded="false">${ICONS.more}</button>${embed ? `<button type="button" data-full aria-label="Tela cheia" title="Tela cheia">${ICONS.full}</button>` : ''}`,
    html: () => `${menu}${embed ? `<div class="frame"><div class="loading">${iconOf(i)}<span>Abrindo ${esc(i.name)}</span></div></div>${hosted ? `<p class="outbar"><span>Sem seus dados, sem login ou em branco?</span><a href="${esc(i.url)}" target="_blank" rel="noopener" data-out>Abrir fora</a></p>` : ''}` : `<div class="away">${i.image ? `<img src="${esc(i.image)}" alt="Tela de ${esc(i.name)}">` : ''}<div><h3>${esc(i.name)}</h3><p>${out ? 'Você escolheu abrir este app no Firefox. Os registros dele ficam guardados lá.' : 'Nesta prévia, o app abre em outra aba. No endereço publicado do Azure Den, ele abre aqui dentro, com os seus dados.'}</p><a class="btn" href="${esc(out ? firefoxLink(i.url) : i.url)}" ${out ? 'data-firefox' : 'target="_blank" rel="noopener"'}>${out ? 'Abrir no Firefox' : 'Abrir em nova aba'}</a></div></div>`}`,
    wire(el, ctx) {
      const more = el.querySelector('[data-more]'), m = el.querySelector('.menu'), box = el.querySelector('.frame');
      const toggle = (on) => { m.hidden = !on; more.setAttribute('aria-expanded', String(on)); if (on) m.querySelector('a').focus(); };
      more.addEventListener('click', () => toggle(m.hidden));
      const away = (e) => { if (!m.hidden && !(e?.target instanceof Node && (m.contains(e.target) || more.contains(e.target)))) toggle(false); };
      document.addEventListener('pointerdown', away); addEventListener('blur', away);
      el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !m.hidden) { e.preventDefault(); toggle(false); more.focus(); } });
      m.addEventListener('click', async (e) => {
        const b = e.target.closest('a,button'); if (!b) return; toggle(false);
        // Abrir fora também passa pela biometria.
        if (b.tagName === 'A' && i.guarded && lock.enabled()) { e.preventDefault(); if (await lock.verify()) { const a = b.cloneNode(true); document.body.append(a); a.click(); a.remove(); } return; }
        if ('always' in b.dataset) {
          const on = !get('away').includes(slug);
          set('away', on ? [...get('away'), slug] : get('away').filter((x) => x !== slug));
          b.textContent = on ? 'Parar de abrir sempre no Firefox' : 'Sempre abrir no Firefox'; b.setAttribute('aria-checked', String(on));
          ctx.toast(on ? 'O próximo toque no ícone abre no Firefox' : 'Volta a abrir dentro do Den');
        }
        if ('copy' in b.dataset) { try { await navigator.clipboard.writeText(i.url); ctx.toast('Endereço copiado'); } catch { ctx.toast('O navegador não permitiu copiar'); } }
        if ('reload' in b.dataset && !box.querySelector('.lockveil')) mount();
      });
      // Abrir fora também passa pela biometria.
      el.querySelector('[data-out]')?.addEventListener('click', async (e) => {
        if (!(i.guarded && lock.enabled())) return;
        const link = e.currentTarget; e.preventDefault();
        if (await lock.verify()) follow(link);
      });
      el.querySelector('[data-firefox]')?.addEventListener('click', async (e) => {
        if (!(i.guarded && lock.enabled())) return;
        const link = e.currentTarget; e.preventDefault();
        if (await lock.verify()) { const a = link.cloneNode(true); document.body.append(a); a.click(); a.remove(); }
      });
      function mount() {
        box.querySelector('iframe')?.remove(); const f = document.createElement('iframe'); f.title = i.name;
        // Site de fora não herda câmera, microfone, localização nem leitura da área de transferência do Den.
        f.allow = hosted ? 'fullscreen; clipboard-write; web-share; autoplay; gamepad; screen-wake-lock' : 'camera; microphone; geolocation; fullscreen; clipboard-read; clipboard-write; web-share; autoplay; gamepad; accelerometer; gyroscope; screen-wake-lock';
        // Site de fora não pode trocar a página do Den por outra.
        if (hosted) f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads');
        box.classList.remove('ready'); f.addEventListener('load', () => box.classList.add('ready')); f.src = withQuery(i.url, queries.get(slug)); queries.delete(slug); box.append(f);
      }
      const unguard = box && i.guarded ? lock.guard(box, i.name, mount) : (box && mount(), () => {});
      el.querySelector('[data-full]')?.addEventListener('click', async () => { try { await box.requestFullscreen(); box.querySelector('iframe').focus(); } catch { ctx.maximize(`app-${slug}`); ctx.toast('Este navegador não oferece tela cheia'); } });
      return () => { unguard(); document.removeEventListener('pointerdown', away); removeEventListener('blur', away); };
    },
  };
};
