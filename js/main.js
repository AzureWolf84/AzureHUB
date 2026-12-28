import * as browser from './browser.js';
import { completeLogin } from './onedrive.js';
import * as alerts from './alerts.js';
import { drawScene } from './scene.js';
import { wolfSvg } from './wolves.js';
import { SCREENS } from './screens.js';
import { askTab } from './screens-files.js';
import { agendaScreen } from './screens-agenda.js';
import { calcScreen } from './screens-calc.js';
import { playerScreen } from './screens-player.js';
import { cameraScreen } from './screens-camera.js';
import * as agenda from './agenda.js';
import { ICONS } from './icons.js';
import * as cat from './catalog.js';
import * as gh from './github.js';
import * as lock from './lock.js';
import { appScreen, fichaScreen, formScreen, iconOf, opener, favClick, canEmbed, askNext, withQuery, showCategory, openAway } from './screens-apps.js';
import { routeScreen } from './screens-rota.js';
import { emuScreen } from './screens-emu.js';
import { dayScreen, homeDay, homeActions } from './screens-day.js';
import { ACTIONS } from './actions.js';
import * as days from './day.js';
import * as acc from './account.js';
import { holdInvite, ringNow } from './screens-account.js';
import { initPalette, openPalette } from './palette.js';
import { get, set } from './prefs.js';
import { applyTheme } from './theme.js';
import * as wm from './windows.js';
import * as shell from './shell.js';
import * as home from './home.js';
import * as files from './files.js';

const $ = (id) => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let installEvent = null, offlineReady = false, bootTimer = 0;

/* Abertura */
const EYES = '<svg viewBox="0 0 200 44" aria-hidden="true"><path d="M20 4 88 26 74 38 38 32Z M180 4 112 26 126 38 162 32Z" fill="#7FE9FF"/></svg>';
function endBoot() { clearTimeout(bootTimer); document.body.classList.remove('booting'); }
function startBoot() {
  if (reduce.matches) return endBoot();
  document.body.style.setProperty('--shut', (innerWidth / 2 / ((document.querySelector('.rock').offsetWidth || 100) * 0.38)).toFixed(2));
  document.body.classList.remove('booting'); void document.body.offsetWidth; document.body.classList.add('booting');
  clearTimeout(bootTimer); bootTimer = setTimeout(endBoot, 2350);
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const wantsIntro = (mode, last, day) => mode === 'always' || (mode === 'daily' && last !== day);
$('boot').addEventListener('click', endBoot);
addEventListener('keydown', (e) => { if (document.body.classList.contains('booting') && !e.ctrlKey && !e.metaKey && !e.altKey) endBoot(); });

/* Avisos */
// Apps fora do ar: conferidos de hora em hora com o Den aberto (cada app no máximo a cada 6 h).
function warnDown(down = []) {
  if (!down.length) return;
  alerts.notify('den-fora', 'Um dos seus apps está fora do ar', 'apps').catch(() => {});
  toast(down.length === 1 ? `${down[0].name} está fora do ar` : `${down.length} apps fora do ar`, 'Ver', () => openScreen('apps'), 'apps');
}
setInterval(() => gh.checkStatus().then(warnDown).catch(() => {}), 36e5);
let toastTimer = 0;
// Com "screen", o aviso também fica no histórico do painel.
function toast(text, action, run, screen) {
  if (screen) shell.record(text, screen);
  const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer);
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action; b.addEventListener('click', () => { t.hidden = true; run(); }); t.append(b); }
  if (action !== 'Atualizar') toastTimer = setTimeout(() => { t.hidden = true; }, action ? 7000 : 3000);
}

/* Lobo, relógio e rede */
function paintWolves() { for (const el of document.querySelectorAll('[data-wolf]')) el.innerHTML = wolfSvg(get('wolf')); }
const two = (n) => String(n).padStart(2, '0');
function tick() {
  const d = new Date(), h = d.getHours();
  $('time').textContent = `${two(h)}:${two(d.getMinutes())}`;
  const s = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); $('date').textContent = s[0].toUpperCase() + s.slice(1);
  $('hello').textContent = h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  paintDay();
  setTimeout(tick, 60000 - (Date.now() % 60000) + 20);
}
let dayHtml = null;
function paintDay() {
  const html = homeDay(); if (html === dayHtml) return; dayHtml = html;
  const el = $('day'), at = el.contains(document.activeElement) ? document.activeElement.dataset.app : null;
  el.innerHTML = html; el.hidden = !html; $('inicio').classList.toggle('has-day', !!html);
  if (at) el.querySelector(`[data-app="${at}"]`)?.focus({ preventScroll: true });
}
const net = () => { $('net').textContent = navigator.onLine ? '' : 'Sem internet'; };
addEventListener('online', net); addEventListener('offline', net);

/* Mapa da Garagem na tela principal, só para olhar. O quadro só existe com a tela Início à vista. */
let covered = false;
function paintMap() {
  const el = $('homemap'), i = cat.bySlugOf('garagem'), can = !!i && canEmbed(i) && !(wm.isPhone() && covered);
  el.hidden = !i || !canEmbed(i); $('inicio').classList.toggle('has-map', !el.hidden);
  if (!can) return el.replaceChildren();
  if (el.firstChild) return;
  const f = document.createElement('iframe'); f.title = 'Mapa'; f.src = new URL('mapa.html', i.url).href; f.allow = 'geolocation; fullscreen'; el.append(f);
}

// Acessórios: abrem pelas ações do início e pelo Procurar, sem ocupar o menu inferior.
const TOOLS = { agenda: agendaScreen, calculadora: calcScreen, player: playerScreen, camera: cameraScreen };
/* Navegação. No celular cada tela entra no histórico, para o botão Voltar funcionar. */
function define(id) {
  if (SCREENS[id]) return SCREENS[id];
  if (id === 'novo') return formScreen();
  if (id === 'resumo') return dayScreen;
  if (id === 'rota') return routeScreen;
  if (id === 'emulador') return emuScreen;
  if (TOOLS[id]) return TOOLS[id];
  const m = id.match(/^(app|ficha|editar)-(.+)$/); if (!m) return null;
  return { app: appScreen, ficha: fichaScreen, editar: formScreen }[m[1]](m[2]);
}
const hash = () => decodeURIComponent(location.hash.slice(1));
const fromHash = () => { const id = hash(); return id && id !== 'inicio' && (wm.state().ids.includes(id) || define(id)) ? id : null; };
function openScreen(id) {
  if (id.startsWith('acao-')) return act(id.slice(5));
  if (wm.isPhone()) { if (fromHash() === id) wm.show(id); else location.hash = id; } else wm.show(id);
}
// Fechar no celular volta um nível: edição para a ficha, ficha para os apps, o resto para o início.
function parentOf(id) {
  const m = id.match(/^editar-(.+)$/);
  if (m && cat.bySlugOf(m[1])) return `ficha-${m[1]}`;
  return /^(editar|ficha)-|^novo$/.test(id) ? 'apps' : 'inicio';
}
function closeScreen(id) {
  const here = hash() === id; wm.close(id);
  if (wm.isPhone() && here) location.replace(`#${parentOf(id)}`);
}
function minimizeScreen(id) { if (wm.isPhone()) location.hash = 'inicio'; else wm.minimize(id); }
function launch(i) {
  if (i.mode === 'app') openScreen(`app-${i.slug}`);
  else if (i.mode === 'note') openScreen(`ficha-${i.slug}`);
  else { const a = document.createElement('a'); a.href = i.url; a.target = '_blank'; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove(); }
}
// Ação rápida: com o app já aberto, só traz para a frente e avisa; recarregar perderia o que está em andamento.
function act(id) {
  const a = ACTIONS.find((x) => x.id === id); if (!a) return;
  if (a.screen) { if (a.category) showCategory(a.category); if (a.tab) askTab(a.tab); return openScreen(a.screen); }
  const i = cat.bySlugOf(a.slug), win = `app-${a.slug}`; if (!i) return;
  if (!canEmbed(i)) return launch({ mode: 'link', url: withQuery(i.url, a.query) });
  if (wm.state().ids.includes(win)) { openScreen(win); if (a.say) document.querySelector(`.win[data-id=${win}] iframe`)?.contentWindow.postMessage({ den: a.say }, location.origin); }
  else { askNext(a.slug, a.query); openScreen(win); }
}
// Atalhos do ícone instalado chegam como #acao-…: vira ação e some do histórico.
function fromShortcut() { const m = hash().match(/^acao-(\w+)$/); if (!m) return false; history.replaceState(null, '', '#inicio'); act(m[1]); return true; }
// Convite de outro aparelho chega como #par=…: guarda, tira do endereço e abre Aparelhos.
function fromInvite() {
  if (!hash().startsWith('par=')) return false;
  const code = hash().slice(4); history.replaceState(null, '', '#inicio');
  if (acc.enabled) { holdInvite(code); openScreen('aparelhos'); }
  return true;
}
addEventListener('hashchange', () => { if (fromInvite() || fromShortcut()) return; const id = fromHash(); if (id) wm.show(id); else wm.home(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]') && wm.state().active && !wm.state().app) closeScreen(wm.state().active); });
// Botões de abrir app, ficha e favorito funcionam em qualquer tela.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-app],[data-open-ficha],[data-fav],[data-go],[data-day-no]'); if (!b || held) return;
  if (b.dataset.go) openScreen(b.dataset.go); else if ('dayNo' in b.dataset) { days.grant([]); toast('Para ligar depois: Ajustes, Resumo do dia'); }
  else if (b.dataset.app) { if (!openAway(b.dataset.app)) openScreen(`app-${b.dataset.app}`); } else if (b.dataset.openFicha) openScreen(`ficha-${b.dataset.openFicha}`); else favClick(b.dataset.fav, toast);
});
let held = false;
document.addEventListener('pointerdown', () => { held = false; }, true);
document.addEventListener('contextmenu', (e) => { const b = e.target.closest('.app[data-ficha]'); if (!b || b.closest('#shortcuts')) return; e.preventDefault(); held = e.pointerType === 'touch'; openScreen(`ficha-${b.dataset.ficha}`); });
document.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } }, true);

const dock = $('dock');
// O emulador fica ao lado de Apps, sempre à vista.
// O Sistema abre por Ajustes, Painel ou Procurar: o menu inferior não comporta mais um item.
const places = [['inicio', 'Início'], ...Object.entries(SCREENS).filter(([id]) => id !== 'sistema').map(([id, s]) => [id, s.title])];
places.splice(2, 0, ['emulador', 'Emulador']);
dock.innerHTML = `${places.map(([id, t]) => `<button type="button" data-screen="${id}">${ICONS[id === 'emulador' ? 'jogar' : id]}<span>${t}</span></button>`).join('')}<span class="running" id="running"></span>`;
dock.addEventListener('click', (e) => {
  const id = e.target.closest('button')?.dataset.screen; if (!id) return;
  if (id === 'inicio') { if (wm.isPhone() && fromHash()) location.hash = 'inicio'; else wm.home(); }
  else if (!wm.isPhone() && wm.state().active === id) wm.minimize(id);
  else openScreen(id);
});
let running = '';
function paintDock({ visible, active, all }) {
  const apps = all.filter((w) => w.app), key = apps.map((w) => w.id).join();
  if (key !== running) { running = key; $('running').innerHTML = apps.map((w) => `<button type="button" data-screen="${w.id}" title="${cat.esc(w.title)}">${w.icon}<span>${cat.esc(w.title)}</span></button>`).join(''); }
  const ids = all.map((w) => w.id), group = (id) => (/^(ficha|editar)-|^novo$/.test(id || '') ? 'apps' : id === 'resumo' ? 'inicio' : id) || 'inicio';
  for (const b of dock.querySelectorAll('button')) {
    const id = b.dataset.screen;
    b.classList.toggle('open', ids.includes(id)); b.setAttribute('aria-current', String(id === group(active)));
  }
  home.mark();
  $('inicio').inert = wm.isPhone() && visible.length > 0;
  document.body.classList.toggle('in-app', wm.isPhone() && visible.some((w) => w.app));
  covered = visible.length > 0; paintMap();
}
async function refresh(loud = false) {
  try {
    const r = await gh.refresh(loud);
    if (r.added?.length) toast(r.added.length === 1 ? `Projeto novo no catálogo: ${r.added[0].name}` : `${r.added.length} projetos novos no catálogo`, 'Ver apps', () => openScreen('apps'));
    else if (loud) toast('Catálogo em dia com o GitHub');
    warnDown(await gh.checkStatus(cat.items(), loud));
  } catch (e) { if (loud) toast(!navigator.onLine ? 'Sem internet. O catálogo guardado continua aqui.' : e.message === 'limite' ? 'O GitHub limitou as consultas. Tente em uma hora.' : 'O GitHub não respondeu. O catálogo guardado continua aqui.'); }
}

/* Funcionamento sem internet e instalação */
function fillAbout(root = document) {
  const s = root.querySelector('#offline-state'), b = root.querySelector('#install');
  if (s) s.textContent = offlineReady ? 'Pronto para abrir sem internet.' : 'O uso sem internet é ativado no endereço publicado.';
  if (b) { b.hidden = !installEvent; b.onclick = async () => { const ev = installEvent; if (!ev) return; installEvent = null; ev.prompt(); await ev.userChoice; fillAbout(); }; }
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; fillAbout(); });
addEventListener('appinstalled', () => { installEvent = null; fillAbout(); toast('Azure Den instalado'); });

async function setupOffline() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const had = !!navigator.serviceWorker.controller, reg = await navigator.serviceWorker.register('sw.js');
    const offer = (sw) => {
      alerts.notify('den-versao', 'Há uma versão nova do Den', 'ajustes').catch(() => {});
      toast('Nova versão disponível', 'Atualizar', () => sw.postMessage('activate'));
    };
    // Com o Den parado aberto, procura versão nova de hora em hora.
    setInterval(() => reg.update().catch(() => {}), 36e5);
    if (reg.waiting && had) offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const sw = reg.installing; sw?.addEventListener('statechange', () => { if (sw.state === 'installed' && navigator.serviceWorker.controller) offer(sw); }); });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } });
    await navigator.serviceWorker.ready; offlineReady = true; fillAbout();
  } catch { /* prévia sem suporte: o app funciona, só não abre sem internet */ }
}
// Sobras do Azure HUB antigo: sessão do projeto desativado, sem uso no Den.
function dropOldSession() { try { for (const k of Object.keys(localStorage)) if (k.startsWith('sb-kapfygnwwthhftfbaigx-')) localStorage.removeItem(k); } catch { /* sem acesso */ } }

browser.start();
lock.start();
applyTheme(); drawScene(); paintWolves(); tick(); net();
$('eyes').innerHTML = EYES;
const context = { toast, paintWolves, define, esc: cat.esc, open: openScreen, launch, closeScreen, minimizeScreen, maximize: wm.maximize, refresh, fillAbout, replay: startBoot, arrange: () => { if (wm.isPhone() && fromHash()) location.hash = 'inicio'; else wm.home(); home.arrange(); } };
wm.init(context, paintDock);
shell.init(context);
initPalette(context, [...Object.entries(SCREENS).map(([id, x]) => ({ id, icon: id, title: x.title, words: { ajustes: 'tema lobo abertura favoritos catalogo importar exportar', aparelhos: 'bateria nome dispositivo', arquivos: 'enviar transferir meus pastas lixeira', sistema: 'armazenamento espaco atualizar versao diagnostico recuperacao', apps: 'projetos catalogo' }[id] || '' })), { id: 'novo', icon: 'plus', title: 'Adicionar projeto', words: 'novo artefato link lovable chatgpt gemini copilot' }, { id: 'resumo', icon: 'resumo', title: 'Seu dia', words: 'resumo hoje permissao autorizar batidas contas tarefas devocional corridas' }, { id: 'emulador', icon: 'jogar', title: 'Emulador', words: 'jogos nes nintendo game boy gbc gba advance snes super mega drive sega playstation ps1 rom' }, ...ACTIONS.map((a) => ({ id: `acao-${a.id}`, icon: a.icon, title: a.title, sub: 'Ação rápida', words: a.words }))]);
$('actions').innerHTML = homeActions();
$('search').innerHTML = `${ICONS.busca}<span>Procurar</span>`; $('search').addEventListener('click', openPalette);
// Na volta do login da Microsoft não repete a abertura.
if (!/[#&]state=/.test(location.hash) && wantsIntro(get('intro'), get('introDay'), today())) startBoot(); else endBoot();
set('introDay', today());
// A tela já está montada: o vigia não precisa oferecer a recuperação.
document.documentElement.dataset.ready = '1';
paintDock({ visible: [], active: null, all: [] });
home.init(context); cat.onChange(paintDay); cat.onChange(paintMap); days.onDay(paintDay);
await cat.load();
paintMap();
await acc.start(ringNow, () => { alerts.notify('den-envio', 'Chegou um envio de outro aparelho', 'arquivos').catch(() => {}); if (hash() !== 'arquivos') toast('Chegou um envio de outro aparelho', 'Ver', () => { askTab('envios'); openScreen('arquivos'); }, 'arquivos'); }, (name) => {
  alerts.notify('den-aparelho', 'Um aparelho novo entrou na sua conta', 'aparelhos').catch(() => {});
  toast(`Aparelho novo na conta: ${name}`, 'Ver', () => openScreen('aparelhos'), 'aparelhos');
});
// O aviso do sistema não leva o título: a tela bloqueada não revela o compromisso.
agenda.watch((t) => { alerts.notify('den-agenda', 'Você tem um compromisso na agenda', 'agenda').catch(() => {}); toast(`${t.dueTime} ${t.title}`, 'Ver', () => openScreen('agenda'), 'agenda'); });
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.open) { if (e.data.open === 'arquivos') askTab('envios'); openScreen(e.data.open); } });
// Voltou do login da Microsoft.
const cloud = await completeLogin();
if (cloud) { openScreen('arquivos'); if (cloud.error) toast(cloud.error); }
// Veio do menu Compartilhar do Android.
if (new URLSearchParams(location.search).has('compartilhado')) { history.replaceState(null, '', location.pathname); askTab('envios'); openScreen('arquivos'); }
if (!fromInvite() && !fromShortcut() && fromHash()) wm.show(fromHash());
dropOldSession(); setupOffline(); refresh();
// Lixeira de arquivos: o que passou de 30 dias sai de vez.
files.purge().catch(() => {});
addEventListener('online', () => refresh());
// App instalado costuma ficar aberto em segundo plano: confere de novo ao voltar e a cada meia hora (o cache de 30 min protege o limite do GitHub).
const recheck = () => { if (!document.hidden && navigator.onLine) refresh(); };
document.addEventListener('visibilitychange', recheck);
setInterval(recheck, 18e5);
