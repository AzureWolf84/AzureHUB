// Tela Arquivos: textos, links e arquivos entre os aparelhos da conta. Tudo sai cifrado.
import * as acc from './account.js';
import { esc } from './catalog.js';

const BOX = 'den-compartilhado';
const size = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const when = (t) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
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

export const filesScreen = {
  html: () => '<div data-files></div>',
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
      <label class="field">Arquivos (até 25 MB cada)<input type="file" data-pick multiple></label>
      <p class="hint" data-picked></p>
      <div class="row"><button type="button" class="btn" data-do="files">Enviar arquivos</button></div>
      <p class="hint">Saem cifrados deste aparelho e passam pelo servidor. Arquivo some em 24 horas; texto, em 7 dias. O limite é de 700 MB por mês, somando envio e recebimento.</p></section>
      <section><h3>Na conta</h3><p class="note" data-problem hidden></p><ul class="devices" data-list><li>Lendo</li></ul></section>`;
    const $ = (s) => root.querySelector(s);
    let alive = true, items = [], queue = [], last = '', confirm = '';
    const picked = () => [...queue, ...$('[data-pick]').files];
    const showPicked = () => { $('[data-picked]').textContent = picked().map((f) => `${f.name} (${size(f.size)})`).join(', '); };
    const problem = (t) => { const p = $('[data-problem]'); p.textContent = t; p.hidden = !t; };

    function draw() {
      const html = items.map((d) => `<li class="device"><div><b>${esc(d.kind === 'arquivo' ? d.name : d.text.slice(0, 600))}</b><small>${[d.mine ? 'Enviado daqui' : `De ${esc(d.fromName)}`, when(d.at), d.kind === 'arquivo' ? size(d.size) : '', d.mine && d.got.length ? 'Recebido' : ''].filter(Boolean).join('. ')}</small></div>
        <div class="row">${d.kind === 'arquivo' ? (d.mine ? '' : `<button type="button" class="btn small" data-do="save" data-id="${d.id}">Baixar</button>`) : `<button type="button" class="btn alt small" data-do="copy" data-id="${d.id}">Copiar</button>${link(d.text) ? `<a class="btn alt small" href="${esc(link(d.text))}" target="_blank" rel="noopener noreferrer">Abrir</a>` : ''}`}<button type="button" class="btn alt small" data-do="del" data-id="${d.id}">${confirm === d.id ? 'Confirmar' : 'Apagar'}</button></div></li>`).join('') || '<li>Nada enviado ainda.</li>';
      if (html !== last) { last = html; $('[data-list]').innerHTML = html; }
    }
    async function load() {
      try {
        items = await acc.listDrops(); problem(''); draw();
        // Texto visto conta como recebido. Arquivo, só depois de baixado.
        for (const d of items) if (!d.mine && d.kind === 'texto' && !d.got.includes(me.deviceId)) await acc.ackDrop(d.id);
      } catch (e) { problem(acc.why(e)); }
    }
    root.addEventListener('change', (e) => { if (e.target.matches('[data-pick]')) showPicked(); });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return;
      const what = b.dataset.do, d = items.find((x) => x.id === b.dataset.id), to = $('[data-to]').value;
      b.disabled = true;
      try {
        if (what === 'text') {
          const text = $('[data-text]').value.trim();
          if (text) { await acc.sendText(text, to); $('[data-text]').value = ''; ctx.toast('Texto enviado'); }
        } else if (what === 'files') {
          const list = picked(), big = list.filter((f) => f.size > acc.FILE_MAX);
          if (big.length) ctx.toast(`Acima de 25 MB: ${big.map((f) => f.name).join(', ')}`);
          else if (list.length) {
            for (const [i, f] of list.entries()) { $('[data-picked]').textContent = `Enviando ${i + 1} de ${list.length}: ${f.name}`; await acc.sendFile(f, to); }
            queue = []; $('[data-pick]').value = ''; showPicked(); ctx.toast('Enviado');
          }
        } else if (what === 'copy') {
          try { await navigator.clipboard.writeText(d.text); ctx.toast('Copiado'); } catch { ctx.toast('O navegador não permitiu copiar'); }
        } else if (what === 'save') {
          const url = URL.createObjectURL(await acc.fetchDrop(d)), a = document.createElement('a');
          a.href = url; a.download = d.name.replace(/[\\/:*?"<>|]+/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
          await acc.ackDrop(d.id);
        } else if (what === 'del') {
          if (confirm !== d.id) confirm = d.id; else { confirm = ''; await acc.deleteDrop(d.id); }
        }
        if (what === 'copy') { b.disabled = false; return; }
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
    return () => { alive = false; clearInterval(timer); };
  },
};
