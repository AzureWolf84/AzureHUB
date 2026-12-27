// Leitura pública do GitHub, sem senha. O limite é de 60 consultas por hora, então tudo é guardado.
import { OWNER, BASE } from './data.js';
import { SITE, cached, saveCache, items, safeUrl } from './catalog.js';
const API = `https://api.github.com/repos/${OWNER}`, RAW = `https://raw.githubusercontent.com/${OWNER}`;
const HALF_HOUR = 18e5, SELF = 'AzureHUB';
const PLAIN = { 'Add files via upload': 'Arquivos atualizados', 'Initial commit': 'Primeira versão publicada' };

async function read(url, as = 'json') {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return null;
  if (r.status === 403 || r.status === 429) throw new Error('limite');
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r[as]();
}
const cut = (s, n = 220) => (s.length <= n ? s : `${s.slice(0, n - 3).replace(/\s+\S*$/, '')}...`);

export function parseChangelog(md) {
  return String(md || '').split(/^## +/m).slice(1).map((b) => {
    const [head, ...rest] = b.split('\n'), v = head.match(/v?(\d+(?:\.\d+)+)/); if (!v) return null;
    return { title: `Versão ${v[1]}`, date: head.match(/\d{4}-\d\d-\d\d/)?.[0] || '', notes: rest.filter((l) => l.startsWith('- ')).map((l) => cut(l.slice(2).replace(/[*`]/g, '').trim())).slice(0, 4) };
  }).filter(Boolean).slice(0, 5);
}
export function parseCommits(rows) {
  const out = [];
  for (const c of Array.isArray(rows) ? rows : []) {
    const s = String(c?.commit?.message || '').split('\n')[0]; if (!s) continue;
    const e = { title: cut(PLAIN[s] || s), date: String(c.commit.committer?.date || '').slice(0, 10), notes: [] };
    if (!out.some((o) => o.title === e.title && o.date === e.date)) out.push(e);
  }
  return out.slice(0, 6);
}
export function versionOf(history, sw) {
  const dotted = (s) => String(s || '').match(/(?:^|\s|v)(\d+\.\d+(?:\.\d+)?)(?=$|[\s:,;)])/)?.[1];
  if (history[0]?.title.startsWith('Versão ')) return history[0].title.slice(7);
  const vals = [...String(sw || '').matchAll(/(?:VERSION|CACHE)\w*\s*=\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1]);
  for (const v of vals) { const m = v.match(/(?:^|[-_]v?|^v)(\d+(?:[.-]\d+){1,3})$/); if (m) return m[1].replace(/-/g, '.'); }
  for (const h of history) { const v = dotted(h.title); if (v) return v; }
  for (const v of vals) { const m = v.match(/v(\d+)$/); if (m) return m[1]; }
  return '';
}

async function describe(repo) {
  for (const f of ['manifest.json', 'manifest.webmanifest']) {
    const m = await read(`${RAW}/${repo.name}/HEAD/${f}`).catch(() => null);
    if (!m) continue;
    const icon = (Array.isArray(m.icons) ? m.icons : []).map((i) => i?.src).filter((s) => typeof s === 'string' && !/^(https?:|data:|\/\/)/.test(s) && /\.(png|webp|svg)$/i.test(s)).pop();
    return { name: String(m.name || repo.name).slice(0, 60), short: String(m.short_name || '').slice(0, 16), icon: icon ? new URL(icon, `${SITE}/${repo.name}/`).href : '' };
  }
  return { name: repo.name.replace(/-+/g, ' ').trim(), short: '', icon: '' };
}

let running = null;
export function refresh(force = false) {
  const last = cached('github');
  if (!force && last && Date.now() - last.at < HALF_HOUR) return Promise.resolve({ fresh: false });
  running ??= doRefresh(last).finally(() => { running = null; });
  return running;
}
/* Repositórios privados: só com o token do dono, guardado neste aparelho e fora do backup.
   Basta a permissão Metadata (leitura): nome, descrição e o campo Website, nunca o código. */
const TOKEN = 'azure-den.gh-token';
export const hasToken = () => { try { return !!localStorage.getItem(TOKEN); } catch { return false; } };
export const validToken = (t) => /^github_pat_[A-Za-z0-9_]{20,250}$/.test(t);
export async function setToken(value) {
  const t = String(value).trim();
  if (!validToken(t)) throw new Error('Use um token do tipo "fine-grained", que começa com github_pat_.');
  localStorage.setItem(TOKEN, t);
  await running?.catch(() => {});
}
export async function dropToken() {
  try { localStorage.removeItem(TOKEN); } catch { /* sem acesso */ }
  await running?.catch(() => {});
  await saveCache({ id: 'private', list: [], pending: [], error: '' });
}
export const privateState = () => cached('private') || { list: [], pending: [], error: '' };
export function privateEntry(r) {
  const url = safeUrl(r.homepage || '');
  if (!url) return null;
  const words = r.name.replace(/[-_]+/g, ' ').trim();
  return { id: `gh:${r.name}`, name: words.charAt(0).toUpperCase() + words.slice(1), source: new URL(url).hostname.endsWith('.lovable.app') ? 'Lovable' : 'GitHub',
    about: String(r.description || '').slice(0, 140), url, updated: r.pushed_at, locked: true };
}
async function readPrivate() {
  let token = ''; try { token = localStorage.getItem(TOKEN) || ''; } catch { /* sem acesso */ }
  if (!token) return null;
  const prev = privateState();
  try {
    const rows = [];
    for (let page = 1; page <= 5; page++) {
      const r = await fetch(`https://api.github.com/user/repos?visibility=private&affiliation=owner&per_page=100&page=${page}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (r.status === 401) return { ...prev, id: 'private', error: 'O GitHub recusou o token. Ele pode ter vencido ou sido apagado.' };
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const part = await r.json(); rows.push(...part);
      if (part.length < 100) break;
    }
    const repos = rows.filter((r) => r && r.private && !r.fork && !r.archived && r.owner?.login === OWNER && r.name !== SELF);
    const list = repos.map(privateEntry).filter(Boolean);
    return { id: 'private', list, pending: repos.filter((r) => !safeUrl(r.homepage || '')).map((r) => r.name), error: '' };
  } catch { return { ...prev, id: 'private', error: 'Não consegui consultar os repositórios privados agora.' }; }
}

async function doRefresh(last) {
  const raw = await read(`https://api.github.com/users/${OWNER}/repos?per_page=100&type=owner&sort=pushed`);
  if (!Array.isArray(raw)) throw new Error('resposta inesperada');
  const repos = raw.filter((r) => r && !r.private && !r.fork && !r.archived && r.has_pages && r.name !== SELF);
  const base = new Map(BASE.map((b) => [b.repo, b])), old = new Map((cached('detected')?.list || []).map((d) => [d.repo, d]));
  const detected = await Promise.all(repos.filter((r) => !base.has(r.name)).map(async (r) => {
    const o = old.get(r.name);
    return o && o.updated === r.pushed_at ? o : { id: `gh:${r.name}`, repo: r.name, source: 'GitHub', about: String(r.description || '').slice(0, 140), updated: r.pushed_at, ...(await describe(r)) };
  }));
  const live = await Promise.all(repos.filter((r) => base.has(r.name)).map(async (r) => {
    const id = `live:gh:${r.name}`, o = cached(id), b = base.get(r.name);
    if ((o?.updated || b.updated) === r.pushed_at) return o;
    const [sw, log] = await Promise.all([read(`${RAW}/${r.name}/HEAD/sw.js`, 'text').catch(() => ''), b.changelog ? read(`${RAW}/${r.name}/HEAD/CHANGELOG.md`, 'text').catch(() => '') : '']);
    let history = parseChangelog(log), version = versionOf(history, sw);
    if (!version) { history = parseCommits(await read(`${API}/${r.name}/commits?per_page=12`).catch(() => [])); version = versionOf(history, sw); }
    return { id, updated: r.pushed_at, history, version, partial: !history.length };
  }));
  const before = new Set(privateState().list.map((d) => d.id)), priv = await readPrivate();
  const fresh = [...detected.filter((d) => !old.has(d.repo)), ...(priv?.list || []).filter((d) => !before.has(d.id))];
  await saveCache({ id: 'github', at: Date.now() }, { id: 'detected', list: detected }, ...(priv ? [priv] : []), ...live.filter(Boolean));
  return { fresh: true, added: last ? fresh : [] };
}
// O histórico por gravações só é buscado quando a ficha abre, para poupar o limite.
export async function loadHistory(item) {
  const id = `live:${item.id}`, o = cached(id);
  if (!item.repo || (o ? !o.partial : !item.detected)) return;
  const history = parseCommits(await read(`${API}/${item.repo}/commits?per_page=12`)); if (!history.length) return;
  const sw = item.detected ? await read(`${RAW}/${item.repo}/HEAD/sw.js`, 'text').catch(() => '') : '';
  await saveCache({ id, updated: item.updated, history, version: o?.version?.includes('.') ? o.version : versionOf(history, sw) || o?.version || '', partial: false });
}

/* Situação: só dá para conferir os apps do mesmo endereço. */
export const canCheck = (i) => i.mode === 'app' && new URL(i.url).origin === location.origin;
export async function checkStatus(list = items(), force = false) {
  const due = list.filter((i) => canCheck(i) && (force || Date.now() - (cached(`status:${i.id}`)?.at || 0) > 6 * 36e5));
  if (!due.length || !navigator.onLine) return [];
  const rows = await Promise.all(due.map(async (i) => {
    try { const r = await fetch(i.url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(10000) }); return { id: `status:${i.id}`, ok: r.ok, code: r.status, at: Date.now() }; }
    catch { return navigator.onLine ? { id: `status:${i.id}`, ok: false, code: 0, at: Date.now() } : null; }
  }));
  // Só conta quem caiu agora: quem já estava fora não avisa de novo.
  const down = due.filter((i, n) => rows[n] && !rows[n].ok && cached(`status:${i.id}`)?.ok !== false);
  if (rows.some(Boolean)) await saveCache(...rows.filter(Boolean));
  return down;
}
