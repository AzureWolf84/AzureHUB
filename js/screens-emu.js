// Tela "Emulador": acervo local e o jogo, com controles de toque, teclado e controle físico.
import * as games from './games.js';
import { load } from './emu-core.js';
import { SYSTEM, BUZZ, padsHtml, touchPads } from './emu-pads.js';
import { ICONS } from './icons.js';
import { paintShelf, options, saveCover } from './emu-shelf.js';
import { accountSheet } from './screens-ra.js';

const KEYBOARD = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyX: 'a', KeyZ: 'b', KeyS: 'x', KeyA: 'y', KeyQ: 'l', KeyW: 'r', KeyE: 'l2', KeyR: 'r2', Enter: 'start', ShiftLeft: 'select', ShiftRight: 'select' };
// Nintendo 64 no teclado: E é o Z e I, J, K, L são os quatro botões C.
const N64KEYS = { ...KEYBOARD, KeyE: 'z', KeyI: 'cu', KeyK: 'cd', KeyJ: 'cl', KeyL: 'cr' };
// Controle físico (disposição padrão do navegador): 0 baixo, 1 direita, 2 esquerda, 3 cima, 4-7 ombros.
const MOVE = { 8: 'select', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const SIMPLE = { ...MOVE, 0: 'a', 1: 'b', 2: 'b', 3: 'a', 4: 'l', 5: 'r' };
const DIAMOND = { ...MOVE, 0: 'b', 1: 'a', 2: 'y', 3: 'x', 4: 'l', 5: 'r', 6: 'l2', 7: 'r2' };
// No N64 o controle físico: A e B embaixo e à esquerda, Z nos gatilhos, analógico direito nos botões C.
const N64PAD = { ...MOVE, 0: 'a', 2: 'b', 4: 'l', 5: 'r', 6: 'z', 7: 'z' };
const PAD = { n64: N64PAD, snes: DIAMOND, ps1: DIAMOND, md: { ...MOVE, 0: 'b', 1: 'a', 2: 'y', 3: 'x', 4: 'l', 5: 'r' } };
const prefs = {
  get: (k, fallback) => { try { return localStorage.getItem(`azure-den-emu-${k}`) || fallback; } catch { return fallback; } },
  set: (k, v) => { try { localStorage.setItem(`azure-den-emu-${k}`, v); } catch { /* vale só nesta vez */ } },
};

export const emuScreen = {
  title: 'Emulador', icon: ICONS.jogar, size: [620, 720],
  html: () => `<div class="emu"><div class="shelf">
    <div class="row shelfbar"><label class="btn file">Adicionar jogos<input type="file" data-roms accept=".nes,.gb,.gbc,.gba,.sfc,.smc,.md,.gen,.smd,.bin,.img,.iso,.pbp,.chd,.z64,.n64,.v64,.zip" multiple></label><button type="button" class="btn alt" data-do="trophies">Conquistas</button></div><ul class="roms"></ul>
    <details class="bios"><summary>Como funciona</summary><p>NES, Game Boy, Game Boy Color, Game Boy Advance, Super Nintendo, Mega Drive, PlayStation e Nintendo 64 (experimental: parte dos jogos fica lenta, com falhas de imagem ou não abre; ROMs .z64, .n64 ou .v64 de até 64 MB). Os arquivos ficam só neste aparelho: não entram no backup nem na sincronização. O progresso salvo pelo próprio jogo é guardado sozinho; salvar em qualquer ponto não existe em Game Boy e Game Boy Color. Na primeira vez de cada console novo é preciso internet. A capa é uma foto da sua própria partida. Jogos em .zip são abertos aqui mesmo. “Conquistas” consulta o RetroAchievements (precisa de internet e da sua Web API Key); jogar no Den não desbloqueia conquistas.</p></details>
    <details class="bios"><summary>BIOS do PlayStation (opcional)</summary><p>O PlayStation roda sem BIOS, mas alguns jogos falham. Se você extraiu a BIOS do seu próprio console, adicione o arquivo de 512 KB.</p><div class="row"><label class="btn alt file">Adicionar BIOS<input type="file" data-bios accept=".bin"></label><button type="button" class="btn alt" data-do="nobios" hidden>Remover BIOS</button></div></details></div>
    <div class="play" hidden><div class="screen"><canvas aria-label="Tela do jogo"></canvas></div>
    <div class="pads"></div><p class="flash" aria-hidden="true"></p><button type="button" class="menubtn" data-do="menu" aria-expanded="false">Menu</button>
    <div class="row tools2"><button type="button" class="btn small" data-do="resume">Continuar jogando</button><button type="button" class="btn alt small" data-do="full">Tela cheia</button><button type="button" class="btn alt small" data-do="save">Salvar ponto</button><button type="button" class="btn alt small" data-do="load">Voltar ao ponto</button><button type="button" class="btn alt small" data-do="sound" aria-pressed="true">Som ligado</button><button type="button" class="btn alt small" data-do="buzz"></button><button type="button" class="btn alt small" data-do="pads" hidden></button><button type="button" class="btn alt small" data-do="exit">Sair do jogo</button></div></div>
    <p role="status" data-msg></p></div>`,
  wire(el) {
    const $ = (s) => el.querySelector(s), shelf = $('.shelf'), play = $('.play'), canvas = $('canvas'), screen = $('.screen'), pads = $('.pads'), msg = $('[data-msg]'), list = $('.roms');
    let run = null, game = null, audio = null, raf = 0, last = 0, acc = 0, gone = false, starting = false, menu = false, coverAt = 0, session = 0, flushAt = 0, muted = false, pad = false, stuck = 0, seen = -1;
    let buzzLevel = Math.max(0, BUZZ.findIndex((b) => b[0] === prefs.get('buzz', 'low'))), always = prefs.get('pads', 'auto') === 'always';
    const held = new Map(), padDown = new Set();
    // Em tela cheia a linha de avisos fica fora da vista: o mesmo texto aparece sobre o jogo por 2,5 s.
    let flashTimer = 0;
    const say = (text) => {
      msg.textContent = text;
      const f = $('.flash'); f.textContent = text; clearTimeout(flashTimer); flashTimer = setTimeout(() => { f.textContent = ''; }, 2500);
    };

    async function paint() {
      $('[data-do=nobios]').hidden = !(await games.bios());
      await paintShelf(list);
    }
    function showMenu(on) {
      menu = on; play.classList.toggle('paused', on); $('[data-do=menu]').setAttribute('aria-expanded', String(on));
      if (on) { releaseAll(); saveCover(game, run).catch(() => {}); }
    }
    const visible = () => !document.hidden && el.offsetParent !== null;
    function press(name, source, on) {
      if (!run) return;
      let set = held.get(name); if (!set) held.set(name, set = new Set());
      const was = set.size > 0; on ? set.add(source) : set.delete(source);
      if (was !== set.size > 0) run.press(name, !was);
      play.querySelector(`[data-key="${name}"], [data-dir="${name}"]`)?.classList.toggle('on', set.size > 0);
    }
    const releaseAll = () => { touch.release(); for (const [name, set] of held) for (const source of [...set]) press(name, source, false); padDown.clear(); };
    const buzz = () => { const ms = BUZZ[buzzLevel][2]; if (ms) navigator.vibrate?.(ms); };
    const touch = touchPads(pads, press, buzz, (x, y) => run?.stick?.(x, y));
    let tilted = '';
    // Com um controle conectado os botões da tela saem de cena; a pessoa pode pedir para mantê-los.
    function showPads() {
      const hide = pad && !always;
      if (pads.hidden !== hide) { if (hide) releaseAll(); pads.hidden = hide; play.classList.toggle('nopads', hide); }
      const b = $('[data-do=pads]'); b.hidden = !pad; b.textContent = always ? 'Ocultar botões com controle' : 'Mostrar botões na tela';
      $('[data-do=buzz]').textContent = BUZZ[buzzLevel][1]; $('[data-do=buzz]').hidden = !navigator.vibrate || hide;
    }
    const connected = () => [...(navigator.getGamepads?.() || [])].some((p) => p?.connected);
    const padChange = () => { const now = connected(); if (now !== pad) { pad = now; if (!now) releaseAll(); showPads(); } };
    function gamepad() {
      padChange();
      for (const p of navigator.getGamepads?.() || []) {
        if (!p?.connected) continue;
        const map = PAD[game?.kind] || SIMPLE;
        const now = new Set(Object.keys(map).filter((i) => p.buttons[i]?.pressed).map((i) => map[i]));
        if (game?.kind === 'n64') {
          // Analógico esquerdo proporcional (só quando muda, para não apagar o manche da tela).
          const [x, y] = [p.axes[0], p.axes[1]].map((v) => (Math.abs(v) < 0.12 ? 0 : Math.round(v * 50) / 50));
          if (`${x} ${y}` !== tilted) { tilted = `${x} ${y}`; run.stick(x, y); }
          if (p.axes[2] < -0.5) now.add('cl'); if (p.axes[2] > 0.5) now.add('cr'); if (p.axes[3] < -0.5) now.add('cu'); if (p.axes[3] > 0.5) now.add('cd');
        } else {
          if (p.axes[0] < -0.5) now.add('left'); if (p.axes[0] > 0.5) now.add('right'); if (p.axes[1] < -0.5) now.add('up'); if (p.axes[1] > 0.5) now.add('down');
        }
        for (const k of now) if (!padDown.has(k)) { padDown.add(k); press(k, 'pad', true); }
        for (const k of [...padDown]) if (!now.has(k)) { padDown.delete(k); press(k, 'pad', false); }
        break;
      }
    }
    // Passo fixo: a velocidade do jogo não depende da taxa de atualização da tela (60, 120 ou 165 Hz).
    function loop(t) {
      if (!run) return;
      raf = requestAnimationFrame(loop);
      if (!visible() || menu) { last = 0; releaseAll(); if (run.pause) run.pause(true); else if (audio?.state === 'running') audio.suspend(); return; }
      if (run.pause) run.pause(false); else if (audio?.state === 'suspended' && !muted) audio.resume();
      gamepad();
      if (run.frame) {
        acc += last ? Math.min(t - last, 100) : run.step; last = t;
        try { while (acc >= run.step) { run.frame(); acc -= run.step; } } catch { say('O jogo travou. Este arquivo pode não ser compatível.'); quit(); return; }
      } else if (t > stuck) {
        // O núcleo isolado anda sozinho: se não avançar nenhum quadro em 8 segundos, avisa.
        const n = run.frames(); if (n === seen) say('O jogo parou de responder. Este arquivo pode não ser compatível.'); seen = n; stuck = t + 8000;
      }
      if (t > coverAt) { coverAt = t + 45000; saveCover(game, run).catch(() => {}); }
      if (t > flushAt) { flushAt = t + 2000; run.flush().catch(() => say('Sem espaço para gravar o progresso.')); }
    }
    async function quit() {
      session++; cancelAnimationFrame(raf); releaseAll();
      // A foto precisa do núcleo andando; com o menu aberto ela já foi tirada.
      if (run && !menu) await Promise.race([saveCover(game, run).catch(() => {}), new Promise((ok) => setTimeout(ok, 800))]);
      showMenu(false);
      if (document.fullscreenElement === play) document.exitFullscreen().catch(() => {});
      const r = run; run = null; game = null; play.hidden = true; shelf.hidden = false;
      try { await r?.stop(); } catch { say('O progresso do jogo não foi gravado.'); }
      held.clear();
    }
    async function start(id) {
      if (starting) return; starting = true; say('Abrindo…');
      showMenu(false);
      // No toque, o jogo já abre ocupando a tela. Tem de ser pedido aqui, ainda dentro do toque.
      if (matchMedia('(pointer: coarse)').matches && document.fullscreenEnabled) { shelf.hidden = true; play.hidden = false; play.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); }
      try {
        game = (await games.list()).find((g) => g.id === id);
        const AC = window.AudioContext || window.webkitAudioContext;
        const own = !(game.kind in games.CORE);
        if (own) { audio ||= AC ? new AC() : null; if (!muted) audio?.resume(); }
        pads.innerHTML = padsHtml(game.kind); play.dataset.system = game.kind;
        screen.style.setProperty('--ratio', SYSTEM[game.kind].ratio);
        canvas.hidden = !own;
        // O quadro do núcleo precisa estar visível para medir a tela ao abrir.
        if (!own) { say('Carregando o console…'); shelf.hidden = true; play.hidden = false; }
        const mine = session, r = await load(game, canvas, audio, screen);
        // A pessoa saiu enquanto o console ainda carregava.
        if (gone || mine !== session) { await r.stop(); return; }
        run = r; for (const b of el.querySelectorAll('[data-do=save], [data-do=load]')) b.hidden = !r.state; shelf.hidden = true; play.hidden = false; say(''); last = acc = 0;
        if (muted) r.sound?.(false);
        pad = connected(); showPads(); seen = -1; stuck = performance.now() + 8000;
        games.played(id); coverAt = performance.now() + 15000; raf = requestAnimationFrame(loop);
      } catch (e) { if (document.fullscreenElement === play) document.exitFullscreen().catch(() => {}); play.hidden = true; shelf.hidden = false; say(e.message || 'Não consegui abrir este jogo.'); }
      finally { starting = false; }
    }

    // Baixa já o núcleo do console recém-adicionado, para o jogo abrir depois sem internet.
    const warm = (kind) => { const core = games.CORE[kind]; if (core) for (const e of ['js', 'wasm']) fetch(`emu/cores/${core}.${e}`).then((r) => r.arrayBuffer()).catch(() => {}); };
    $('[data-bios]').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { await games.addBios(f); say('BIOS guardada neste aparelho.'); } catch (x) { say(x.message); }
      paint();
    });
    $('[data-roms]').addEventListener('change', async (e) => {
      const files = [...e.target.files]; e.target.value = ''; const bad = []; let ok = 0;
      if (files.length) say('Guardando no aparelho…');
      for (const f of files) try { for (const g of await games.add(f)) { warm(g.kind); ok++; } } catch (x) { bad.push(x.message); }
      say([ok ? `${ok} ${ok === 1 ? 'jogo adicionado' : 'jogos adicionados'}.` : '', ...bad].filter(Boolean).join(' '));
      paint();
    });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-do]'); if (!b) return;
      const what = b.dataset.do, id = b.closest('li')?.dataset.id;
      if (what === 'play') return start(id);
      if (what === 'options') return options(id, paint, say);
      if (what === 'trophies') return accountSheet();
      if (what === 'menu') return showMenu(!menu);
      if (what === 'resume') return showMenu(false);
      if (what === 'exit') { await quit(); return paint(); }
      if (what === 'full') {
        try { await (document.fullscreenElement ? document.exitFullscreen() : play.requestFullscreen()); } catch { say('Este navegador não permitiu a tela cheia.'); }
        return;
      }
      if (what === 'nobios') { await games.removeBios(); say('BIOS removida.'); return paint(); }
      if (what === 'sound') { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Som ligado' : 'Som desligado'; muted = !on; if (run?.sound) run.sound(on); else if (audio) on ? audio.resume() : audio.suspend(); return; }
      if (what === 'buzz') { buzzLevel = (buzzLevel + 1) % BUZZ.length; prefs.set('buzz', BUZZ[buzzLevel][0]); showPads(); buzz(); return; }
      if (what === 'pads') { always = !always; prefs.set('pads', always ? 'always' : 'auto'); showPads(); return; }
      if (!run) return;
      try {
        if (what === 'save') { await games.write(game.id, 'state', run.state()); say('Ponto salvo.'); showMenu(false); }
        if (what === 'load') { const s = await games.read(game.id, 'state'); if (!s) return say('Ainda não há ponto salvo neste jogo.'); releaseAll(); run.restore(s); say('Voltou ao ponto salvo.'); showMenu(false); }
      } catch { say(what === 'save' ? 'Não consegui salvar o ponto.' : 'O ponto salvo não pôde ser carregado.'); }
    });
    const keys = (e) => {
      const k = (game?.kind === 'n64' ? N64KEYS : KEYBOARD)[e.code]; if (!k || !run || !visible() || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      e.preventDefault(); if (!e.repeat) press(k, e.code, e.type === 'keydown');
    };
    const hidden = () => { if (document.hidden && run) { releaseAll(); run.pause?.(true); audio?.suspend(); run.flush().catch(() => {}); last = 0; } };
    addEventListener('gamepadconnected', padChange); addEventListener('gamepaddisconnected', padChange);
    addEventListener('keydown', keys); addEventListener('keyup', keys); document.addEventListener('visibilitychange', hidden);
    const full = $('[data-do=full]'); full.hidden = !document.fullscreenEnabled;
    play.addEventListener('fullscreenchange', () => { full.textContent = document.fullscreenElement === play ? 'Sair da tela cheia' : 'Tela cheia'; });
    paint().catch((e) => say(e.message));
    return () => {
      gone = true;
      touch.off(); removeEventListener('gamepadconnected', padChange); removeEventListener('gamepaddisconnected', padChange);
      removeEventListener('keydown', keys); removeEventListener('keyup', keys); document.removeEventListener('visibilitychange', hidden);
      quit().finally(() => audio?.close().catch(() => {}));
    };
  },
};
