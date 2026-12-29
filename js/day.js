// Resumo do dia. Cada app autorizado grava até 2 KB neste navegador; aqui só se lê. Nada passa por servidor.
import { SITE, bySlugOf } from './catalog.js';
import { get, set } from './prefs.js';
import { exampleOf } from './day-example.js';

const KEY = 'azure-den.resumo.';
export const demo = SITE !== location.origin;   // prévia fora do endereço publicado: não há dados reais para ler
const p2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const clock = (v) => { const d = new Date(v); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const noon = (s) => new Date(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8), 12);
export const gap = (a, b) => Math.round((noon(b) - noon(a)) / 864e5);
const num = (v) => (Number.isFinite(v) ? v : 0);
const text = (v, max = 60) => (typeof v === 'string' ? v.slice(0, max) : '');
const list = (v) => (Array.isArray(v) ? v.filter(Array.isArray).slice(0, 12) : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
export function when(date, today) {
  if (!isDate(date)) return '';
  const n = gap(today, date);
  if (n === 0) return 'hoje'; if (n === 1) return 'amanhã'; if (n === -1) return 'ontem';
  const d = noon(date), far = d.getFullYear() !== noon(today).getFullYear();
  return n > 1 && n < 7 ? d.toLocaleDateString('pt-BR', { weekday: 'long' }).replace('-feira', '') : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', ...(far ? { year: 'numeric' } : {}) }).replace(/\./g, '');
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const minutes = (n) => { const m = Math.round(Math.abs(n)); return `${m === 0 ? '' : n < 0 ? '-' : '+'}${Math.floor(m / 60)}h${p2(m % 60)}`; };
export const lap = (ms) => { const s = Math.max(0, Math.round(num(ms) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}h ${p2(m)}min` : m ? `${m}min ${p2(s % 60)}s` : `${s}s`; };
export const money = (c) => (num(c) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const km = (n) => `${num(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
const old = (name) => ({ main: `Abra ${name} para atualizar`, sub: 'O último resumo é antigo', lines: [], stale: true });

// Cada leitor devolve: main (frase do início), sub, tone (late pede atenção, done está em dia) e lines [texto, detalhe, valor secreto].
const READERS = {
  ponto(d, t) {
    const saldo = Number.isFinite(d.saldo) ? `Banco de horas ${minutes(d.saldo)}` : '';
    if (d.dia !== t) return { main: 'Sem batidas hoje', sub: saldo, lines: [] };
    const b = list(d.batidas).map(([n, h]) => [text(n, 30), text(h, 5)]), big = (n, v) => [n, '', null, v], nota = text(d.nota), next = text(d.proxima, 30);
    const main = !b.length ? nota || 'Sem batidas hoje' : next ? `${b.at(-1)[0]} às ${b.at(-1)[1]}` : 'Jornada completa';
    const out = text(d.saida, 5), sub = [b.length && next ? (out ? `Saída prevista ${out}` : `Falta ${next.toLowerCase()}`) : '', saldo].filter(Boolean).join('. ');
    return { main, sub, tone: b.length && !next ? 'done' : '', lines: [...b.map(([n, h]) => big(n, h)), ...(out && next ? [big('Saída prevista', out)] : []), ...(saldo ? [big('Banco de horas', minutes(d.saldo))] : [])] };
  },
  tarefas(d, t, now) {
    if (!isDate(d.dia) || gap(d.dia, t) > 7 || gap(d.dia, t) < 0) return old('o Tarefas');
    const n = obj(d.n), hs = obj(d.h)[t], hm = clock(now), passed = Array.isArray(hs) ? hs.filter((h) => typeof h === 'string' && h < hm).length : 0;
    let late = num(n.antes) + passed, due = Math.max(0, num(n[t]) - passed), next = 0;
    for (const k of Object.keys(n)) if (isDate(k)) { if (k < t) late += num(n[k]); else if (k > t) next += num(n[k]); }
    const lines = list(d.lista).filter((x) => isDate(x[0])).map(([date, h, title]) => { const l = date < t || (date === t && text(h, 5) && h < hm); return [text(title), `${l ? 'Venceu' : 'Vence'} ${when(date, t)}${text(h, 5) ? `, ${text(h, 5)}` : ''}`]; });
    const first = lines[0]?.[0] || '';
    return { main: late || due ? [late && many(late, 'vencida', 'vencidas'), due && `${due} para hoje`].filter(Boolean).join(', ') : 'Nada para hoje', sub: late || due ? first : next ? `${many(next, 'tarefa', 'tarefas')} nos próximos dias` : 'Em dia', tone: late ? 'late' : due ? '' : 'done', lines, total: late + due + next };
  },
  trabalhos(d, t) {
    if (!isDate(d.dia) || gap(d.dia, t) > 7 || gap(d.dia, t) < 0) return old('o Registro de Trabalhos');
    const same = d.dia === t, n = same ? num(d.n) : 0, p = obj(d.pend); let late = 0, due = 0;
    for (const [k, v] of Object.entries(p)) { if (k === 'antes' || (isDate(k) && k < t)) late += num(v); else if (k === t) due += num(v); }
    // Resumo de outro dia: o que ficou aberto naquele dia já está atrasado hoje.
    const open = num(d.abertos) + (!same && d.sit === 'aberto' ? 1 : 0), unsent = num(d.semEnvio);
    const state = !same ? '' : d.sit === 'aberto' ? 'Dia aberto' : d.sit === 'fechado' ? 'Dia fechado, falta enviar' : d.sit === 'enviado' ? 'Dia enviado' : d.sit === 'ausente' || d.sit === 'previsto' ? 'Ausência' : '';
    const todo = [open && many(open, 'dia sem fechar', 'dias sem fechar'), late && many(late, 'pendência vencida', 'pendências vencidas'), due && `${due} para hoje`].filter(Boolean).join(', ');
    const lines = [...(state ? [[state, many(n, 'atividade', 'atividades')]] : []), ...(open ? [[many(open, 'dia sem fechar', 'dias sem fechar'), 'Feche em Hoje']] : []), ...(unsent ? [[many(unsent, 'dia sem envio marcado', 'dias sem envio marcado'), 'Veja em E-mail']] : []),
      ...list(d.lista).filter((x) => isDate(x[0])).map(([date, title]) => [text(title), `${date < t ? 'Venceu' : 'Vence'} ${when(date, t)}`])];
    return { main: n ? `${many(n, 'atividade', 'atividades')} hoje` : state && d.sit !== 'aberto' ? state : 'Nenhuma atividade hoje', sub: [n && state, todo].filter(Boolean).join('. '), tone: open || late ? 'late' : same && d.sit === 'enviado' ? 'done' : '', lines };
  },
  prosperity(d, t) {
    if (!isDate(d.dia) || gap(d.dia, t) > 20 || gap(d.dia, t) < 0) return old('o Prosperity');
    const n = obj(d.n), sum = { late: [0, 0], today: [0, 0], week: [0, 0] };
    for (const [k, v] of Object.entries(n)) {
      if (!Array.isArray(v)) continue;
      const g = k === 'antes' || (isDate(k) && k < t) ? 'late' : k === t ? 'today' : isDate(k) && gap(t, k) <= 7 ? 'week' : null;
      if (g) { sum[g][0] += num(v[0]); sum[g][1] += num(v[1]); }
    }
    const [l, h, w] = [sum.late[0], sum.today[0], sum.week[0]], lines = list(d.lista).filter((x) => isDate(x[0])).map(([date, c, name]) => [text(name, 40), `${date < t ? 'Venceu' : 'Vence'} ${when(date, t)}`, money(c)]);
    const next = lines.length ? list(d.lista).find((x) => isDate(x[0]) && x[0] > t)?.[0] : null;
    return { main: l || h ? [l && many(l, 'conta vencida', 'contas vencidas'), h && many(h, 'vence hoje', 'vencem hoje')].filter(Boolean).join(', ') : 'Nenhuma conta para hoje', sub: w ? `${l || h ? 'Mais ' : ''}${many(w, 'vence', 'vencem')} em 7 dias` : next ? `Próxima ${gap(t, next) < 2 ? '' : 'em '}${when(next, t)}` : 'Nada nos próximos dias', tone: l ? 'late' : h ? '' : 'done', lines, secret: [['Vencidas', money(sum.late[1])], ['Hoje', money(sum.today[1])], ['Próximos 7 dias', money(sum.week[1])]] };
  },
  garagem(d, t) {
    const same = d.dia === t, runs = same ? list(d.corridas) : [], trips = same ? list(d.viagens) : [], late = num(d.vencidas), soon = num(d.proximas), n = same ? Math.max(num(d.nCorridas), runs.length) : 0;
    const review = [late && many(late, 'revisão vencida', 'revisões vencidas'), soon && many(soon, 'revisão próxima', 'revisões próximas')].filter(Boolean).join(', ');
    const lines = [
      ...runs.map(([at, p, ms, dist]) => [text(p, 50), `${clock(at)}, ${km(dist)}`, null, lap(ms)]),
      ...trips.map(([note, dist]) => [text(note, 50), `Viagem, ${km(dist)}`]),
      ...list(d.agenda).map(([title, car, date, left]) => [text(title, 40), [text(car, 24), isDate(date) ? `${date < t ? 'Venceu' : date === t ? 'Vence' : 'Até'} ${when(date, t)}` : '', Number.isFinite(left) ? (left <= 0 ? `Passou ${km(-left)}` : `Faltam ${km(left)}`) : ''].filter(Boolean).join(', ')]),
    ];
    if (n) return { main: n === 1 ? `${text(runs[0]?.[1], 50)}: ${lap(runs[0]?.[2])}` : `${n} corridas hoje. Última: ${lap(runs[0]?.[2])}`, sub: review || (n === 1 ? 'Corrida de hoje' : text(runs[0]?.[1], 50)), tone: late ? 'late' : '', lines };
    if (trips.length) return { main: many(trips.length, 'viagem hoje', 'viagens hoje'), sub: review || km(trips.reduce((s, x) => s + num(x[1]), 0)), tone: late ? 'late' : '', lines };
    return { main: review ? cap(review) : 'Revisões em dia', sub: review ? lines[0]?.[0] || '' : 'Nenhuma corrida hoje', tone: late ? 'late' : soon ? '' : 'done', lines };
  },
  dobras(d, t) {
    const a = obj(d.agenda)[t]; if (!Array.isArray(a)) return old('o Três Dobras');
    const same = d.dia === t, me = same && d.leu === true, par = Array.isArray(d.par) ? [text(d.par[0], 30), same && d.par[1] === true] : null;
    return { main: text(a[0]), sub: `${text(a[1], 30)}. ${me ? 'Você já leu' : 'Falta você ler'}`, tone: me ? 'done' : '', lines: [['Devocional de hoje', text(a[0])], ['Leitura', text(a[1], 30)], ['Você', me ? 'Já leu' : 'Ainda não leu'], ...(par ? [[par[0], par[1] ? 'Já leu' : 'Ainda não leu']] : [])] };
  },
  scanner(d, t) {
    const l = list(d.lista).filter((x) => Number.isFinite(x[1])), at = (v) => `${cap(when(iso(new Date(v)), t))}, ${clock(v)}`, pages = (n) => many(num(n), 'página', 'páginas');
    if (!l.length) return { main: 'Nenhum documento ainda', sub: 'Digitalize o primeiro', lines: [] };
    return { main: text(l[0][0]), sub: `${at(l[0][1])}. ${pages(l[0][2])}`, lines: l.map(([n, v, c]) => [text(n), `${at(v)}, ${pages(c)}`]), total: num(d.total) };
  },
};
export const SOURCES = [
  { id: 'ponto', shows: 'Batidas de hoje, saída prevista e banco de horas' },
  { id: 'tarefas', shows: 'Tarefas vencidas, de hoje e dos próximos 7 dias' },
  { id: 'trabalhos', shows: 'Atividades do dia, dia aberto ou sem envio e pendências vencidas' },
  { id: 'prosperity', shows: 'Contas vencidas e a vencer. Os valores ficam ocultos até você tocar' },
  { id: 'garagem', shows: 'Revisões, viagens e o tempo de cada corrida do dia' },
  { id: 'dobras', shows: 'Devocional do dia e quem já leu' },
  { id: 'scanner', shows: 'Nome, hora e páginas dos últimos 3 documentos' },
];
const IDS = SOURCES.map((s) => s.id), listeners = new Set();
export const onDay = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const changed = () => { for (const fn of listeners) fn(); };
export const refreshDay = () => changed();
export const asked = () => demo || get('day') !== null;
export const granted = () => (get('day') === null ? (demo ? IDS : []) : IDS.filter((id) => get('day').includes(id)));

// A lista autorizada é o que os apps consultam antes de gravar. Revogar apaga o que já foi gravado.
function syncGrants() {
  if (demo) return;
  const ids = granted();
  try {
    if (ids.length) { if (localStorage.getItem(`${KEY}ok`) !== ids.join(' ')) localStorage.setItem(`${KEY}ok`, ids.join(' ')); } else localStorage.removeItem(`${KEY}ok`);
    for (const id of IDS) if (!ids.includes(id)) { localStorage.removeItem(KEY + id); localStorage.removeItem(`azure-den.remoto.${id}`); }
  } catch { /* sem armazenamento: não há resumo a proteger */ }
}
export function grant(ids) { const ok = set('day', IDS.filter((id) => ids.includes(id))); if (ok) { syncGrants(); changed(); } return ok; }
export const toggle = (id, on) => grant(on ? [...granted(), id] : granted().filter((x) => x !== id));

export function read(id, now = new Date()) {
  let raw;
  try {
    if (demo) raw = exampleOf(id, now); else {
      // Vale o mais novo: o deste aparelho ou o que veio de outro pela conta.
      const both = [localStorage.getItem(KEY + id), localStorage.getItem(`azure-den.remoto.${id}`)].filter((s) => s && s.length <= 4100).map((s) => JSON.parse(s));
      raw = both.sort((a, b) => b.em - a.em)[0]; if (!raw) return null;
    }
    if (raw?.v !== 1 || !Number.isFinite(raw.em) || !raw.dados || typeof raw.dados !== 'object') return null;
    return { ...READERS[id](raw.dados, iso(now), now), at: raw.em, from: typeof raw.de === 'string' ? raw.de.slice(0, 40) : '' };
  } catch { return null; }
}
export const rows = (now = new Date()) => granted().map((id) => ({ id, item: bySlugOf(id), data: read(id, now) })).filter((r) => r.item);

syncGrants();
addEventListener('storage', (e) => { if (e.key === null || e.key.startsWith(KEY)) changed(); });
addEventListener('focus', changed);
document.addEventListener('visibilitychange', () => { if (!document.hidden) changed(); });
