// ZIP sem biblioteca: compactar e extrair no próprio aparelho, com o compressor do navegador.
import { cleanName } from './files.js';
export const LIMITS = { entries: 2000, total: 1e9, file: 500e6 };
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(bytes, seed = 0) { let c = ~seed >>> 0; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
const TYPES = { txt: 'text/plain', md: 'text/plain', csv: 'text/csv', json: 'application/json', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm' };
const enc = new TextEncoder();

// Lê aos pedaços: confere o CRC e para na hora se passar do tamanho declarado (bomba de compressão).
async function drain(stream, max, keep) {
  const reader = stream.getReader(), parts = []; let size = 0, crc = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw new Error('O pacote declara um tamanho menor que o real. Extração cancelada.'); }
    crc = crc32(value, crc); if (keep) parts.push(value);
  }
  return { size, crc, parts };
}
const word = (...v) => { const out = []; for (const [n, len] of v) for (let i = 0; i < len; i++) out.push(Math.floor(n / 256 ** i) & 255); return new Uint8Array(out); };
function stamp(t) { const d = new Date(t); return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), (Math.max(d.getFullYear() - 1980, 0) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]; }

// entries: [{ path: 'pasta/a.txt', blob, at }] ou { path: 'pasta/', dir: true }
export async function zip(entries) {
  if (entries.length > LIMITS.entries) throw new Error(`Passa de ${LIMITS.entries} itens.`);
  if (entries.reduce((s, e) => s + (e.blob?.size || 0), 0) > LIMITS.total) throw new Error('Passa de 1 GB. Compacte em partes.');
  const body = [], central = []; let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.path), [time, date] = stamp(e.at || Date.now());
    let data = e.blob || new Blob([]), method = 0, crc = 0;
    if (!e.dir && data.size) {
      ({ crc } = await drain(data.stream(), Infinity, false));
      const packed = await new Response(data.stream().pipeThrough(new CompressionStream('deflate-raw'))).blob();
      if (packed.size < data.size) { data = packed; method = 8; }
    }
    const size = e.dir ? 0 : e.blob.size;
    const facts = [[20, 2], [0x800, 2], [method, 2], [time, 2], [date, 2], [crc, 4], [data.size, 4], [size, 4], [name.length, 2], [0, 2]];
    const head = [word([0x04034b50, 4], ...facts), name];
    body.push(...head, data);
    central.push(word([0x02014b50, 4], [20, 2], ...facts, [0, 2], [0, 2], [0, 2], [e.dir ? 16 : 0, 4], [offset, 4]), name);
    offset += head[0].length + name.length + data.size;
  }
  const dirSize = central.reduce((s, x) => s + x.length, 0);
  return new Blob([...body, ...central, word([0x06054b50, 4], [0, 4], [entries.length, 2], [entries.length, 2], [dirSize, 4], [offset, 4], [0, 2])], { type: 'application/zip' });
}

export async function unzip(blob) {
  const bad = () => new Error('Este arquivo não é um ZIP válido ou está incompleto.');
  const tail = new DataView(await blob.slice(Math.max(0, blob.size - 65557)).arrayBuffer());
  let end = -1; for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw bad();
  const count = tail.getUint16(end + 10, true), dirSize = tail.getUint32(end + 12, true), dirAt = tail.getUint32(end + 16, true);
  if (count === 0xffff || dirAt === 0xffffffff) throw new Error('ZIP64 (pacote gigante) não é aceito.');
  if (count > LIMITS.entries) throw new Error(`O pacote tem mais de ${LIMITS.entries} itens.`);
  const buf = await blob.slice(dirAt, dirAt + dirSize).arrayBuffer(), dir = new DataView(buf), out = [];
  let p = 0, total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw bad();
    const flags = dir.getUint16(p + 8, true), method = dir.getUint16(p + 10, true), crc = dir.getUint32(p + 16, true), packed = dir.getUint32(p + 20, true), size = dir.getUint32(p + 24, true);
    const len = dir.getUint16(p + 28, true), skip = dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true), at = dir.getUint32(p + 42, true);
    const raw = new Uint8Array(buf, p + 46, len);
    let name; try { name = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { name = new TextDecoder('windows-1252').decode(raw); }
    p += 46 + len + skip;
    if (flags & 1) throw new Error('ZIP com senha não é aceito.');
    if (method !== 0 && method !== 8) throw new Error('Este ZIP usa uma compressão que o navegador não abre.');
    // Nada de sair da pasta de destino: "..", barras iniciais e nomes vazios são descartados.
    const path = name.split(/[\\/]+/).filter((x) => x && x !== '.' && x !== '..').map(cleanName).filter(Boolean);
    if (!path.length) continue;
    const isDir = /[\\/]$/.test(name);
    if (size > LIMITS.file) throw new Error(`"${path.at(-1)}" passa de 500 MB.`);
    total += size; if (total > LIMITS.total) throw new Error('O conteúdo passa de 1 GB.');
    out.push({ path, dir: isDir, crc, packed, size, method, at });
  }
  const free = await navigator.storage?.estimate?.().catch(() => null);
  if (free?.quota && total > free.quota - free.usage) throw new Error('Falta espaço neste aparelho para extrair.');
  for (const e of out) {
    if (e.dir) continue;
    const head = new DataView(await blob.slice(e.at, e.at + 30).arrayBuffer());
    if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw bad();
    const from = e.at + 30 + head.getUint16(26, true) + head.getUint16(28, true), data = blob.slice(from, from + e.packed);
    let got;
    try { got = await drain(e.method === 8 ? data.stream().pipeThrough(new DecompressionStream('deflate-raw')) : data.stream(), e.size, true); }
    catch (x) { throw x instanceof TypeError ? bad() : x; }
    if (got.size !== e.size || got.crc !== e.crc) throw new Error(`"${e.path.at(-1)}" veio corrompido.`);
    e.blob = new Blob(got.parts, { type: TYPES[e.path.at(-1).split('.').pop().toLowerCase()] || '' });
  }
  return out;
}
