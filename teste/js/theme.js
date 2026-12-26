import { get } from './prefs.js';
const media = matchMedia('(prefers-color-scheme: light)');
const root = document.documentElement;

export const resolve = (pref, host, light) => (pref !== 'auto' ? pref : host === 'light' || host === 'dark' ? host : light ? 'light' : 'dark');
export function applyTheme() {
  const mode = resolve(get('theme'), root.dataset.theme, media.matches);
  if (root.dataset.mode !== mode) root.dataset.mode = mode;
  document.querySelector('meta[name=theme-color]').content = mode === 'light' ? '#f6fafe' : '#050e29';
}
media.addEventListener('change', applyTheme);
new MutationObserver(applyTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
