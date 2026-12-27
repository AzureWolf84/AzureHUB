// Une os dois núcleos numa só interface: frame(), press(), flush(), stop(). Só o NES tem state()/restore():
// o núcleo de Game Boy não implementa a volta a um ponto, e nele vale o salvamento do próprio jogo.
import * as games from './games.js';

export const KEYS = ['up', 'down', 'left', 'right', 'a', 'b', 'select', 'start'];
const loading = new Map();
function script(src) {
  if (!loading.has(src)) loading.set(src, new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok;
    s.onerror = () => { loading.delete(src); s.remove(); no(new Error('Não consegui abrir o núcleo do emulador.')); };
    document.head.append(s);
  }));
  return loading.get(src);
}

async function nes(game, rom, canvas, audio) {
  await script('js/vendor/jsnes.js');
  canvas.width = 256; canvas.height = 240;
  const g = canvas.getContext('2d'), image = g.createImageData(256, 240), px = new Uint32Array(image.data.buffer);
  const RING = 1 << 14, left = new Float32Array(RING), right = new Float32Array(RING);
  let head = 0, tail = 0, ram = (await games.read(game.id, 'ram')) || null, dirty = false;
  const core = new window.jsnes.NES({
    sampleRate: audio?.sampleRate || 44100,
    onFrame: (buf) => { for (let i = 0; i < px.length; i++) px[i] = 0xff000000 | buf[i]; g.putImageData(image, 0, 0); },
    onAudioSample: (l, r) => { left[head] = l; right[head] = r; head = (head + 1) % RING; if (head === tail) tail = (tail + 1) % RING; },
    onBatteryRamWrite: (address, value) => { ram ||= new Uint8Array(0x2000); ram[address - 0x6000] = value; dirty = true; },
  });
  core.loadROM(rom);
  const putRam = () => { if (ram) for (let i = 0; i < ram.length; i++) core.cpu.mem[0x6000 + i] = ram[i]; };
  putRam();
  let node = null;
  if (audio) {
    node = audio.createScriptProcessor(1024, 0, 2);
    node.onaudioprocess = (e) => {
      const l = e.outputBuffer.getChannelData(0), r = e.outputBuffer.getChannelData(1);
      for (let i = 0; i < l.length; i++) { if (tail === head) { l[i] = r[i] = 0; } else { l[i] = left[tail]; r[i] = right[tail]; tail = (tail + 1) % RING; } }
    };
    node.connect(audio.destination);
  }
  const code = { a: 0, b: 1, select: 2, start: 3, up: 4, down: 5, left: 6, right: 7 };
  // Se a gravação falhar, o progresso continua pendente para a próxima tentativa.
  const flush = async () => { if (!dirty) return; dirty = false; try { await games.write(game.id, 'ram', ram); } catch (e) { dirty = true; throw e; } };
  return {
    step: 1000 / 60.0988,
    frame: () => core.frame(),
    press: (key, on) => core[on ? 'buttonDown' : 'buttonUp'](1, code[key]),
    state: () => JSON.stringify(core.toJSON()),
    // Voltar ao ponto também volta a memória do cartucho: o que será gravado tem de acompanhar.
    restore: (s) => { core.fromJSON(JSON.parse(s)); if (ram) { for (let i = 0; i < ram.length; i++) ram[i] = core.cpu.mem[0x6000 + i]; dirty = true; } },
    flush,
    stop: async () => { node?.disconnect(); await flush(); },
  };
}

async function gameboy(game, rom, canvas, audio) {
  await script('js/vendor/gbc.js');
  const lib = window['jsgbc-core'];
  // Memória rápida para o núcleo; o que ele gravar vai para o banco de jogos (o padrão dele usaria localStorage).
  const mem = new Map(), pending = new Map();
  for (const part of ['ram', 'rtc']) { const v = await games.read(game.id, part); if (v) mem.set(part, v); }
  const storage = new lib.MemoryStorage();
  storage.get = (key) => mem.get(key.split('-')[0]);
  storage.set = (key, value) => { const part = key.split('-')[0]; if (value) { mem.set(part, value); pending.set(part, value); } };
  canvas.width = 160; canvas.height = 144;
  const core = new lib.GameBoy({ lcd: { canvas }, audio: audio ? { context: audio } : {} });
  core.setStorage(storage);
  core.insertCartridge(rom.slice().buffer);
  core.start(core.cartridge);
  core.stopEmulator = 1; core.isOn = true;
  const action = { up: 'Up', down: 'Down', left: 'Left', right: 'Right', a: 'A', b: 'B', select: 'Select', start: 'Start' };
  const flush = async () => { for (const [part, value] of pending) { await games.write(game.id, part, value); if (pending.get(part) === value) pending.delete(part); } };
  return {
    step: 8,
    frame: () => core.run(),
    press: (key, on) => core[on ? 'actionDown' : 'actionUp'](action[key]),
    flush,
    stop: async () => { core.autoSave(); core.isOn = false; core.audioDevice.audioNode?.disconnect(); core.audioDevice.gainNode?.disconnect(); await new Promise((ok) => setTimeout(ok, 0)); await flush(); },
  };
}

export async function load(game, canvas, audio) {
  const rom = await games.read(game.id, 'rom');
  if (!rom) throw new Error('O arquivo deste jogo não está mais no aparelho. Adicione de novo.');
  return game.kind === 'nes' ? nes(game, rom, canvas, audio) : gameboy(game, rom, canvas, audio);
}
