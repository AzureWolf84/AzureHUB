import { BASE } from './data.js';
import * as db from './db.js';
import { get, set } from './prefs.js';

export const CATEGORIES = ['Trabalho', 'Família', 'Pessoal', 'Jogos'];
export const SOURCES = ['GitHub', 'Claude', 'Lovable', 'ChatGPT', 'Gemini', 'Copilot', 'Outro'];
export const MAX_FAVS = 24;
const DEFAULT_FAVS = ['ponto', 'trabalhos', 'tarefas', 'prosperity', 'garagem', 'garagem-safe', 'scanner', 'dobras', 'dcisps', 'gestacao'].map((s) => BASE.find((b) => b.slug === s).id);

// Os apps do GitHub Pages ficam no mesmo endereço do Den; em outro lugar (prévia), só abrem em nova aba.
const h = location.hostname;
export const SITE = h.endsWith('.github.io') || h === 'localhost' || h === '127.0.0.1' ? location.origin : 'https://azurewolf84.github.io';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slugify = (s) => plain(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'projeto';
export function safeUrl(v) { try { const u = new URL(String(v).trim()); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; } }
// Sites publicados pelo Lovable abrem dentro do Den, como os apps daqui. O endereço de prévia pede login do editor e fica de fora.
export function isHosted(u) { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname.endsWith('.lovable.app') && !x.hostname.startsWith('id-preview--'); } catch { return false; } }
const IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

// Porta única de entrada para dados digitados ou importados.
export function cleanItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = text(raw.id, 120); if (!/^(gh|meu):[\w.-]+$/.test(id)) return null;
  const out = { id };
  if ('name' in raw) out.name = text(raw.name, 60);
  if ('short' in raw) out.short = text(raw.short, 16);
  if ('about' in raw) out.about = text(raw.about, 140);
  if (Array.isArray(raw.use)) out.use = raw.use.map((u) => text(u, 240)).filter(Boolean).slice(0, 8);
  if (CATEGORIES.includes(raw.category)) out.category = raw.category;
  if (SOURCES.includes(raw.source)) out.source = raw.source;
  for (const k of ['url', 'testUrl']) if (k in raw) out[k] = raw[k] ? safeUrl(raw[k]) : '';
  for (const k of ['icon', 'image']) if (typeof raw[k] === 'string' && raw[k].length < 900000 && (raw[k] === '' || IMG.test(raw[k]))) out[k] = raw[k];
  for (const k of ['locked', 'hidden', 'seen', 'guarded']) if (typeof raw[k] === 'boolean') out[k] = raw[k];
  if (typeof raw.updated === 'string' && !Number.isNaN(Date.parse(raw.updated))) out.updated = raw.updated.slice(0, 30);
  if (Array.isArray(raw.pending)) out.pending = raw.pending.filter((p) => p && text(p.text, 200)).slice(0, 50).map((p, i) => ({ id: text(p.id, 40) || `p${i}`, text: text(p.text, 200), done: p.done === true }));
  if (id.startsWith('meu:') && !out.name) return null;
  return out;
}

let own = new Map(), cache = new Map(), list = [], bySlug = new Map();
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const cached = (id) => cache.get(id);

// Une catálogo de partida, repositórios detectados e o que é seu. O que você editou sempre vence.
export function merge(base, detected, mine, live, priv = []) {
  const out = [], used = new Set();
  const place = (u) => { try { const x = new URL(u); return (x.origin + x.pathname).replace(/\/+$/, ''); } catch { return ''; } };
  // Quem já tinha importado um app que agora vem incluso não o vê duas vezes: o que ajustou passa para o incluso.
  const home = new Map(base.filter((b) => !b.repo && b.url).map((b) => [place(b.url), b.id])), twin = new Map();
  for (const [id, o] of mine) if (id.startsWith('meu:') && home.has(place(o.url))) twin.set(home.get(place(o.url)), o);
  const merged = new Set([...twin.values()].map((o) => o.id));
  const add = (b) => {
    const { id: _, ...kept } = twin.get(b.id) || {};
    const o = { ...kept, ...(mine.get(b.id) || {}) }, l = live.get(`live:${b.id}`) || {}, it = { pending: [], use: [], history: [], ...b };
    for (const k of ['version', 'updated', 'history']) if (l[k] && l[k].length) it[k] = l[k];
    Object.assign(it, o);
    let s = it.slug || slugify(it.name), n = 2; const root = s;
    while (used.has(s)) s = `${root}-${n++}`;
    used.add(s); it.slug = s; it.short = it.short || it.name; it.category = it.category || 'Pessoal';
    if (it.repo || it.path) it.url = `${SITE}/${it.path || `${it.repo}/`}`;
    it.mode = !it.url ? 'note' : it.repo || it.path || isHosted(it.url) ? 'app' : 'link';
    it.mine = it.id.startsWith('meu:');
    out.push(it);
  };
  const known = new Set(base.map((b) => b.id));
  base.forEach(add);
  detected.filter((d) => !known.has(d.id)).forEach((d) => add({ ...d, detected: true }));
  // Privados detectados: o que já foi cadastrado à mão com o mesmo endereço não repete.
  const taken = new Set([...base, ...mine.values()].map((i) => place(i.url)).filter(Boolean));
  priv.filter((d) => !known.has(d.id) && !detected.some((x) => x.id === d.id) && (mine.has(d.id) || !taken.has(place(d.url)))).forEach((d) => add({ ...d, detected: true }));
  for (const [id, o] of mine) if (id.startsWith('meu:') && !merged.has(id)) add(o);
  return out;
}
function rebuild() {
  list = merge(BASE, cache.get('detected')?.list || [], own, cache, cache.get('private')?.list || []);
  bySlug = new Map(list.map((i) => [i.slug, i]));
  for (const fn of listeners) fn();
}
export async function load() {
  try {
    const [items, c] = await Promise.all([db.all('items'), db.all('cache')]);
    own = new Map(items.map(cleanItem).filter(Boolean).map((i) => [i.id, i])); cache = new Map(c.map((r) => [r.id, r]));
  } catch { own = new Map(); cache = new Map(); }
  rebuild();
}
export const items = () => list.filter((i) => !i.hidden);
export const hiddenItems = () => list.filter((i) => i.hidden);
export const bySlugOf = (s) => bySlug.get(s);
export const byId = (id) => list.find((i) => i.id === id);
export async function saveCache(...rows) { for (const r of rows) cache.set(r.id, r); rebuild(); try { await db.put('cache', ...rows); } catch { /* dado recuperável do GitHub */ } }

export async function saveItem(id, patch) {
  const next = cleanItem({ ...(own.get(id) || {}), ...patch, id });
  if (!next) throw new Error('Dados incompletos');
  await db.put('items', next); own.set(id, next); rebuild();
  return byId(id);
}
export const newId = (name) => `meu:${slugify(name)}-${Date.now().toString(36)}`;
export async function removeItem(id) { const old = own.get(id); await db.del('items', id); own.delete(id); rebuild(); return old; }

/* Para a conta: o que é seu neste aparelho, e a troca pelo que veio dela. */
export const ownItems = () => [...own.values()];
export async function replaceItem(id, value) {
  if (value === null) { if (own.has(id)) await removeItem(id); return; }
  const old = own.get(id) || {}, next = cleanItem({ icon: old.icon, image: old.image, ...value, id });
  if (!next) return;
  for (const k of ['icon', 'image']) if (next[k] === undefined) delete next[k];
  if (JSON.stringify(next) === JSON.stringify(own.get(id))) return;
  await db.put('items', next); own.set(id, next); rebuild();
}

/* Favoritos */
export const favIds = () => get('favs');
export const favs = () => (get('favs') || DEFAULT_FAVS).map(byId).filter((i) => i && !i.hidden);
export const isFav = (id) => (get('favs') || DEFAULT_FAVS).includes(id);
export function setFavs(ids) { if (JSON.stringify(ids) === JSON.stringify(get('favs'))) return true; const ok = set('favs', ids.slice(0, MAX_FAVS)); for (const fn of listeners) fn(); return ok; }
export function toggleFav(id) {
  const now = favs().map((i) => i.id);
  if (now.includes(id)) { setFavs(now.filter((x) => x !== id)); return 'off'; }
  if (now.length >= MAX_FAVS) return 'full';
  setFavs([...now, id]); return 'on';
}
export function moveFav(id, step) {
  const now = favs().map((i) => i.id), a = now.indexOf(id), b = a + step;
  if (a < 0 || b < 0 || b >= now.length) return;
  [now[a], now[b]] = [now[b], now[a]]; setFavs(now);
}

/* Busca: todas as palavras precisam aparecer; nome vale mais que descrição. */
export function search(query, from = items()) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return from;
  return from.map((i) => {
    const name = plain(`${i.name} ${i.short}`), rest = plain([i.about, i.category, i.source, i.repo, ...i.use].join(' '));
    let score = 0;
    for (const w of words) { const s = name.startsWith(w) ? 4 : name.includes(` ${w}`) ? 3 : name.includes(w) ? 2 : rest.includes(w) ? 1 : 0; if (!s) return null; score += s; }
    return { i, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.i.name.localeCompare(b.i.name, 'pt-BR')).map((r) => r.i);
}

/* Arquivo do catálogo pessoal */
export const exportFile = () => JSON.stringify({ formato: 'azure-den-catalogo', versao: 1, geradoEm: new Date().toISOString(), itens: [...own.values()] }, null, 1);
export async function importFile(source) {
  let data; try { data = JSON.parse(source); } catch { throw new Error('O arquivo não é um JSON válido.'); }
  if (data?.formato !== 'azure-den-catalogo' || !Array.isArray(data.itens)) throw new Error('Este arquivo não é um catálogo do Azure Den.');
  if (data.versao !== 1) throw new Error('O arquivo é de uma versão mais nova do Azure Den. Atualize o app antes.');
  const rows = data.itens.slice(0, 500).map(cleanItem).filter(Boolean), skipped = data.itens.length - rows.length;
  const merged = rows.map((r) => {
    const o = own.get(r.id); if (!o) return r;
    const seen = new Set((o.pending || []).map((p) => p.text));
    return { ...o, ...r, pending: [...(o.pending || []), ...(r.pending || []).filter((p) => !seen.has(p.text))] };
  });
  const added = rows.filter((r) => !own.has(r.id)).length;
  if (merged.length) await db.put('items', ...merged);
  for (const m of merged) own.set(m.id, m);
  rebuild();
  return { added, updated: merged.length - added, skipped };
}
