// Tela Arquivos: textos, links e arquivos entre os aparelhos da conta. Tudo sai cifrado.
import * as acc from './account.js';
import * as direct from './direct.js';
import { isPack } from './transfer.js';
import * as camera from './camera.js';
import * as alerts from './alerts.js';
import { esc } from './catalog.js';
import * as files from './files.js';
import { mine, pending } from './screens-mine.js';
import { oneDrive } from './screens-onedrive.js';
import { takeReturn } from './onedrive.js';
import { deviceTab } from './screens-device.js';
import { homeTab } from './screens-home.js';

const BOX = 'den-compartilhado';
const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2).replace('.', ',')} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const when = (t) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const thumb = (d) => (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d.thumb || '') ? `<img class="thumb" src="${d.thumb}" alt="">` : '');
const link = (text) => { const m = String(text).match(/https?:\/\/[^\s<>"']+/); return m ? m[0] : ''; };

async function takeShared() {
  if (!('caches' in window) || !(await caches.has(BOX))) return null;
  const box = await caches.open(BOX), out = { text: '', files: [] };
  for (const k of await box.keys()) {
    const r = await box.match(k);
    if (k.url.endsWith('/texto')) out.text = await r.text();
    else out.files.push(new File([await r.blob()], decodeURIComponent(r.headers.get('X-Nome') || 'arquivo'), { type: r.headers.get('Content-Type') }));
  }
  await caches.delete(BOX);
  return out.text || out.files.length ? out : null;
}

const shown = (name) => (isPack(name) ? 'Transferência do Den (não é um arquivo para baixar)' : name);
// O pacote de "Transferir tudo" não se baixa: baixar o marcaria como recebido e ele sumiria antes de ser aplicado.
const applyButton = '<button type="button" class="btn small" data-do="apply-go">Aplicar em Aparelhos</button>';
const transfers = {
  wire(el, ctx) {
    const root = el.querySelector('[data-files]');
    const me = acc.info();
    if (!me || me.role !== 'dono') {
      root.innerHTML = `<section><h3>Enviar entre seus aparelhos</h3><p>${me ? 'Aparelho restrito não envia nem recebe arquivos.' : 'Conecte este aparelho à sua conta na tela Aparelhos.'}</p></section>`;
      return acc.onAccount(() => { if (acc.info() && !me) ctx.toast('Feche e abra Arquivos'); });
    }
    root.innerHTML = `<section><h3>Enviar</h3>
      <label class="field">Para<select data-to><option value="">Todos os meus aparelhos</option></select></label>
      <label class="field">Texto ou link<textarea data-text rows="3" maxlength="8000"></textarea></label>
      <div class="row"><button type="button" class="btn" data-do="text">Enviar texto</button></div>
      <label class="field">Arquivos (até 5 GB cada)<input type="file" data-pick multiple></label>
      <p class="hint" data-picked></p>
      <div class="row"><button type="button" class="btn" data-do="files">Enviar arquivos</button></div>
      <p class="hint">Até 25 MB: passam cifrados pelo servidor e somem em 24 horas (textos, em 7 dias), com limite de 700 MB por mês. Acima disso: vão direto de um aparelho ao outro, que precisa estar com esta tela aberta. Escolha o destino em Para.</p></section>
      <section><h3>Câmera ao vivo</h3><p class="hint">Vai direto para o aparelho escolhido em Para, sem som e sem gravação. Ele precisa estar com esta tela aberta.</p><div data-cam></div><video class="view" data-video autoplay muted playsinline hidden></video></section>
      <section data-alerts></section>
      <section data-direct hidden><h3>Envio direto</h3><ul class="devices" data-jobs></ul></section>
      <section><h3>Na conta</h3><p class="note" data-problem hidden></p><p class="hint" data-usage hidden></p><ul class="devices" data-list><li>Lendo</li></ul></section>`;
    const $ = (s) => root.querySelector(s);
    let alive = true, items = [], queue = [], last = '', confirm = '';
    const picked = () => [...queue, ...$('[data-pick]').files];
    const showPicked = () => { $('[data-picked]').textContent = picked().map((f) => `${f.name} (${size(f.size)})`).join(', '); };
    const problem = (t) => { const p = $('[data-problem]'); p.textContent = t; p.hidden = !t; };

    function draw() {
      const html = items.map((d) => `<li class="device">${thumb(d)}<div><b>${esc(d.kind === 'arquivo' ? shown(d.name) : d.text.slice(0, 600))}</b><small>${[d.mine ? 'Enviado daqui' : `De ${esc(d.fromName)}`, when(d.at), d.kind === 'arquivo' ? size(d.size) : '', d.mine && d.got.length ? 'Recebido' : ''].filter(Boolean).join('. ')}</small></div>
        <div class="row">${d.kind === 'arquivo' ? (d.mine ? '' : isPack(d.name) ? applyButton : `<button type="button" class="btn small" data-do="save" data-id="${d.id}">Baixar</button><button type="button" class="btn alt small" data-do="keep" data-id="${d.id}">Guardar</button>`) : `<button type="button" class="btn alt small" data-do="copy" data-id="${d.id}">Copiar</button>${link(d.text) ? `<a class="btn alt small" href="${esc(link(d.text))}" target="_blank" rel="noopener noreferrer">Abrir</a>` : ''}`}<button type="button" class="btn alt small" data-do="del" data-id="${d.id}">${confirm === d.id ? 'Confirmar' : 'Apagar'}</button></div></li>`).join('') || '<li>Nada enviado ainda.</li>';
      if (html !== last) { last = html; $('[data-list]').innerHTML = html; }
    }
    async function load() {
      try {
        items = await acc.listDrops(); problem(''); draw(); drawUsage(items.usage);
        // Texto visto conta como recebido. Arquivo, só depois de baixado.
        for (const d of items) if (!d.mine && d.kind === 'texto' && !d.got.includes(me.deviceId)) await acc.ackDrop(d.id);
      } catch (e) { problem(acc.why(e)); }
    }
    // Aviso antes de o limite gratuito do mês acabar (a partir de 80%).
    function drawUsage(u) {
      const p = $('[data-usage]'); p.hidden = !u; if (!u) return;
      const pct = Math.floor(u.used / u.limit * 100), mb = (n) => Math.round(n / 1e6);
      p.className = pct >= 80 ? 'note' : 'hint';
      p.textContent = `Uso do servidor neste mês: ${mb(u.used)} de ${mb(u.limit)} MB (${pct}%).${pct >= 80 ? ' Perto do limite gratuito. Para arquivos maiores que o restante, use o envio direto (acima de 25 MB).' : ''}`;
    }
    let kept = [], lastJobs = '', seen = '', facing = 'environment', lastCam = '';
    function drawCamera() {
      if (!alive) return;
      const c = camera.cam, video = $('[data-video]');
      const asks = [...camera.offers.values()].map((o) => `<div class="row"><button type="button" class="btn" data-do="c-watch" data-id="${esc(o.sid)}">Assistir a câmera de ${esc(o.peer)}</button></div>`).join('');
      const html = c.mode ? `<p>${c.mode === 'filmando' ? `Sua câmera está ligada, para ${esc(c.peer)}` : `Câmera de ${esc(c.peer)}`}. ${c.state}.</p><div class="row"><button type="button" class="btn danger" data-do="c-stop">Parar</button></div>`
        : `${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}${asks}<div class="row"><button type="button" class="btn alt" data-do="c-share">Mostrar minha câmera</button><button type="button" class="btn alt" data-do="c-flip">${facing === 'environment' ? 'Usando a traseira' : 'Usando a frontal'}</button></div>`;
      if (html !== lastCam) { lastCam = html; $('[data-cam]').innerHTML = html; }
      if (video.srcObject !== c.stream) video.srcObject = c.stream;
      video.hidden = !c.stream;
    }
    function drawAlerts() {
      $('[data-alerts]').innerHTML = !alerts.supported ? '' : `<h3>Avisos</h3><p class="hint">Avisa sobre envio recebido, aparelho novo, app fora do ar e versão nova, com o Den minimizado. Com o Den fechado, não há aviso.</p><div class="row"><button type="button" class="btn alt" data-do="a-toggle">${alerts.on() ? 'Desligar avisos' : 'Ligar avisos'}</button></div>`;
    }
    const offCam = camera.onCamera(drawCamera);
    drawCamera(); drawAlerts();
    const views = new Map();
    const kind = (k) => ['image', 'video', 'audio'].find((t) => String(k.type).startsWith(`${t}/`));
    const view = (k) => { const v = views.get(k.id); if (!v) return ''; const tag = kind(k); return tag === 'image' ? `<img class="view" src="${v}" alt="">` : `<${tag} class="view" src="${v}" controls playsinline></${tag}>`; };
    const hide = (id) => { const v = views.get(id); if (v) { URL.revokeObjectURL(v); views.delete(id); } };
    const button = (act, id, label, alt = true) => `<button type="button" class="btn small${alt ? ' alt' : ''}" data-do="${act}" data-id="${esc(id)}">${label}</button>`;
    function drawJobs() {
      if (!alive) return;
      const rows = [];
      for (const j of direct.jobs.values()) {
        if (!j.out && j.state === 'recebido') continue;
        const pct = Math.floor((j.done / j.size) * 100);
        const facts = [`${j.out ? 'Para' : 'De'} ${esc(j.peer)}`, size(j.size), `${j.state} ${pct}%`, j.route, j.speed && j.state === 'enviando' ? `${size(j.speed)}/s` : '', j.resumed ? 'retomado' : '', j.note].filter(Boolean).join('. ');
        const acts = !j.out ? '' : j.state === 'enviando' || j.state === 'pausado' ? button('j-pause', j.id, j.state === 'pausado' ? 'Continuar' : 'Pausar') : j.state === 'erro' ? button('j-retry', j.id, 'Tentar de novo') : '';
        rows.push(`<li class="device"><div><b>${esc(shown(j.name))}</b><small>${facts}</small><progress max="100" value="${pct}"></progress></div><div class="row">${acts}${j.out ? button('j-cancel', j.id, j.state === 'concluído' ? 'Fechar' : 'Cancelar') : ''}</div></li>`);
      }
      for (const k of kept) {
        const live = direct.jobs.get(k.id);
        if (live && live.state === 'recebendo') continue;
        rows.push(`<li class="device"><div><b>${esc(shown(k.name))}</b><small>De ${esc(k.peer)}. ${size(k.size)}. ${k.whole ? 'Recebido, guardado no Den' : `Incompleto, ${Math.floor((k.done / k.size) * 100)}%. Peça o envio de novo para continuar`}</small></div>
          <div class="row">${k.whole && isPack(k.name) ? applyButton : ''}${k.whole && !isPack(k.name) ? button('j-save', k.id, 'Salvar', false) + button('j-keep', k.id, 'Guardar') : ''}${k.whole && kind(k) ? button('j-view', k.id, views.has(k.id) ? 'Ocultar' : 'Ver') : ''}${button('j-del', k.id, confirm === k.id ? 'Confirmar' : 'Apagar')}</div>${view(k)}</li>`);
      }
      const html = rows.join('');
      if (html !== lastJobs) { lastJobs = html; $('[data-jobs]').innerHTML = html; $('[data-direct]').hidden = !html; }
    }
    async function loadKept() { kept = await direct.stored(); drawJobs(); }
    async function saveStored(item) {
      if (!item) return;
      const name = item.name.replace(/[\\/:*?"<>|]+/g, '_'), blob = await direct.assemble(item);
      if (window.showSaveFilePicker) {
        try { const h = await window.showSaveFilePicker({ suggestedName: name }); await blob.stream().pipeTo(await h.createWritable()); ctx.toast('Salvo'); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10 * 60000);
    }
    const off = direct.onJobs(() => {
      drawJobs();
      const done = [...direct.jobs.values()].filter((j) => j.state === 'recebido' || j.state === 'erro').map((j) => j.id + j.state).join();
      if (done !== seen) { seen = done; loadKept(); }
    });
    const hear = async () => { if (!document.hidden) { try { await direct.listen(camera.offered); } catch { /* tenta no próximo ciclo */ } } if (alive) listener = setTimeout(hear, 5000); };
    let listener = setTimeout(hear, 500);
    loadKept();
    root.addEventListener('change', (e) => { if (e.target.matches('[data-pick]')) showPicked(); });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return;
      const what = b.dataset.do, d = items.find((x) => x.id === b.dataset.id), to = $('[data-to]').value;
      if (what === 'apply-go') { location.hash = 'aparelhos'; return; }
      b.disabled = true;
      try {
        if (what === 'text') {
          const text = $('[data-text]').value.trim();
          if (text) { await acc.sendText(text, to); $('[data-text]').value = ''; ctx.toast('Texto enviado'); }
        } else if (what === 'files') {
          const list = picked(), small = list.filter((f) => f.size <= acc.FILE_MAX), big = list.filter((f) => f.size > acc.FILE_MAX);
          if (big.some((f) => f.size > direct.MAX)) ctx.toast('O limite é de 5 GB por arquivo');
          else if (big.length && !to) ctx.toast('Acima de 25 MB, escolha um aparelho em Para');
          else if (list.length) {
            for (const [i, f] of small.entries()) { $('[data-picked]').textContent = `Enviando ${i + 1} de ${small.length}: ${f.name}`; await acc.sendFile(f, to); }
            for (const f of big) await direct.send(f, to, $('[data-to]').selectedOptions[0].textContent);
            queue = []; $('[data-pick]').value = ''; showPicked(); ctx.toast(big.length ? 'Aguardando o outro aparelho' : 'Enviado');
          }
        } else if (what === 'copy') {
          try { await navigator.clipboard.writeText(d.text); ctx.toast('Copiado'); } catch { ctx.toast('O navegador não permitiu copiar'); }
        } else if (what === 'save') {
          const url = URL.createObjectURL(await acc.fetchDrop(d)), a = document.createElement('a');
          a.href = url; a.download = d.name.replace(/[\\/:*?"<>|]+/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
          await acc.ackDrop(d.id);
        } else if (what === 'j-pause') direct.pause(b.dataset.id);
        else if (what === 'j-retry') direct.retry(b.dataset.id);
        else if (what === 'j-cancel') direct.cancel(b.dataset.id);
        else if (what === 'j-save') await saveStored(kept.find((x) => x.id === b.dataset.id));
        else if (what === 'j-keep') { const item = kept.find((x) => x.id === b.dataset.id); await files.add('', item.name, await direct.assemble(item)); dispatchEvent(new Event('den-files')); ctx.toast('Guardado em Meus arquivos'); }
        else if (what === 'keep') { await files.add('', d.name, await acc.fetchDrop(d)); await acc.ackDrop(d.id); dispatchEvent(new Event('den-files')); ctx.toast('Guardado em Meus arquivos'); }
        else if (what === 'c-share') {
          if (!to) ctx.toast('Escolha um aparelho em Para'); else camera.share(to, $('[data-to]').selectedOptions[0].textContent, facing);
        }
        else if (what === 'c-watch') camera.watch(b.dataset.id);
        else if (what === 'c-stop') camera.stop();
        else if (what === 'c-flip') { facing = facing === 'environment' ? 'user' : 'environment'; drawCamera(); }
        else if (what === 'a-toggle') { if (!(await alerts.toggle())) ctx.toast('O navegador não permitiu os avisos'); drawAlerts(); }
        else if (what === 'j-view') {
          const item = kept.find((x) => x.id === b.dataset.id);
          if (views.has(item.id)) hide(item.id); else views.set(item.id, URL.createObjectURL(await direct.assemble(item)));
        } else if (what === 'j-del') {
          if (confirm !== b.dataset.id) confirm = b.dataset.id; else { confirm = ''; hide(b.dataset.id); await direct.discard(b.dataset.id); }
          await loadKept();
        } else if (what === 'del') {
          if (confirm !== d.id) confirm = d.id; else { confirm = ''; await acc.deleteDrop(d.id); }
        }
        if (what === 'copy') { b.disabled = false; return; }
        if (/^[jca]-/.test(what)) { b.disabled = false; drawJobs(); return; }
        last = ''; await load();
      } catch (x) { ctx.toast(acc.why(x)); showPicked(); }
      b.disabled = false;
    });
    (async () => {
      const shared = await takeShared().catch(() => null);
      if (shared && alive) { $('[data-text]').value = shared.text; queue = shared.files; showPicked(); ctx.toast('Confira o destino e envie'); }
      try {
        const others = (await acc.devices()).filter((d) => d.deviceId !== me.deviceId && d.role === 'dono');
        if (alive) $('[data-to]').insertAdjacentHTML('beforeend', others.map((d) => `<option value="${esc(d.deviceId)}">${esc(d.name)}</option>`).join(''));
      } catch { /* sem rede: só "todos" */ }
      if (alive) await load();
    })();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => { alive = false; offCam(); camera.stop(); for (const id of [...views.keys()]) hide(id); off(); clearTimeout(listener); clearInterval(timer); };
  },
};

// Cinco abas na mesma tela. Os envios continuam ativos mesmo com outra aba à vista.
const TABS = [['inicio', 'Início'], ['meus', 'Meus arquivos'], ['aparelho', 'Aparelho'], ['envios', 'Envios'], ['nuvem', 'OneDrive']];
// Quem abre os Arquivos para um fim certo (envio recebido, compartilhar) diz qual aba quer.
let asked = '';
export function askTab(tab) { asked = tab; dispatchEvent(new Event('den-tab')); }
export const filesScreen = {
  html: () => `<div class="seg tabs" role="group" aria-label="Arquivos">${TABS.map(([id, label], i) => `<button type="button" class="btn small${i ? ' alt' : ''}" data-tab="${id}" aria-pressed="${!i}">${label}</button>`).join('')}</div>
    <div class="mine" data-home></div><div class="mine" data-mine hidden></div><div class="mine" data-device hidden></div><div data-files hidden></div><div class="mine" data-cloud hidden></div>`,
  wire(el, ctx) {
    const at = (s) => el.querySelector(s);
    const offSend = transfers.wire(el, ctx), offMine = mine(at('[data-mine]'), ctx), cloud = oneDrive(at('[data-cloud]'), ctx), phone = deviceTab(at('[data-device]'), ctx);
    const home = homeTab(at('[data-home]'), ctx, (tab) => show(tab));
    const panes = { inicio: '[data-home]', meus: '[data-mine]', aparelho: '[data-device]', envios: '[data-files]', nuvem: '[data-cloud]' };
    function show(tab) {
      for (const [id, sel] of Object.entries(panes)) at(sel).hidden = id !== tab;
      for (const b of el.querySelectorAll('[data-tab]')) { const on = b.dataset.tab === tab; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('alt', !on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      if (tab === 'inicio') home.open();
      else if (tab === 'aparelho') phone.open();
      else if (tab === 'nuvem') cloud.open();
      else if (tab === 'meus') dispatchEvent(new Event('den-files'));
    }
    const reveal = () => show('meus');
    const follow = () => { if (asked) { const tab = asked; asked = ''; show(tab); } };
    addEventListener('den-reveal', reveal);
    addEventListener('den-tab', follow);
    at('.tabs').addEventListener('click', (e) => { const tab = e.target.closest('[data-tab]')?.dataset.tab; if (tab) show(tab); });
    if (takeReturn()) show('nuvem');
    else if (pending()) show('meus');
    else if (asked) follow();
    else if (/[?&](compartilhado|envios)/.test(location.search)) show('envios');
    else show('inicio');
    return () => { removeEventListener('den-tab', follow); removeEventListener('den-reveal', reveal); offSend?.(); offMine(); phone.off(); home.off(); cloud.off(); };
  },
};
