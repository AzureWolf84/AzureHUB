// Preferências deste aparelho. Chave própria: os outros apps dividem o mesmo endereço.
const KEY = 'azure-den.prefs';
const RULES = {
  theme: (v) => ['auto', 'light', 'dark'].includes(v),
  intro: (v) => ['always', 'daily', 'never'].includes(v),
  wolf: (v) => ['toca', 'guardiao', 'cacador'].includes(v),
  introDay: (v) => typeof v === 'string' && v.length <= 10,
  deviceName: (v) => typeof v === 'string' && v.length <= 40,
  browser: (v) => ['', 'chrome', 'samsung', 'firefox', 'edge', 'brave', 'opera'].includes(v),
  away: (v) => Array.isArray(v) && v.length <= 100 && v.every((x) => typeof x === 'string'),
  view: (v) => ['cards', 'icons'].includes(v),
  favs: (v) => v === null || (Array.isArray(v) && v.length <= 30 && v.every((x) => typeof x === 'string')),
  day: (v) => v === null || (Array.isArray(v) && v.length <= 10 && v.every((x) => typeof x === 'string')),
  folders: (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string' && x.length <= 24),
  widgets: (v) => Array.isArray(v) && v.length <= 10 && v.every((x) => typeof x === 'string'),
  windows: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
};
const DEFAULTS = { theme: 'auto', intro: 'always', wolf: 'toca', introDay: '', deviceName: '', view: 'cards', browser: '', favs: null, day: null, windows: {}, folders: {}, widgets: [], away: [] };

// Um dado inválido volta ao padrão sem derrubar os demais.
export function clean(raw) {
  const out = { ...DEFAULTS };
  if (raw && typeof raw === 'object') for (const k of Object.keys(RULES)) if (k in raw && RULES[k](raw[k])) out[k] = raw[k];
  return out;
}
let state;
try { state = clean(JSON.parse(localStorage.getItem(KEY))); } catch { state = clean(null); }

export const get = (k) => state[k];
export function set(k, v) {
  if (!RULES[k] || !RULES[k](v)) return false;
  state = { ...state, [k]: v };
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
