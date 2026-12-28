// "Abrir com": entrega uma cópia do arquivo ao destino escolhido. Nada sai do aparelho.
import * as games from './games.js';
import { view, download, kindOf } from './viewer.js';
import { esc } from './catalog.js';

const ROM = /\.(nes|gb|gbc|gba|sfc|smc|md|gen|smd|bin|img|iso|pbp|chd|z64|n64|v64|zip)$/i;
const typed = (name, blob) => new File([blob], name, { type: blob.type || ({ pdf: 'application/pdf', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' })[name.split('.').pop().toLowerCase()] || 'application/octet-stream' });
export function targets(file) {
  const out = [['den', 'Visualizador do Den']];
  if (ROM.test(file.name)) out.push(['emulador', 'Emulador do Den']);
  if (file.type.startsWith('image/')) out.push(['scanner', 'Azure Scanner']);
  if ((/^image\/(jpeg|png|webp)$|^text\/plain$|^application\/pdf$/.test(file.type)) && file.size <= 25 * 1048576) out.push(['tarefas', 'Tarefas']);
  if (navigator.canShare?.({ files: [file] })) out.push(['aparelho', 'Outro app do aparelho']);
  out.push(['baixar', 'Baixar']);
  return out;
}
// Usa a mesma entrada que os apps já têm para o menu Compartilhar do Android (mesmo endereço, mesmo armazenamento).
export async function handoff(id, file) {
  if (id === 'scanner') {
    const box = await caches.open('azure-scanner-share');
    await box.put('/Azure-Scanner/shared/0', new Response(file, { headers: { 'Content-Type': file.type, 'X-Name': encodeURIComponent(file.name) } }));
    return '/Azure-Scanner/index.html?shared=1';
  }
  const box = await caches.open('tarefas-recebidos'), base = `/Tarefas-App/__recebido__/${Date.now()}/`;
  await box.put(`${base}f0`, new Response(file, { headers: { 'Content-Type': file.type } }));
  await box.put(`${base}meta.json`, new Response(JSON.stringify({ title: '', text: '', url: '', files: [{ name: file.name, type: file.type }] }), { headers: { 'Content-Type': 'application/json' } }));
  return '/Tarefas-App/index.html?recebido=1';
}
export function openWith(name, blob, ctx) {
  const file = typed(name, blob), d = document.createElement('dialog');
  d.className = 'openwith'; d.setAttribute('aria-label', `Abrir ${name} com`);
  d.innerHTML = `<h2>Abrir com</h2><p class="hint">${esc(name)}</p>${targets(file).map(([id, label]) => `<button type="button" class="btn alt" data-to="${id}">${label}</button>`).join('')}<button type="button" class="link" data-to="">Cancelar</button>`;
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-to]'); if (!b && e.target !== d) return;
    const id = b?.dataset.to; d.close();
    try {
      if (id === 'den') view(name, file);
      else if (id === 'baixar') download(name, file);
      else if (id === 'aparelho') await navigator.share({ files: [file] });
      else if (id === 'emulador') { await games.add(file); ctx.open('emulador'); ctx.toast('Adicionado ao Emulador. Toque em Jogar.'); }
      else if (id === 'scanner' || id === 'tarefas') location.assign(await handoff(id, file));
    } catch (x) { if (x?.name !== 'AbortError') ctx.toast(x?.message || 'Não foi possível abrir'); }
  });
  document.body.append(d); d.showModal();
}
