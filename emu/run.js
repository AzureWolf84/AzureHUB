// Página isolada que roda os núcleos em WebAssembly (RetroArch compilado pelo projeto EmulatorJS).
// Fica fora do documento do Den para que só aqui a política de segurança permita WebAssembly.
// Fechar o jogo é remover este quadro: memória, vídeo e som vão embora junto.
'use strict';
const SYSTEMS = { gba: 'mgba', snes: 'snes9x', md: 'genesis_plus_gx', ps1: 'pcsx_rearmed' };
// Ordem dos botões no controle virtual do libretro.
const BUTTON = { b: 0, y: 1, select: 2, start: 3, up: 4, down: 5, left: 6, right: 7, a: 8, x: 9, l: 10, r: 11, l2: 12, r2: 13 };

const load = (src) => new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = src; s.onload = ok;
  s.onerror = () => no(new Error('Não consegui baixar o núcleo deste console. Na primeira vez é preciso ter internet.'));
  document.head.append(s);
});

window.emu = {
  async start({ system, ext, rom, sram, bios }) {
    const core = SYSTEMS[system];
    if (!core) throw new Error('Console não reconhecido.');
    await load(`cores/${core}.js`);
    const M = await window.EJS_Runtime({
      noInitialRun: true, canvas: document.getElementById('canvas'), parent: document.body,
      locateFile: (f) => f.endsWith('.wasm') ? `cores/${core}.wasm` : f, print: () => {}, printErr: () => {},
    });
    const mkdir = (path) => { let at = ''; for (const part of path.split('/').filter(Boolean)) { at += `/${part}`; try { M.FS.mkdir(at); } catch { /* já existe */ } } };
    for (const dir of ['/home/web_user/.config/retroarch', '/saves', '/system']) mkdir(dir);
    M.FS.writeFile('/home/web_user/.config/retroarch/retroarch.cfg', [
      'video_vsync = true', 'video_smooth = false', 'video_font_enable = false', 'menu_enable_widgets = false',
      'audio_latency = 64', 'input_joypad_driver = "null"', 'savefile_directory = "/saves"', 'system_directory = "/system"',
      'sort_savefiles_enable = "false"', 'sort_savefiles_by_content_enable = "false"', '',
    ].join('\n'));
    const file = `/jogo.${ext}`;
    M.FS.writeFile(file, rom, { canOwn: true });
    if (sram) M.FS.writeFile('/saves/jogo.srm', sram);
    if (bios) M.FS.writeFile(`/system/${bios.name}`, bios.data);
    M.callMain([file]);
    const call = (name, result, args = [], values = []) => M.cwrap(name, result, args)(...values);
    // Teclado e controle físico chegam pelo Den; o núcleo não lê o teclado por conta própria.
    call('ejs_set_keyboard_enabled', null, ['number'], [0]);
    const input = M.cwrap('simulate_input', null, ['number', 'number', 'number']);
    const audio = () => M.AL?.currentCtx?.audioCtx;
    let paused = false;
    Object.assign(this, {
      press: (key, on) => input(0, BUTTON[key], on ? 1 : 0),
      frames: () => M._get_current_frame_count(),
      // Foto da tela para a capa: copiada logo depois do desenho do núcleo, no mesmo quadro.
      shot: () => new Promise((ok) => setTimeout(() => requestAnimationFrame(() => {
        const from = document.getElementById('canvas'), to = document.createElement('canvas');
        to.width = 480; to.height = Math.max(1, Math.round(480 * from.height / from.width));
        to.getContext('2d').drawImage(from, 0, 0, to.width, to.height); ok(to);
      }), 0)),
      // A espera interna do núcleo (Asyncify) religa o laço ao acordar, mesmo pausado.
      // Por isso a pausa é reafirmada a cada chamada; retomar continua valendo uma vez só.
      pause(on) {
        if (on) M.pauseMainLoop(); else if (paused) M.resumeMainLoop();
        paused = on;
      },
      sound(on) { const a = audio(); if (a) (on ? a.resume() : a.suspend()).catch(() => {}); },
      audioState: () => audio()?.state || 'sem som',
      // Progresso gravado pelo próprio jogo (bateria do cartucho ou cartão de memória).
      sram() {
        call('cmd_savefiles', null);
        try { return M.FS.readFile('/saves/jogo.srm'); } catch { return null; }
      },
      state() {
        const [size, at, ok] = String(call('save_state_info', 'string')).split('|');
        if (ok !== '1') throw new Error('Este jogo não deixou salvar o ponto.');
        return M.HEAPU8.slice(Number(at), Number(at) + Number(size));
      },
      restore(data) {
        try { M.FS.unlink('/ponto.state'); } catch { /* ainda não existe */ }
        M.FS.writeFile('/ponto.state', data);
        call('load_state', 'number', ['string', 'number'], ['ponto.state', 0]);
      },
    });
  },
};
