import * as bk from './backup.js';
import * as lock from './lock.js';
import { note } from './account.js';
const allowed = async (ids) => !ids.some((i) => i === 'prosperity' || i === 'gestacao') || lock.verify();

const KEY = 'azure-den.backup.';
const readOk = () => { try { const v = JSON.parse(localStorage.getItem(`${KEY}ok`)); return Array.isArray(v) ? v : []; } catch { return []; } };
const keep = (k, v) => { try { localStorage.setItem(KEY + k, v); } catch { /* sem espaço: só perde a lembrança */ } };
const nameOf = (id) => bk.APPS.find((a) => a.id === id)?.name || id;
const stamp = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace('T', '-').replace(':', 'h');
const when = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1).replace('.', ',')} MB`);
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export const backupScreen = {
  title: 'Backup', size: [560, 620],
  html: () => `<section><h3>Criar backup</h3><p>Marque o que pode ser lido. O arquivo sai cifrado com a sua senha e fica só neste aparelho. Senhas, sessões e chaves de pareamento não entram.</p>
    <p class="hint" id="bk-last"></p><div id="bk-apps"></div>
    <form class="form" id="bk-make"><label class="field">Senha do backup<input type="password" name="p1" autocomplete="new-password" minlength="${bk.MIN_PASSWORD}" required></label>
    <label class="field">Repita a senha<input type="password" name="p2" autocomplete="new-password" required></label>
    <p>Sem a senha, o arquivo não abre. Não há recuperação.</p><div class="row"><button type="submit" class="btn">Gerar backup</button></div></form>
    <p id="bk-make-msg" role="status"></p></section>
    <section><h3>Restaurar</h3><p>Substitui os dados dos apps marcados. Antes, o Den baixa uma cópia dos dados atuais com a mesma senha.</p>
    <form class="form" id="bk-open"><label class="field">Arquivo de backup<input type="file" name="file" accept=".azbk" required></label>
    <label class="field">Senha<input type="password" name="p" autocomplete="off" required></label><div class="row"><button type="submit" class="btn alt">Abrir arquivo</button></div></form>
    <div id="bk-found"></div><p id="bk-msg" role="status"></p></section>`,
  wire(el, ctx) {
    const list = el.querySelector('#bk-apps'), make = el.querySelector('#bk-make'), open = el.querySelector('#bk-open');
    const found = el.querySelector('#bk-found'), msg = el.querySelector('#bk-msg'), made = el.querySelector('#bk-make-msg');
    const busy = (on) => { for (const b of el.querySelectorAll('button')) b.disabled = on; };
    const last = () => { const t = localStorage.getItem(`${KEY}last`); el.querySelector('#bk-last').textContent = t ? `Último backup: ${when(t)}.${Date.now() - Date.parse(t) > 7 * 864e5 ? ' Já passou de uma semana.' : ''}` : 'Nenhum backup feito neste aparelho.'; };
    const row = (id, checked, extra = '') => `<label class="check"><input type="checkbox" value="${id}" ${checked ? 'checked' : ''}> <span>${ctx.esc(nameOf(id))}${extra}</span></label>`;
    const picked = (box) => [...box.querySelectorAll('input:checked')].map((i) => i.value);
    last();
    list.innerHTML = bk.APPS.map((a) => row(a.id, readOk().includes(a.id))).join('');
    list.addEventListener('change', () => keep('ok', JSON.stringify(picked(list))));
    make.addEventListener('submit', async (e) => {
      e.preventDefault();
      const { p1, p2 } = make.elements, ids = picked(list);
      if (!ids.length) { made.textContent = 'Marque pelo menos um app.'; return; }
      if (p1.value !== p2.value) { made.textContent = 'As senhas não são iguais.'; return; }
      if (!(await allowed(ids))) { made.textContent = 'Biometria não confirmada.'; return; }
      busy(true); made.textContent = 'Lendo e cifrando...';
      try {
        const apps = (await bk.snapshot(ids)).filter(bk.countOf), now = new Date();
        if (!apps.length) throw new Error('Os apps marcados não têm dados neste navegador.');
        const file = await bk.seal(apps, p1.value, now);
        await bk.unseal(file, p1.value); // só entrega o que consegue reabrir
        download(file, `azure-den-${stamp(now)}.azbk`);
        note('backup');
        keep('last', now.toISOString()); last(); make.reset();
        const empty = ids.filter((id) => !apps.some((a) => a.id === id)).map(nameOf);
        made.textContent = `Backup gerado (${size(file.size)}): ${apps.map((a) => `${nameOf(a.id)} ${bk.countOf(a)}`).join(', ')} registros.${empty.length ? ` Sem dados: ${empty.join(', ')}.` : ''} Confira o arquivo em Downloads.`;
      } catch (x) { made.textContent = x.message || 'Não foi possível gerar o backup.'; }
      busy(false);
    });
    let data = null, password = '';
    open.addEventListener('change', () => { data = null; found.innerHTML = ''; msg.textContent = ''; });
    open.addEventListener('submit', async (e) => {
      e.preventDefault(); busy(true); msg.textContent = 'Abrindo...'; found.innerHTML = '';
      try {
        password = open.elements.p.value;
        data = await bk.unseal(open.elements.file.files[0], password);
        found.innerHTML = `<p>Backup de ${when(data.at)}.</p>${data.apps.map((a) => row(a.id, false, ` <small>${bk.countOf(a)} registros</small>`)).join('')}<div class="row"><button type="button" class="btn danger" id="bk-go">Restaurar marcados</button></div>`;
        msg.textContent = '';
      } catch (x) { data = null; msg.textContent = x.message; }
      busy(false);
    });
    found.addEventListener('change', () => { const b = found.querySelector('#bk-go'); if (b) { delete b.dataset.sure; b.textContent = 'Restaurar marcados'; } });
    found.addEventListener('click', async (e) => {
      const go = e.target.closest('#bk-go'); if (!go || !data) return;
      const apps = data.apps.filter((a) => picked(found).includes(a.id));
      if (!apps.length) { msg.textContent = 'Marque pelo menos um app.'; return; }
      if (document.querySelector('iframe:not(#homemap iframe)')) { msg.textContent = 'Feche as janelas dos apps abertos no Den antes de restaurar.'; return; }
      const why = await bk.blockers(apps); if (why.length) { msg.textContent = why.join(' '); return; }
      if (!go.dataset.sure) { go.dataset.sure = '1'; go.textContent = 'Confirmar: substituir os dados'; msg.textContent = 'Feche também os apps abertos em outras abas. Toque de novo para confirmar.'; return; }
      if (!(await allowed(apps.map((a) => a.id)))) { msg.textContent = 'Biometria não confirmada.'; return; }
      busy(true); msg.textContent = 'Fazendo a cópia de segurança e restaurando...';
      try {
        const before = await bk.snapshot(apps.map((a) => a.id));
        download(await bk.seal(before, password), `azure-den-antes-de-restaurar-${stamp(new Date())}.azbk`);
        await bk.restore(apps, before);
        await Promise.race([note('restaurar'), new Promise((ok) => setTimeout(ok, 3000))]); // o registro não segura a recarga
        msg.textContent = 'Restaurado. Recarregando...'; setTimeout(() => location.reload(), 1500);
      } catch (x) { msg.textContent = x.message || 'Não foi possível restaurar.'; busy(false); }
    });
  },
};
