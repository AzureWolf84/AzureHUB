// Gestor do sistema: quanto o Den ocupa e se o que ele precisa está funcionando.
import * as files from './files.js';
import * as games from './games.js';
import * as direct from './direct.js';

const sum = (list) => list.reduce((s, x) => s + (x.size || 0), 0);
export const bytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2).replace('.', ',')} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} MB` : n ? `${Math.max(1, Math.round(n / 1e3))} KB` : '0 KB');
export const CORES = 'azure-den-nucleos-1';

async function cacheSize(match) {
  let total = 0;
  for (const name of await caches.keys()) {
    if (!match(name)) continue;
    const box = await caches.open(name);
    for (const k of await box.keys()) total += (await (await box.match(k)).blob()).size;
  }
  return total;
}
const safe = async (fn) => { try { return await fn(); } catch { return 0; } };

// O navegador só informa o total do endereço, que o Den divide com os outros apps: o resto é a diferença.
export async function usage() {
  const parts = [
    ['meus', 'Meus arquivos (com a lixeira)', await safe(async () => sum(await files.all()))],
    ['jogos', 'Jogos do emulador', await safe(async () => sum(await games.list()))],
    ['envios', 'Recebidos por envio direto', await safe(async () => sum(await direct.stored()))],
    ['nucleos', 'Núcleos dos consoles', await safe(() => cacheSize((n) => n === CORES))],
    ['den', 'O próprio Den (uso sem internet)', await safe(() => cacheSize((n) => n !== CORES && /^azure-den-\d/.test(n)))],
  ];
  const e = await safe(() => navigator.storage.estimate()) || {};
  const known = parts.reduce((s, p) => s + p[2], 0);
  if (e.usage) parts.push(['outros', 'Outros apps e dados deste endereço (estimativa)', Math.max(0, e.usage - known)]);
  return { parts, used: e.usage || known, quota: e.quota || 0, persisted: await safe(() => navigator.storage.persisted()) || false };
}

const tryIt = async (fn) => { try { return (await fn()) !== false; } catch { return false; } };
export async function diagnose({ account, offline }) {
  const sw = await safe(() => navigator.serviceWorker.getRegistration()) || null;
  const rows = [
    ['Conexão segura', window.isSecureContext, 'Necessária para cifrar, instalar e usar a câmera.'],
    ['Uso sem internet', !!sw?.active && !!navigator.serviceWorker.controller, 'Abra o Den de novo com internet para ativar.'],
    ['Preferências gravam', await tryIt(() => { localStorage.setItem('azure-den.teste', '1'); localStorage.removeItem('azure-den.teste'); }), 'O navegador está bloqueando o armazenamento.'],
    ['Banco de dados grava', await tryIt(async () => { await files.all(); }), 'Sem ele, Meus arquivos não funciona.'],
    ['Envio direto', await tryIt(async () => { await navigator.storage.getDirectory(); return !!window.RTCPeerConnection; }), 'Este navegador não permite receber arquivos grandes.'],
    ['Cifra', !!window.crypto?.subtle, 'Sem ela, não há conta nem backup.'],
    ['Consoles do emulador', typeof WebAssembly === 'object', 'Este navegador não roda os consoles.'],
  ].map(([name, ok, help]) => ({ name, ok, note: ok ? '' : help }));
  const notice = typeof Notification === 'undefined' ? 'Não suportados' : { granted: 'Permitidos', denied: 'Bloqueados no navegador', default: 'Ainda não pedidos' }[Notification.permission];
  const info = [['Rede', navigator.onLine ? 'Conectado' : 'Sem internet'], ['Avisos', notice], ['Conta', account], ['Arquivos do Den guardados', offline ? 'Sim' : 'Não']];
  return { rows, info };
}
// Sem nomes, chaves ou conteúdo: só o estado, para colar numa conversa de suporte.
export const report = (version, d, u) => [`Azure Den ${version}`, navigator.userAgent, `Tela ${innerWidth}x${innerHeight}`,
  ...d.rows.map((r) => `${r.ok ? 'ok' : 'FALHA'}: ${r.name}`), ...d.info.map(([k, v]) => `${k}: ${v}`),
  `Uso ${bytes(u.used)} de ${bytes(u.quota)}${u.persisted ? ', protegido' : ''}`, ...u.parts.map(([, name, n]) => `${name}: ${bytes(n)}`)].join('\n');
