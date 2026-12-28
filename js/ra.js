// RetroAchievements, somente consulta. Usuário e Web API Key ficam neste aparelho (banco dos jogos: fora do backup
// e da sincronização) e só vão para o próprio retroachievements.org. Jogar no Den não desbloqueia conquistas.
import * as games from './games.js';
import { md5 } from './md5.js';

export const API = 'https://retroachievements.org/API/';
export const MEDIA = 'https://media.retroachievements.org';
export const CONSOLE = { md: 1, n64: 2, snes: 3, gb: 4, gba: 5, gbc: 6, nes: 7, ps1: 12 };
const WEEK = 7 * 864e5;

export const account = () => games.read('ra', 'account');
export async function forget() { await games.write('ra', 'account', null); await games.write('ra', 'cache', null); }

async function ask(page, params, who) {
  let res;
  try { res = await fetch(`${API}${page}.php?${new URLSearchParams({ ...params, y: who.key })}`, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); }
  catch { throw new Error('Não consegui falar com o RetroAchievements. Confira a internet.'); }
  if (res.status === 401 || res.status === 403) throw new Error('O RetroAchievements não aceitou o usuário ou a chave.');
  if (res.status === 429) throw new Error('Muitas consultas seguidas. Espere um minuto.');
  if (!res.ok) throw new Error(`O RetroAchievements respondeu com erro ${res.status}.`);
  return res.json();
}

export async function connect(user, key) {
  const who = { user: user.trim(), key: key.trim() };
  if (!/^[A-Za-z0-9_]{1,40}$/.test(who.user)) throw new Error('Nome de usuário inválido.');
  if (!/^[A-Za-z0-9]{10,64}$/.test(who.key)) throw new Error('Chave inválida: copie a Web API Key inteira.');
  const data = await ask('API_GetUserProfile', { u: who.user }, who);
  if (!data?.User) throw new Error('Usuário não encontrado no RetroAchievements.');
  who.user = String(data.User);
  await forget(); await games.write('ra', 'account', who);
  return who;
}

// O "hash" do RetroAchievements ignora cabeçalhos que variam entre cópias do mesmo cartucho.
// CD de PlayStation usa outra regra (arquivos de dentro do disco); ali o jogo é escolhido pelo nome.
export function hashOf(kind, bytes) {
  if (kind === 'ps1') return null;
  if (kind === 'nes' && bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x1a) return md5(bytes.subarray(16));
  if (kind === 'snes' && bytes.length % 8192 === 512) return md5(bytes.subarray(512));
  if (kind === 'n64' && bytes[0] !== 0x80) {
    const step = bytes[0] === 0x37 ? 2 : 4, copy = new Uint8Array(bytes);
    for (let i = 0; i + step <= copy.length; i += step) copy.subarray(i, i + step).reverse();
    return md5(copy);
  }
  return md5(bytes);
}

const cache = async () => (await games.read('ra', 'cache')) || {};
const keep = async (name, value) => games.write('ra', 'cache', { ...(await cache()), [name]: value });

// Lista de jogos com conquistas de um console (guardada por uma semana).
export async function gameList(kind, who) {
  const name = `list-${CONSOLE[kind]}`, old = (await cache())[name];
  if (old && Date.now() - old.at < WEEK) return old.rows;
  try {
    const data = await ask('API_GetGameList', { i: CONSOLE[kind], f: 1, h: 1 }, who);
    const rows = (Array.isArray(data) ? data : []).map((g) => ({ id: Number(g.ID), title: String(g.Title || ''), hashes: (g.Hashes || []).map((h) => String(h).toLowerCase()) })).filter((g) => g.id);
    await keep(name, { at: Date.now(), rows });
    return rows;
  } catch (x) { if (old) return old.rows; throw x; }
}

export async function identify(game, who) {
  if (game.ra) return game.ra;
  const data = await games.read(game.id, 'rom');
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
  const hash = hashOf(game.kind, bytes);
  if (!hash) return null;
  const found = (await gameList(game.kind, who)).find((g) => g.hashes.includes(hash));
  if (found) await games.update(game.id, { ra: found.id });
  return found?.id || null;
}

const plain = (s) => s.normalize('NFD').replace(/[^a-z0-9 ]/gi, '').toLowerCase();
export function search(rows, text) {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return words.length ? rows.filter((g) => words.every((w) => plain(g.title).includes(w))).slice(0, 12) : [];
}

export async function progress(id, who) {
  const name = `game-${id}`, old = (await cache())[name];
  try {
    const d = await ask('API_GetGameInfoAndUserProgress', { u: who.user, g: id }, who);
    const items = Object.values(d?.Achievements || {}).map((a) => ({
      title: String(a.Title || ''), text: String(a.Description || ''), points: Number(a.Points) || 0,
      badge: String(a.BadgeName || '').replace(/[^0-9A-Za-z_]/g, ''), order: Number(a.DisplayOrder) || 0,
      date: String(a.DateEarnedHardcore || a.DateEarned || ''), hardcore: !!a.DateEarnedHardcore,
    })).sort((a, b) => !!b.date - !!a.date || a.order - b.order);
    const out = { at: Date.now(), title: String(d?.Title || ''), items };
    await keep(name, out);
    return out;
  } catch (x) { if (old) return { ...old, stale: true }; throw x; }
}
