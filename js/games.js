import { unzip } from './zip.js';
// Jogos do emulador: banco próprio, fora do backup e da sincronização. Os arquivos nunca saem deste aparelho.
const NAME = 'azure-den-jogos';
let ready = null;
function db() {
  return ready ||= new Promise((ok, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('games', { keyPath: 'id' }); r.result.createObjectStore('data'); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = r.onblocked = () => { ready = null; no(new Error('Este navegador não deixou guardar jogos.')); };
  });
}
async function run(stores, mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(stores, mode), q = fn(t);
    t.oncomplete = () => ok(q?.result); t.onabort = t.onerror = () => no(t.error || new Error('Sem espaço para guardar.'));
  });
}
// Consoles que rodam nos núcleos em WebAssembly, na página isolada emu/run.html.
export const CORE = { gba: 'mgba', snes: 'snes9x', md: 'genesis_plus_gx', ps1: 'pcsx_rearmed', n64: 'mupen64plus_next' };
const MB = 1024 * 1024;
const LIMIT = { nes: 8 * MB, gb: 8 * MB, gbc: 8 * MB, gba: 32 * MB, snes: 8 * MB, md: 8 * MB, ps1: 750 * MB, n64: 64 * MB };
const TEXT = (bytes, at, size) => String.fromCharCode(...bytes.subarray(at, at + size));
// O tipo é conferido pelo conteúdo. SNES e Mega Drive têm arquivos legítimos sem assinatura fixa; neles a extensão completa a conferência.
export function kindOf(bytes, ext = '', size = bytes.length) {
  if (size > 16 && TEXT(bytes, 0, 4) === 'NES\x1a') return 'nes';
  if (size >= 0x8000 && bytes[0x104] === 0xce && bytes[0x105] === 0xed && bytes[0x106] === 0x66) return (bytes[0x143] & 0x80) ? 'gbc' : 'gb';
  if (size > 0xc0 && bytes[0xb2] === 0x96 && bytes[4] === 0x24 && bytes[5] === 0xff && bytes[6] === 0xae) return 'gba';
  // Nintendo 64: as três ordens de bytes em que o cartucho costuma ser copiado (z64, v64 e n64).
  if (size > 0x1000 && ['80371240', '37804012', '40123780'].includes([...bytes.subarray(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join(''))) return 'n64';
  if (TEXT(bytes, 0, 4) === '\0PBP') return 'ps1';
  // Disco compactado (CHD). O Den só roda CD compactado no PlayStation.
  if (TEXT(bytes, 0, 8) === 'MComprHD') return 'ps1';
  // Setor de disco: 00, dez bytes FF e 00. (Muitos jogos de Mega Drive também começam com 00 FF.)
  const sector = bytes[0] === 0 && bytes[11] === 0 && bytes.subarray(1, 11).every((v) => v === 0xff);
  if ((sector && TEXT(bytes, 16 * 2352 + 24 + 8, 11) === 'PLAYSTATION') || TEXT(bytes, 0x8008, 11) === 'PLAYSTATION') return 'ps1';
  if (TEXT(bytes, 0x100, 4) === 'SEGA' || TEXT(bytes, 0x101, 4) === 'SEGA') return sector ? null : 'md';
  if (size >= 0x8000 && size <= 8 * MB) {
    const pair = (at) => at + 3 < bytes.length && ((bytes[at] | (bytes[at + 1] << 8)) ^ (bytes[at + 2] | (bytes[at + 3] << 8))) === 0xffff;
    if (['sfc', 'smc', 'swc', 'fig'].includes(ext) || [0x7fdc, 0xffdc, 0x81dc, 0x101dc].some(pair)) return 'snes';
    if (['md', 'gen', 'smd'].includes(ext)) return 'md';
  }
  return null;
}
export const list = async () => (await run('games', 'readonly', (t) => t.objectStore('games').getAll())).sort((a, b) => (b.played || b.added) - (a.played || a.added));
const hex = async (data) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
// Devolve a lista do que entrou: um ZIP pode trazer mais de um jogo.
export async function add(file) {
  const sign = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!(sign[0] === 0x50 && sign[1] === 0x4b && sign[2] === 3 && sign[3] === 4)) return [await addOne(file)];
  if (file.size > LIMIT.ps1) throw new Error(`${file.name}: maior que 750 MB.`);
  let entries;
  try { entries = (await unzip(file)).filter((e) => !e.dir); } catch (x) { throw new Error(`${file.name}: ${x.message}`); }
  // Só o que é jogo entra; leia-me, capas e .cue ficam de fora. Faixas de áudio de CD (.bin sem assinatura) também.
  const found = [];
  for (const e of entries) {
    const name = e.path.at(-1), ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
    if (ext !== 'cue' && kindOf(new Uint8Array(await e.blob.slice(0, 0x10200).arrayBuffer()), ext, e.blob.size)) found.push(new File([e.blob], name));
  }
  if (!found.length) throw new Error(`${file.name}: não há jogo reconhecido dentro do ZIP.`);
  const out = [];
  for (const f of found) out.push(await addOne(f));
  return out;
}
async function addOne(file) {
  const ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  if (ext === 'cue') throw new Error(`${file.name}: escolha o arquivo .bin do jogo, não o .cue.`);
  if (file.size > LIMIT.ps1) throw new Error(`${file.name}: maior que 750 MB.`);
  const kind = kindOf(new Uint8Array(await file.slice(0, 0x10200).arrayBuffer()), ext, file.size);
  if (!kind) throw new Error(`${file.name}: não reconheci como jogo de um dos consoles.`);
  if (file.size > LIMIT[kind]) throw new Error(`${file.name}: grande demais para ${kind.toUpperCase()}.`);
  // Disco é grande demais para passar inteiro pela memória: identifica pelo começo, fim e tamanho, e guarda o próprio arquivo.
  const big = file.size > LIMIT.gba;
  const hash = await hex(big ? await new Blob([file.slice(0, MB), file.slice(-MB), String(file.size)]).arrayBuffer() : await file.arrayBuffer());
  const data = big ? file.slice(0, file.size) : new Uint8Array(await file.arrayBuffer());
  const name = file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 80) || 'Jogo';
  navigator.storage?.persist?.().catch(() => {});
  await run(['games', 'data'], 'readwrite', (t) => { t.objectStore('games').put({ id: hash, name, kind, ext, size: file.size, added: Date.now() }); t.objectStore('data').put(data, `${hash}:rom`); });
  return { name, kind };
}
// BIOS do PlayStation: opcional, fornecida pelo dono do aparelho; fica fora dos jogos para sobreviver à remoção deles.
export async function addBios(file) {
  if (file.size !== 512 * 1024) throw new Error('Um arquivo de BIOS do PlayStation tem exatamente 512 KB.');
  const name = file.name.toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const data = new Uint8Array(await file.arrayBuffer());
  await run('data', 'readwrite', (t) => { t.objectStore('data').put({ name: name || 'scph5501.bin', data }, 'bios:ps1'); });
}
export const bios = () => run('data', 'readonly', (t) => t.objectStore('data').get('bios:ps1'));
export const removeBios = () => run('data', 'readwrite', (t) => { t.objectStore('data').delete('bios:ps1'); });
export const read = (id, part) => run('data', 'readonly', (t) => t.objectStore('data').get(`${id}:${part}`));
export const write = (id, part, value) => run('data', 'readwrite', (t) => { t.objectStore('data').put(value, `${id}:${part}`); });
export async function played(id) {
  const g = await run('games', 'readonly', (t) => t.objectStore('games').get(id));
  if (g) await run('games', 'readwrite', (t) => { t.objectStore('games').put({ ...g, played: Date.now() }); });
}
export async function update(id, patch) {
  const g = await run('games', 'readonly', (t) => t.objectStore('games').get(id));
  if (g) await run('games', 'readwrite', (t) => { t.objectStore('games').put({ ...g, ...patch }); });
}
// Nome de arquivo vira título: sem as marcas entre parênteses e colchetes.
export function titleOf(game) {
  if (game.title) return [game.title, ''];
  const clean = game.name.replace(/\s*(\([^)]*\)|\[[^\]]*\])/g, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim() || game.name;
  const [head, ...rest] = clean.split(' - ');
  return [head, rest.join(' - ')];
}
export const remove = (id) => run(['games', 'data'], 'readwrite', (t) => { t.objectStore('games').delete(id); t.objectStore('data').delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`)); });
