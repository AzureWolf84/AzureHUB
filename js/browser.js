// Navegador usado para abrir links fora do Den (só Android). Um site não consegue listar os
// navegadores instalados: a escolha é feita numa lista, e sem o escolhido abre no atual.
import * as prefs from './prefs.js';

// Tablet com "site para computador" esconde o Android no userAgent; userAgentData ainda informa.
export const android = /Android/i.test(navigator.userAgent) || navigator.userAgentData?.platform === 'Android';
export const BROWSERS = {
  chrome: ['Chrome', 'com.android.chrome'], samsung: ['Samsung Internet', 'com.sec.android.app.sbrowser'],
  firefox: ['Firefox', 'org.mozilla.firefox'], edge: ['Edge', 'com.microsoft.emmx'],
  brave: ['Brave', 'com.brave.browser'], opera: ['Opera', 'com.opera.browser'],
};
export const chosen = () => (android && BROWSERS[prefs.get('browser')]) || null;
export const intent = (url, pkg) => `intent://${url.replace(/^https:\/\//, '')}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(url)};end`;

// Fica por último: quem precisa pedir biometria antes já cancelou o clique.
export function start() {
  addEventListener('click', (e) => {
    const b = chosen(), a = e.target instanceof Element && e.target.closest('a[target="_blank"]');
    if (!b || !a || e.defaultPrevented || !a.href.startsWith('https://') || a.href.includes('#')) return;
    e.preventDefault();
    const go = document.createElement('a'); go.href = intent(a.href, b[1]); document.body.append(go); go.click(); go.remove();
  });
}
