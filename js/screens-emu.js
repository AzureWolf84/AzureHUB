// Tela "Emulador": acervo local e o jogo, com controles de toque, teclado e controle físico.
import * as games from './games.js';
import { load } from './emu-core.js';
import { ICONS } from './icons.js';
import { esc } from './catalog.js';

const LABEL = { nes: 'NES', gb: 'Game Boy', gbc: 'Game Boy Color' };
const KEYBOARD = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyX: 'a', KeyZ: 'b', Enter: 'start', ShiftLeft: 'select', ShiftRight: 'select' };
const PAD = { 0: 'a', 1: 'b', 2: 'b', 3: 'a', 8: 'select', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const key = (id, text, label = text) => `<button type="button" class="k k-${id}" data-key="${id}" aria-label="${label}">${text}</button>`;

export const emuScreen = {
  title: 'Emulador', icon: ICONS.jogar, size: [620, 720],
  html: () => `<div class="emu"><div class="shelf"><p>Seus jogos de NES, Game Boy e Game Boy Color. Os arquivos ficam só neste aparelho: não entram no backup nem na sincronização. O progresso salvo pelo próprio jogo é guardado sozinho; salvar em qualquer ponto existe só no NES.</p>
    <div class="row"><label class="btn file">Adicionar jogos<input type="file" accept=".nes,.gb,.gbc" multiple></label></div><ul class="roms"></ul></div>
    <div class="play" hidden><div class="screen"><canvas aria-label="Tela do jogo"></canvas></div>
    <div class="pads"><div class="dpad">${key('up', '▲', 'Cima')}${key('left', '◀', 'Esquerda')}${key('right', '▶', 'Direita')}${key('down', '▼', 'Baixo')}</div><div class="ab">${key('b', 'B')}${key('a', 'A')}</div><div class="mid">${key('select', 'Select')}${key('start', 'Start')}</div></div>
    <div class="row tools2"><button type="button" class="btn small" data-do="full">Tela cheia</button><button type="button" class="btn alt small" data-do="save">Salvar ponto</button><button type="button" class="btn alt small" data-do="load">Voltar ao ponto</button><button type="button" class="btn alt small" data-do="sound" aria-pressed="true">Som ligado</button><button type="button" class="btn alt small" data-do="exit">Sair do jogo</button></div></div>
    <p role="status" data-msg></p></div>`,
  wire(el) {
    const $ = (s) => el.querySelector(s), shelf = $('.shelf'), play = $('.play'), canvas = $('canvas'), msg = $('[data-msg]'), list = $('.roms');
    let run = null, game = null, audio = null, raf = 0, last = 0, acc = 0, gone = false, starting = false, flushAt = 0, armed = '', muted = false;
    const held = new Map(), padDown = new Set();
    const say = (text) => { msg.textContent = text; };

    async function paint() {
      const all = await games.list();
      list.innerHTML = all.length ? all.map((g) => `<li data-id="${esc(g.id)}"><div><b>${esc(g.name)}</b><small>${LABEL[g.kind]}, ${Math.ceil(g.size / 1024)} KB</small></div><button type="button" class="btn" data-do="play">Jogar</button><button type="button" class="btn alt" data-do="remove">${armed === g.id ? 'Confirmar' : 'Remover'}</button></li>`).join('')
        : '<li class="none">Nenhum jogo ainda. Toque em Adicionar jogos e escolha os arquivos no aparelho.</li>';
    }
    const visible = () => !document.hidden && el.offsetParent !== null;
    function press(name, source, on) {
      if (!run) return;
      let set = held.get(name); if (!set) held.set(name, set = new Set());
      const was = set.size > 0; on ? set.add(source) : set.delete(source);
      if (was !== set.size > 0) run.press(name, !was);
      play.querySelector(`[data-key="${name}"]`)?.classList.toggle('on', set.size > 0);
    }
    const releaseAll = () => { for (const [name, set] of held) for (const source of [...set]) press(name, source, false); padDown.clear(); };
    function gamepad() {
      for (const p of navigator.getGamepads?.() || []) {
        if (!p) continue;
        const now = new Set(Object.keys(PAD).filter((i) => p.buttons[i]?.pressed).map((i) => PAD[i]));
        if (p.axes[0] < -0.5) now.add('left'); if (p.axes[0] > 0.5) now.add('right'); if (p.axes[1] < -0.5) now.add('up'); if (p.axes[1] > 0.5) now.add('down');
        for (const k of now) if (!padDown.has(k)) { padDown.add(k); press(k, 'pad', true); }
        for (const k of [...padDown]) if (!now.has(k)) { padDown.delete(k); press(k, 'pad', false); }
        break;
      }
    }
    // Passo fixo: a velocidade do jogo não depende da taxa de atualização da tela (60, 120 ou 165 Hz).
    function loop(t) {
      if (!run) return;
      raf = requestAnimationFrame(loop);
      if (!visible()) { last = 0; releaseAll(); if (audio?.state === 'running') audio.suspend(); return; }
      if (audio?.state === 'suspended' && !muted) audio.resume();
      acc += last ? Math.min(t - last, 100) : run.step; last = t;
      gamepad();
      try { while (acc >= run.step) { run.frame(); acc -= run.step; } } catch { say('O jogo travou. Este arquivo pode não ser compatível.'); quit(); return; }
      if (t > flushAt) { flushAt = t + 2000; run.flush().catch(() => say('Sem espaço para gravar o progresso.')); }
    }
    async function quit() {
      cancelAnimationFrame(raf); releaseAll();
      if (document.fullscreenElement === play) document.exitFullscreen().catch(() => {});
      const r = run; run = null; game = null; play.hidden = true; shelf.hidden = false;
      try { await r?.stop(); } catch { say('O progresso do jogo não foi gravado.'); }
      held.clear();
    }
    async function start(id) {
      if (starting) return; starting = true; say('Abrindo…');
      try {
        game = (await games.list()).find((g) => g.id === id);
        const AC = window.AudioContext || window.webkitAudioContext;
        audio ||= AC ? new AC() : null; if (!muted) audio?.resume();
        const r = await load(game, canvas, audio);
        if (gone) { await r.stop(); return; }
        run = r; for (const b of el.querySelectorAll('[data-do=save], [data-do=load]')) b.hidden = !r.state; shelf.hidden = true; play.hidden = false; say(''); last = acc = 0;
        games.played(id); raf = requestAnimationFrame(loop);
      } catch (e) { say(e.message || 'Não consegui abrir este jogo.'); }
      finally { starting = false; }
    }

    $('input[type=file]').addEventListener('change', async (e) => {
      const files = [...e.target.files]; e.target.value = ''; const bad = []; let ok = 0;
      for (const f of files) try { await games.add(f); ok++; } catch (x) { bad.push(x.message); }
      say([ok ? `${ok} ${ok === 1 ? 'jogo adicionado' : 'jogos adicionados'}.` : '', ...bad].filter(Boolean).join(' '));
      paint();
    });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-do]'); if (!b) return;
      const what = b.dataset.do, id = b.closest('li')?.dataset.id;
      if (what === 'play') return start(id);
      if (what === 'remove') {
        if (armed !== id) { armed = id; say('Toque em Confirmar para apagar o jogo e o progresso dele deste aparelho.'); return paint(); }
        armed = ''; await games.remove(id); say('Jogo removido.'); return paint();
      }
      if (what === 'exit') { await quit(); return paint(); }
      if (what === 'full') {
        try { await (document.fullscreenElement ? document.exitFullscreen() : play.requestFullscreen()); } catch { say('Este navegador não permitiu a tela cheia.'); }
        return;
      }
      if (what === 'sound') { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Som ligado' : 'Som desligado'; muted = !on; if (audio) on ? audio.resume() : audio.suspend(); return; }
      if (!run) return;
      try {
        if (what === 'save') { await games.write(game.id, 'state', run.state()); say('Ponto salvo.'); }
        if (what === 'load') { const s = await games.read(game.id, 'state'); if (!s) return say('Ainda não há ponto salvo neste jogo.'); releaseAll(); run.restore(s); say('Voltou ao ponto salvo.'); }
      } catch { say(what === 'save' ? 'Não consegui salvar o ponto.' : 'O ponto salvo não pôde ser carregado.'); }
    });
    // Toques: cada dedo vale para a tecla que está embaixo dele, então dá para deslizar no direcional.
    const pads = $('.pads'), fingers = new Map();
    const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key]')?.dataset.key || null;
    const move = (e, k) => { const old = fingers.get(e.pointerId); if (old === k) return; if (old) press(old, e.pointerId, false); if (k) press(k, e.pointerId, true); fingers.set(e.pointerId, k); };
    const lift = (e) => { if (!fingers.has(e.pointerId)) return; move(e, null); fingers.delete(e.pointerId); };
    pads.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId); fingers.set(e.pointerId, null); move(e, under(e)); });
    pads.addEventListener('contextmenu', (e) => e.preventDefault());
    const slide = (e) => { if (fingers.has(e.pointerId)) move(e, under(e)); };
    const keys = (e) => {
      const k = KEYBOARD[e.code]; if (!k || !run || !visible() || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      e.preventDefault(); if (!e.repeat) press(k, e.code, e.type === 'keydown');
    };
    const hidden = () => { if (document.hidden && run) { releaseAll(); audio?.suspend(); run.flush().catch(() => {}); last = 0; } };
    addEventListener('pointermove', slide); addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
    addEventListener('keydown', keys); addEventListener('keyup', keys); document.addEventListener('visibilitychange', hidden);
    const full = $('[data-do=full]'); full.hidden = !document.fullscreenEnabled;
    play.addEventListener('fullscreenchange', () => { full.textContent = document.fullscreenElement === play ? 'Sair da tela cheia' : 'Tela cheia'; });
    paint().catch((e) => say(e.message));
    return () => {
      gone = true;
      removeEventListener('pointermove', slide); removeEventListener('pointerup', lift); removeEventListener('pointercancel', lift);
      removeEventListener('keydown', keys); removeEventListener('keyup', keys); document.removeEventListener('visibilitychange', hidden);
      quit().finally(() => audio?.close().catch(() => {}));
    };
  },
};
