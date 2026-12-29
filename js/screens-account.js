// Tela Aparelhos com a conta ligada, convite por QR Code e aviso de "fazer tocar".
import { SYNC_APPS } from './appsync.js';
import qrcode from './vendor/qrcode.js';
import * as acc from './account.js';
import * as days from './day.js';
import * as transfer from './transfer.js';
import * as direct from './direct.js';
import * as lock from './lock.js';
import { esc, bySlugOf } from './catalog.js';
import { get, set } from './prefs.js';

let pending = '';
export const holdInvite = (text) => { pending = text; };

function qrSvg(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR Code do convite" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
const ago = (t) => { const s = (Date.now() - t) / 1000; return s < 90 ? 'agora' : s < 3600 ? `há ${Math.round(s / 60)} min` : s < 86400 ? `há ${Math.round(s / 3600)} h` : new Date(t).toLocaleDateString('pt-BR'); };
const nameField = () => `<label class="field">Nome deste aparelho<input data-name maxlength="40" autocomplete="off" value="${esc(get('deviceName'))}" placeholder="Ex.: Celular do Antelmo"></label>`;

export function accountScreen(kind) {
  return {
    html: () => '<div data-acc></div>',
    wire(el, ctx) {
      const box = el.querySelector('[data-acc]');
      let alive = true, inv = null, req = null, list = null, log = null, check = '', timer = 0, confirm = '';
      const fail = (e) => { ctx.toast(acc.why(e)); draw(); };
      let target = '', moving = '', report = '', packs = [], undo = null, sure = '', applied = false;
      const mb = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1).replace('.', ',')} MB`);
      const trusted = async () => !lock.enabled() || lock.verify();
      function transferPanel(me) {
        const others = (list || []).filter((d) => d.deviceId !== me.deviceId && d.role !== 'restrito');
        if (!others.some((d) => d.deviceId === target)) target = others[0]?.deviceId || '';
        const job = [...direct.jobs.values()].find((j) => j.out && transfer.isPack(j.name));
        const arrived = packs.map((p) => `<li class="device"><div><b>Chegou de ${esc(p.from)}</b><small>${mb(p.size)}, ${new Date(p.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></div><div class="row"><button type="button" class="btn small" data-do="t-apply" data-id="${esc(p.key)}">${sure === p.key ? 'Confirmar' : 'Aplicar neste aparelho'}</button></div></li>`).join('');
        return `<section><h3>Transferir tudo</h3><p>Leva os dados dos seus apps deste aparelho para outro. No destino, abra Aparelhos e toque em Aplicar. Até 25 MB, o pacote passa cifrado pelo servidor; acima disso, vai direto, com Aparelhos aberto nos dois.</p>
          ${arrived ? `<p><b>Toque em Aplicar neste aparelho.</b> Os dados do Prosperity e do Três Dobras são trocados pelos que chegaram; Meus arquivos e Scanner se somam. Feche antes as janelas dos apps.</p><ul class="devices">${arrived}</ul>` : ''}
          ${others.length ? `<label class="field">Para<select data-target>${others.map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === target ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label><div class="row"><button type="button" class="btn" data-do="t-send" ${moving ? 'disabled' : ''}>Transferir tudo</button></div>` : '<p class="hint">Conecte o outro aparelho à conta para transferir.</p>'}
          ${moving ? `<p role="status">${esc(moving)}...</p>` : ''}${job ? `<p class="hint">Envio direto: ${esc(job.state)} ${Math.floor(job.done / job.size * 100)}%. ${esc(job.note)}</p>` : ''}${report ? `<p class="note" role="status">${esc(report)}</p>` : ''}
          ${undo ? `<div class="row"><button type="button" class="btn alt" data-do="t-undo">${sure === 'undo' ? 'Confirmar: voltar como estava' : 'Desfazer última transferência'}</button></div>` : ''}</section>`;
      }
      async function looks() {
        if (acc.info()?.role !== 'dono') return;
        try { packs = await transfer.incoming(); undo = await transfer.undoInfo(); } catch { /* mostra o que já tem */ }
      }

      function outside() {
        if (check) return `<section><h3>Confirme no outro aparelho</h3><p>O número precisa ser igual nos dois.</p><p class="code">${check}</p><button type="button" class="btn alt" data-do="cancel">Cancelar</button></section>`;
        const join = `<section><h3>Entrar com convite</h3><p>Num aparelho já conectado, abra Aparelhos e toque em Adicionar. Aponte a câmera para o QR Code ou cole o convite aqui.</p><form data-form="join">${nameField()}<label class="field">Convite<input data-invite autocomplete="off" value="${esc(pending)}"></label><div class="row"><button class="btn">Pedir para entrar</button></div></form></section>`;
        if (pending) return join;
        return `${join}<section><h3>Criar a conta</h3><p>Só na primeira vez, com o código que você definiu no servidor.</p><form data-form="create">${nameField()}<label class="field">Código de criação<input data-setup type="password" autocomplete="off"></label><div class="row"><button class="btn alt">Criar conta</button></div></form></section>
          <section><h3>Perdi todos os aparelhos</h3><form data-form="recover">${nameField()}<label class="field">Código de recuperação<input data-recovery autocomplete="off" autocapitalize="characters"></label><div class="row"><button class="btn alt">Recuperar</button></div></form></section>`;
      }
      function invitePanel() {
        if (!inv) return '<button type="button" class="btn" data-do="invite">Adicionar aparelho</button>';
        if (req) return `<div class="invite"><h4>${esc(req.name)} quer entrar</h4><p>${esc(req.kind)}. Aprove só se este número aparece na tela dele:</p><p class="code">${req.check}</p>
          <label class="check"><input type="checkbox" data-restrict><span>Aparelho restrito (computador do trabalho): só abre os apps, não recebe dados</span></label>
          <div class="row"><button type="button" class="btn" data-do="allow">Aprovar</button><button type="button" class="btn alt" data-do="deny">Recusar</button></div></div>`;
        const url = `${location.origin}${location.pathname}#par=${inv.code}`;
        return `<div class="invite">${qrSvg(url)}<p>Vale por 2 minutos e um único aparelho.</p><div class="row"><button type="button" class="btn alt" data-do="copy">Copiar convite</button><button type="button" class="btn alt" data-do="close">Fechar</button></div></div>`;
      }
      const appRows = (me) => Object.entries(SYNC_APPS).map(([id, a]) => { const st = me.apps[id]; return `<li><label class="check"><input type="checkbox" data-appsync="${id}" ${st ? 'checked' : ''}><span>${esc(a.name)}${st?.count !== undefined ? ` (${st.count} itens)` : ''}</span></label>${a.hint ? `<p class="hint">${esc(a.hint)}</p>` : ''}${st?.note ? `<p class="hint">${esc(st.note)}</p>` : ''}</li>`; }).join('');
      function inside(me) {
        if (me.recovery) return `<section><h3>Guarde o código de recuperação</h3><p>Ele aparece só agora. Sem ele e sem nenhum aparelho conectado, os dados da conta não voltam.</p><p class="code long" data-code>${me.recovery}</p><div class="row"><button type="button" class="btn alt" data-do="copy-code">Copiar</button><button type="button" class="btn" data-do="seen">Já guardei</button></div></section>`;
        const owner = me.role === 'dono';
        const rows = (list || []).map((d) => `<li class="device"><div><b>${esc(d.name)}${d.deviceId === me.deviceId ? ' (este)' : ''}</b><small>${[esc(d.kind), d.role === 'restrito' ? 'Restrito' : '', d.deviceId === me.deviceId ? '' : `Visto ${ago(d.lastSeen)}`, d.battery ? `Bateria ${esc(d.battery)}` : '', d.net ? `Rede ${esc(d.net)}` : ''].filter(Boolean).join('. ')}</small></div>
          <div class="row">${owner && d.deviceId !== me.deviceId ? `<button type="button" class="btn alt small" data-do="ring" data-id="${esc(d.deviceId)}">Tocar</button>` : ''}<button type="button" class="btn alt small" data-do="remove" data-id="${esc(d.deviceId)}">${confirm === d.deviceId ? 'Tocar de novo para confirmar' : d.deviceId === me.deviceId ? 'Sair da conta' : 'Remover'}</button></div></li>`).join('');
        const dayRows = days.granted().map((id) => { const i = bySlugOf(id); return i ? `<li><label class="check"><input type="checkbox" data-daysync="${id}" ${me.daySync.includes(id) ? 'checked' : ''}><span>${esc(i.name)}</span></label></li>` : ''; }).join('');
        // Com pacote esperando (ou recém-aplicado), a transferência vem primeiro: antes ficava escondida lá embaixo.
        const move = owner ? transferPanel(me) : '', first = packs.length > 0 || applied;
        return `${first ? move : ''}<section><h3>Aparelhos da conta</h3>${me.problem ? `<p class="note">${esc(me.problem)}</p>` : ''}<ul class="devices">${rows || '<li>Lendo</li>'}</ul>${owner ? invitePanel() : '<p class="hint">Aparelho restrito: abre os apps e não recebe dados da conta.</p>'}</section>
          ${owner ? `${first ? '' : move}<section><h3>Sincronização</h3><p>Seus projetos, fichas, pendências e favoritos vão cifrados. O resumo de um app só vai se você ligar aqui e no aparelho que vai mostrá-lo.</p><h4>Dados de dentro dos apps</h4><p>Ligado, os dados deixam de ficar só neste aparelho: vão cifrados para a sua conta. Ligue nos dois. Faça um backup antes.</p><ul class="order stack">${appRows(me)}</ul><h4>Resumo de Seu dia</h4><ul class="order">${dayRows || '<li>Autorize um app em Seu dia para poder sincronizar o resumo dele.</li>'}</ul><div class="row"><button type="button" class="btn alt" data-do="sync">Sincronizar agora</button></div>${me.syncedAt ? `<p class="hint">Última: ${ago(me.syncedAt)}</p>` : ''}</section>
          <section><h3>Registro</h3><ul class="lines">${(log || []).map((r) => `<li><span>${esc(r.what)}</span><small>${esc(r.who)}, ${new Date(r.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></li>`).join('')}</ul></section>` : ''}`;
      }
      let last = '';
      function draw() {
        if (!alive) return;
        const me = acc.info(), html = me ? inside(me) : outside();
        if (html === last) return;
        // Não apaga o que está sendo digitado.
        if (!me && box.contains(document.activeElement) && document.activeElement.matches('input')) return;
        last = html; box.innerHTML = html;
      }
      async function load() {
        const me = acc.info(); if (!me || me.recovery) return draw();
        try { list = await acc.devices(); if (acc.info()?.role === 'dono') log = await acc.history(); } catch { /* mostra o que já tem */ }
        await looks(); draw();
      }
      let beats = 0;
      async function tick() {
        try {
          if (check && await acc.joinPoll()) { check = ''; pending = ''; ctx.toast('Aparelho conectado'); await acc.beat(); await load(); }
          if (inv && !req) {
            const r = await acc.peek(inv);
            if (r.state === 'asked') { req = r; draw(); }
          }
        } catch (e) { if (e.code !== 'rede') { check = ''; inv = req = null; fail(e); } }
        // Pacote grande vem direto: esta tela também atende o convite.
        if (acc.info()?.role === 'dono' && !document.hidden && ++beats % 3 === 0) {
          try { await direct.listen(); } catch { /* tenta no próximo ciclo */ }
          if (beats % 6 === 0) await looks();
          draw();
        }
        if (alive) timer = setTimeout(tick, 2000);
      }
      box.addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.target, kindName = f.dataset.form, button = f.querySelector('button'); button.disabled = true;
        const value = (s) => f.querySelector(s).value;
        try {
          const name = f.querySelector('[data-name]').value.trim() || kind; set('deviceName', name);
          if (kindName === 'join') check = await acc.join(value('[data-invite]'), name, kind);
          else if (kindName === 'create') await acc.create(value('[data-setup]'), name, kind);
          else await acc.recover(value('[data-recovery]'), name, kind);
          document.activeElement?.blur(); last = ''; if (kindName === 'recover') await acc.sync(); await load();
        } catch (x) { ctx.toast(acc.why(x)); button.disabled = false; }
      });
      box.addEventListener('change', async (e) => { if (e.target.matches('[data-target]')) { target = e.target.value; return; } const id = e.target.dataset.daysync, app = e.target.dataset.appsync; if (id) await acc.setDaySync(id, e.target.checked); else if (app) await acc.setAppSync(app, e.target.checked); });
      box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-do]'); if (!b) return; const what = b.dataset.do, id = b.dataset.id;
        const copy = async (t) => { try { await navigator.clipboard.writeText(t); ctx.toast('Copiado'); } catch { ctx.toast('O navegador não permitiu copiar'); } };
        try {
          if (what === 'invite') { inv = await acc.invite(); req = null; }
          else if (what === 'close') inv = req = null;
          else if (what === 'copy') await copy(`${location.origin}${location.pathname}#par=${inv.code}`);
          else if (what === 'allow' || what === 'deny') { await acc.decide(inv, req, what === 'allow', box.querySelector('[data-restrict]').checked ? 'restrito' : 'dono'); inv = req = null; await load(); }
          else if (what === 'cancel') { acc.cancelJoin(); check = ''; }
          else if (what === 'copy-code') await copy(acc.info().recovery);
          else if (what === 'seen') { await acc.recoverySeen(); await load(); }
          else if (what === 'ring') { await acc.ring(id); ctx.toast('Vai tocar se o Den estiver aberto lá'); }
          else if (what === 'remove') { if (confirm !== id) confirm = id; else { confirm = ''; await acc.remove(id); await load(); } }
          else if (what === 't-send') {
            if (moving || !(await trusted())) return;
            const to = target, name = (list || []).find((d) => d.deviceId === to)?.name || '';
            report = ''; const step = (t) => { moving = t; draw(); };
            try {
              const r = await transfer.send(to, name, step);
              report = `${r.big ? 'Pacote sendo enviado direto' : 'Enviado'} (${mb(r.size)}): ${r.names.join(', ')}. No destino, abra Aparelhos.`;
            } catch (x) { report = x.message && !x.code ? x.message : acc.why(x); }
            moving = '';
          }
          else if (what === 't-apply' || what === 't-undo') {
            const key = what === 't-undo' ? 'undo' : id;
            if (sure !== key) { sure = key; draw(); return; }
            sure = '';
            if (document.querySelector('iframe:not(#homemap iframe)')) { report = 'Feche as janelas dos apps abertos no Den e toque de novo.'; draw(); return; }
            if (moving || !(await trusted())) return;
            moving = what === 't-undo' ? 'Voltando como estava' : 'Aplicando'; report = ''; applied = true; draw();
            try {
              if (what === 't-undo') { await transfer.undo(); report = 'Voltou como estava.'; }
              else {
                const r = await transfer.apply(packs.find((p) => p.key === id));
                report = [r.done.length ? `Copiados: ${r.done.join(', ')}.` : '', r.synced.length ? `Juntados pela sincronização: ${r.synced.join(', ')}.` : '', r.skipped.length ? `Ficaram de fora: ${r.skipped.join(' ')} Resolva e transfira de novo.` : ''].filter(Boolean).join(' ');
              }
              await looks();
            } catch (x) { report = x.message || 'Não foi possível aplicar.'; }
            moving = '';
          }
          else if (what === 'sync') { await acc.sync(); await load(); ctx.toast(acc.info()?.problem || 'Sincronizado'); }
          draw();
        } catch (x) { fail(x); }
      });
      // O QR Code não é redesenhado sozinho; expira em 2 minutos.
      const off = acc.onAccount(() => { if (!inv) draw(); }), refresh = setInterval(() => { if (inv && Date.now() > inv.expires) { inv = req = null; draw(); } else if (!inv && !document.hidden) load(); }, 20000);
      const notice = acc.takeNotice(); if (notice) ctx.toast(notice);
      draw(); load(); tick();
      return () => { alive = false; off(); clearTimeout(timer); clearInterval(refresh); acc.cancelJoin(); };
    },
  };
}

export function ringNow() {
  if (document.querySelector('.ringing')) return;
  const d = document.createElement('dialog'); d.className = 'locked ringing'; d.innerHTML = '<h2>Estou aqui</h2><button type="button" class="btn">Parar</button>';
  let audio = null, beeps = 0;
  const beep = () => {
    navigator.vibrate?.([400, 150, 400]);
    try { audio ||= new AudioContext(); const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = beeps % 2 ? 880 : 1320; g.gain.value = 0.4; o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.45); } catch { /* sem som: fica o aviso */ }
    if (++beeps > 30) stop();
  };
  const timer = setInterval(beep, 800);
  const stop = () => { clearInterval(timer); navigator.vibrate?.(0); audio?.close(); d.close(); d.remove(); };
  d.querySelector('button').addEventListener('click', stop); d.addEventListener('cancel', stop);
  document.body.append(d); d.showModal(); beep();
}
