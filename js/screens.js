import { android, BROWSERS } from './browser.js';
import { size } from './size.js';
import { filesScreen } from './screens-files.js';
import { WOLVES, wolfSvg } from './wolves.js';
import { get, set } from './prefs.js';
import { ICONS } from './icons.js';
import * as cat from './catalog.js';
import * as gh from './github.js';
import { appsScreen, iconOf } from './screens-apps.js';
import { applyTheme } from './theme.js';
import * as acc from './account.js';
import * as lock from './lock.js';
import { accountScreen } from './screens-account.js';

export const VERSION = '1.45.0';
import { backupScreen } from './screens-backup.js';
import { systemScreen } from './screens-system.js';
const soon = (name, title, text) => `<div class="soon">${ICONS[name]}<div><h3>${title}</h3><p>${text}</p></div></div>`;
const radios = (key, options) => options.map(([v, label]) => `<label class="choice"><input type="radio" name="${key}" value="${v}" id="${key}-${v}" ${get(key) === v ? 'checked' : ''}><span>${label}</span></label>`).join('');

export const kindOf = (ua, touch, small) => (/iPad|Tablet|SM-[TX]/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/.test(ua) && touch > 1) ? 'Tablet' : /Mobi|iPhone/i.test(ua) || small ? 'Celular' : 'Computador');
const browserOf = (ua) => (/SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Edg\//.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Outro');
export { size };

async function fillFacts(el) {
  const put = (k, v) => { const n = el.querySelector(`[data-fact=${k}]`); if (n) n.textContent = v; };
  put('rede', navigator.onLine ? 'Conectado' : 'Sem internet');
  try { const b = await navigator.getBattery(); put('bateria', `${Math.round(b.level * 100)}%${b.charging ? ', carregando' : ''}`); } catch { put('bateria', 'Não informada'); }
  try { const e = await navigator.storage.estimate(); put('espaco', e.quota ? size(Math.max(0, e.quota - e.usage)) : 'Não informado'); } catch { put('espaco', 'Não informado'); }
}
const thisKind = () => kindOf(navigator.userAgent, navigator.maxTouchPoints, Math.min(screen.width, screen.height) < 600);
const localDevice = {
  html: () => `<section><h3>Este aparelho</h3><p>A conta está desligada: o nome fica guardado só aqui.</p>
    <form id="device-form"><label class="field">Nome do aparelho<input id="device-name" maxlength="40" autocomplete="off" placeholder="Ex.: Celular do Antelmo"></label>
    <div class="row"><button class="btn">Salvar nome</button></div></form>
    <dl class="facts"><div><dt>Tipo</dt><dd>${kindOf(navigator.userAgent, navigator.maxTouchPoints, Math.min(screen.width, screen.height) < 600)}</dd></div><div><dt>Navegador</dt><dd>${browserOf(navigator.userAgent)}</dd></div>
    <div><dt>Rede</dt><dd data-fact="rede">Lendo</dd></div><div><dt>Bateria</dt><dd data-fact="bateria">Lendo</dd></div><div><dt>Espaço livre para o Den</dt><dd data-fact="espaco">Lendo</dd></div></dl></section>
    <section>${soon('aparelhos', 'Conectar outros aparelhos', 'A conta por QR Code está pronta no app e aguarda o servidor ser ligado.')}</section>`,
  wire(el, { toast }) {
    const input = el.querySelector('#device-name'); input.value = get('deviceName');
    el.querySelector('#device-form').addEventListener('submit', (e) => { e.preventDefault(); toast(set('deviceName', input.value.trim()) ? 'Nome salvo' : 'O navegador não permitiu salvar'); });
    fillFacts(el);
  },
};
// Com o servidor configurado, a tela passa a ser a da conta.
const aparelhos = acc.enabled ? { html: () => accountScreen(thisKind()).html(), wire: (el, ctx) => accountScreen(thisKind()).wire(el, ctx) } : localDevice;
const framed = self !== top;
const ajustes = {
  html: () => `<section><h3>Escolha o lobo</h3><p>O escolhido será o ícone do Azure Den.</p>
    <fieldset class="wolves" aria-label="Lobo">${WOLVES.map((w) => `<label class="choice"><input type="radio" name="wolf" value="${w.id}" id="wolf-${w.id}" ${get('wolf') === w.id ? 'checked' : ''}><span>${wolfSvg(w.id)}<b>${w.name}</b><small>${w.note}</small></span></label>`).join('')}</fieldset></section>
    <section><h3>Tema</h3><fieldset class="seg" aria-label="Tema">${radios('theme', [['auto', 'Seguir o aparelho'], ['light', 'Dia'], ['dark', 'Noite']])}</fieldset></section>
    <section><h3>Abertura animada</h3><fieldset class="seg" aria-label="Abertura">${radios('intro', [['always', 'Sempre'], ['daily', 'Uma vez por dia'], ['never', 'Nunca']])}</fieldset>
    <div class="row"><button type="button" class="btn alt" id="replay">Ver abertura</button></div></section>
    <section><h3>Bloqueio por biometria</h3><p>Pede a digital, o rosto ou a senha da tela após 5 minutos fora do Den e sempre que abrir Prosperity ou GestaçãoCare. Vale só dentro do Den: quem abrir o app pelo endereço direto não passa por ele.</p>
    <p id="lock-state" role="status"></p><div class="row"><button type="button" class="btn alt" id="lock-toggle" hidden></button></div></section>
    ${android ? `<section><h3>Navegador para abrir fora</h3><p>Vale para "Abrir no navegador" e para os links que saem do Den. O site não enxerga o que está instalado: escolha um que você tenha; sem ele, abre no atual. Cada navegador guarda dados próprios, então os apps aparecem lá sem os seus registros.</p><fieldset class="seg" aria-label="Navegador">${radios('browser', [['', 'O atual'], ...Object.entries(BROWSERS).map(([id, [name]]) => [id, name])])}</fieldset></section>` : ''}
    <section><h3>Resumo do dia</h3><p>Escolha quais apps mostram dados no início.</p><div class="row"><button type="button" class="btn alt" data-go="resumo">Escolher apps</button></div></section>
    <section><h3>Repositórios privados</h3><p>Inclui sozinho no catálogo os repositórios privados que têm o endereço do app no campo Website do GitHub. O token fica só neste aparelho e não entra no backup.</p>
    <p>No GitHub: Settings, Developer settings, Fine-grained tokens. Escolha All repositories e apenas a permissão Metadata, somente leitura. Os apps publicados no mesmo endereço do Den conseguem ler o que ele guarda, por isso não dê outras permissões.</p>
    <form id="gh-form" class="form" autocomplete="off"><label class="field">Token<input id="gh-token" type="password" autocomplete="off" spellcheck="false" maxlength="260" placeholder="github_pat_"></label>
    <div class="row"><button class="btn" id="gh-on">Ligar detecção</button><button type="button" class="btn danger" id="gh-off" hidden>Apagar token</button></div></form>
    <p id="gh-state" role="status"></p></section>
    <section><h3>Favoritos do início</h3><p>A ordem daqui é a ordem dos ícones. Cabem ${cat.MAX_FAVS}.</p><ul class="order" id="fav-order"></ul></section>
    <section><h3>Seu catálogo</h3><p>Guarda projetos adicionados, fichas editadas e pendências. Sem conta ligada, fica só neste navegador.</p>
    <div class="row"><button type="button" class="btn alt" id="cat-import">Importar catálogo</button><button type="button" class="btn alt" id="cat-export">${framed ? 'Copiar catálogo' : 'Exportar catálogo'}</button><input type="file" id="cat-file" accept=".json,application/json" hidden></div></section>
    <section class="only-phone"><h3>Backup</h3><p>A tela de backup fica aqui no celular.</p><div class="row"><button type="button" class="btn alt" id="go-backup">Abrir backup</button></div></section>
    <section><h3>Sobre</h3><p>Azure Den ${VERSION}. <span id="offline-state"></span></p><div class="row"><button type="button" class="btn alt" data-go="sistema">Abrir Sistema</button><button type="button" class="btn" id="install" hidden>Instalar neste aparelho</button></div></section>`,
  wire(el, ctx) {
    el.addEventListener('change', (e) => {
      const { name, value } = e.target;
      if (!['wolf', 'theme', 'intro', 'browser'].includes(name)) return;
      set(name, value);
      if (name === 'theme') applyTheme();
      if (name === 'wolf') ctx.paintWolves();
    });
    el.querySelector('#replay').addEventListener('click', ctx.replay);
    el.querySelector('#go-backup').addEventListener('click', () => ctx.open('backup'));
    ctx.fillAbout(el);
    const state = el.querySelector('#lock-state'), toggle = el.querySelector('#lock-toggle');
    const paintLock = async (text) => {
      const can = await lock.supported(), on = lock.enabled();
      toggle.hidden = !can && !on; toggle.textContent = on ? 'Desligar bloqueio' : 'Ativar bloqueio';
      state.textContent = text ?? (on ? 'Bloqueio ativo neste aparelho.' : can ? 'Bloqueio desligado.' : 'Este navegador não oferece biometria.');
    };
    toggle.addEventListener('click', async () => {
      if (lock.enabled()) { paintLock((await lock.turnOff()) ? 'Bloqueio desligado.' : 'Não foi possível confirmar. O bloqueio continua ativo.'); return; }
      try { const code = await lock.enable(); paintLock(`Bloqueio ativo. Anote o código de recuperação, que não aparece de novo: ${code}`); }
      catch { paintLock('O bloqueio não foi ativado. Confira se o aparelho tem bloqueio de tela.'); }
    });
    paintLock();
    const ghState = el.querySelector('#gh-state'), ghOff = el.querySelector('#gh-off'), ghInput = el.querySelector('#gh-token');
    const paintGh = (text) => {
      const on = gh.hasToken(), p = gh.privateState(); ghOff.hidden = !on;
      ghState.textContent = text ?? (!on ? 'Desligada.' : p.error || `Ligada. ${p.list.length} no catálogo.${p.pending.length ? ` Sem endereço no campo Website: ${p.pending.join(', ')}.` : ''}`);
    };
    el.querySelector('#gh-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await gh.setToken(ghInput.value); } catch (x) { paintGh(x.message || 'O navegador não permitiu salvar.'); return; }
      ghInput.value = ''; paintGh('Consultando o GitHub.');
      try { await gh.refresh(true); paintGh(); } catch { paintGh('Token salvo. O GitHub não respondeu; tento de novo na próxima abertura.'); }
    });
    ghOff.addEventListener('click', async () => { await gh.dropToken(); paintGh('Token apagado deste aparelho. Para invalidar, apague também no GitHub.'); });
    paintGh();
    const order = el.querySelector('#fav-order'), file = el.querySelector('#cat-file');
    const draw = () => {
      const f = cat.favs();
      order.innerHTML = f.map((i, n) => `<li>${iconOf(i)}<b>${cat.esc(i.name)}</b><button type="button" class="ghost" data-step="-1" data-id="${cat.esc(i.id)}" aria-label="Subir ${cat.esc(i.name)}" ${n ? '' : 'disabled'}>${ICONS.up}</button><button type="button" class="ghost" data-step="1" data-id="${cat.esc(i.id)}" aria-label="Descer ${cat.esc(i.name)}" ${n < f.length - 1 ? '' : 'disabled'}>${ICONS.down}</button><button type="button" class="ghost" data-step="0" data-id="${cat.esc(i.id)}" aria-label="Tirar ${cat.esc(i.name)} dos favoritos">${ICONS.close}</button></li>`).join('') || '<li>Nenhum favorito. Toque na estrela de um app para trazê-lo para cá.</li>';
    };
    order.addEventListener('click', (e) => {
      const b = e.target.closest('[data-step]'); if (!b) return; const { id, step } = b.dataset;
      if (step === '0') cat.toggleFav(id); else { cat.moveFav(id, +step); const again = order.querySelector(`[data-id="${CSS.escape(id)}"][data-step="${step}"]`); (again.disabled ? order.querySelector(`[data-id="${CSS.escape(id)}"]:not(:disabled)`) : again)?.focus(); }
    });
    el.querySelector('#cat-import').addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files[0]; file.value = ''; if (!f) return;
      try { if (f.size > 30e6) throw new Error('O arquivo passa de 30 MB.'); const r = await cat.importFile(await f.text()); ctx.toast(`${r.added} adicionados, ${r.updated} atualizados${r.skipped ? `, ${r.skipped} ignorados` : ''}`); } catch (x) { ctx.toast(x.message || 'O navegador não permitiu salvar'); }
    });
    el.querySelector('#cat-export').addEventListener('click', async () => {
      const text = cat.exportFile();
      if (framed) { try { await navigator.clipboard.writeText(text); ctx.toast('Catálogo copiado'); } catch { ctx.toast('O navegador não permitiu copiar'); } return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = `azure-den-catalogo-${new Date().toLocaleDateString('sv')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); ctx.toast('Catálogo exportado');
    });
    draw(); return cat.onChange(draw);
  },
};

export const SCREENS = {
  apps: appsScreen,
  arquivos: { title: 'Arquivos', size: [600, 560], ...filesScreen },
  aparelhos: { title: 'Aparelhos', size: [600, 560], ...aparelhos },
  backup: backupScreen,
  sistema: { title: 'Sistema', size: [600, 620], ...systemScreen(VERSION) },
  ajustes: { title: 'Ajustes', size: [680, 600], ...ajustes },
};
