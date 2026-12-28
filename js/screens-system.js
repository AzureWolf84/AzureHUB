// Tela Sistema: armazenamento, atualização, diagnóstico e o caminho para a recuperação.
import * as sys from './system.js';
import * as acc from './account.js';
import { esc } from './catalog.js';

export const systemScreen = (version) => ({
  html: () => `<section><h3>Armazenamento</h3><p data-total>Calculando</p><progress data-bar max="100" value="0" aria-label="Espaço usado"></progress><ul class="usage" data-parts></ul>
      <p class="hint" data-persist></p><div class="row"><button type="button" class="btn alt" data-s="persist" hidden>Proteger contra limpeza</button><button type="button" class="btn alt" data-go="arquivos">Abrir arquivos</button><button type="button" class="btn alt" data-s="cores" hidden>Apagar núcleos baixados</button></div></section>
    <section><h3>Versão</h3><p>Azure Den ${version}. <span data-update role="status"></span></p><div class="row"><button type="button" class="btn" data-s="check">Procurar atualização</button><button type="button" class="btn" data-s="apply" hidden>Atualizar agora</button></div></section>
    <section><h3>Diagnóstico</h3><ul class="usage" data-diag><li>Verificando</li></ul><div class="row"><button type="button" class="btn alt" data-s="copy" disabled>Copiar relatório</button></div></section>
    <section><h3>Modo de recuperação</h3><p>Para quando o Den abre em branco, trava ou fica desalinhado. Não apaga arquivos, jogos nem registros dos apps.</p><div class="row"><a class="btn alt" href="recuperar.html">Abrir recuperação</a></div></section>`,
  wire(el, ctx) {
    const $ = (s) => el.querySelector(s);
    let alive = true, use = null, diag = null, waiting = null, sure = false;
    async function load() {
      const u = await sys.usage(); if (!alive) return; use = u;
      const pct = u.quota ? Math.min(100, (u.used / u.quota) * 100) : 0;
      $('[data-total]').textContent = u.quota ? `${sys.bytes(u.used)} usados de ${sys.bytes(u.quota)} que o navegador libera.` : `${sys.bytes(u.used)} usados.`;
      $('[data-bar]').value = pct;
      $('[data-parts]').innerHTML = u.parts.map(([, name, n]) => `<li><span>${esc(name)}</span><b>${sys.bytes(n)}</b></li>`).join('');
      $('[data-persist]').textContent = u.persisted ? 'Armazenamento protegido: o navegador não apaga sozinho.' : 'Sem proteção: se faltar espaço no aparelho, o navegador pode apagar os dados.';
      $('[data-s=persist]').hidden = u.persisted || !navigator.storage?.persist;
      $('[data-s=cores]').hidden = !u.parts.find((p) => p[0] === 'nucleos')[2];
      const me = acc.info();
      diag = await sys.diagnose({ account: !me ? 'Não conectado' : me.role === 'dono' ? 'Conectado como dono' : 'Conectado, aparelho restrito', offline: u.parts.find((p) => p[0] === 'den')[2] > 0 });
      if (!alive) return;
      $('[data-diag]').innerHTML = diag.rows.map((r) => `<li><span>${esc(r.name)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span><b class="${r.ok ? 'good' : 'bad'}">${r.ok ? 'OK' : 'Falha'}</b></li>`).join('')
        + diag.info.map(([k, v]) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('');
      $('[data-s=copy]').disabled = false;
    }
    const say = (t) => { $('[data-update]').textContent = t; };
    const offer = (sw) => { waiting = sw; say('Há uma versão nova pronta.'); $('[data-s=apply]').hidden = false; };
    async function check() {
      say('Procurando');
      const reg = await navigator.serviceWorker?.getRegistration();
      if (!reg) return say('A atualização só funciona no endereço publicado.');
      if (!navigator.onLine) return say('Sem internet.');
      await reg.update();
      const sw = reg.installing;
      if (sw) await new Promise((ok) => { sw.addEventListener('statechange', () => { if (sw.state !== 'installing') ok(); }); });
      if (!alive) return;
      if (reg.waiting) offer(reg.waiting); else say('Você está na versão mais recente.');
    }
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-s]'); if (!b) return;
      const what = b.dataset.s;
      try {
        if (what === 'persist') { ctx.toast(await navigator.storage.persist() ? 'Armazenamento protegido' : 'O navegador recusou. Instalar o Den costuma liberar.'); await load(); }
        else if (what === 'cores') {
          if (!sure) { sure = true; b.textContent = 'Confirmar: baixar de novo depois'; return; }
          sure = false; b.textContent = 'Apagar núcleos baixados'; await caches.delete(sys.CORES); ctx.toast('Núcleos apagados. Voltam no próximo jogo.'); await load();
        } else if (what === 'check') await check();
        else if (what === 'apply') waiting?.postMessage('activate');
        else if (what === 'copy') { await navigator.clipboard.writeText(sys.report(version, diag, use)); ctx.toast('Relatório copiado'); }
      } catch { if (what === 'check') say('Não foi possível procurar agora.'); else ctx.toast('O navegador não permitiu'); }
    });
    navigator.serviceWorker?.getRegistration().then((r) => { if (alive && r?.waiting) offer(r.waiting); }).catch(() => {});
    load().catch(() => { $('[data-total]').textContent = 'O navegador não informou o armazenamento.'; });
    return () => { alive = false; };
  },
});
