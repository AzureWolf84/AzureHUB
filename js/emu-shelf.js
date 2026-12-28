// Estante do emulador: capas tiradas do próprio jogo (ou escolhidas pela pessoa) e o último jogado em destaque.
import * as games from './games.js';
import { SYSTEM } from './emu-pads.js';
import { esc } from './catalog.js';
import { gameSheet } from './screens-ra.js';

const bytes = (n) => n < 1048576 ? `${Math.ceil(n / 1024)} KB` : `${Math.round(n / 1048576)} MB`;
const mark = (title) => title.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).slice(0, 3).map((w) => (/^\d+$|^[A-Z]\d+$/.test(w) ? w : w[0])).join('').toUpperCase() || '?';
let urls = [];

export async function paintShelf(list) {
  const all = await games.list(), covers = await Promise.all(all.map((g) => games.read(g.id, 'capa')));
  for (const u of urls) URL.revokeObjectURL(u); urls = [];
  list.innerHTML = all.length ? all.map((g, i) => {
    const [title, sub] = games.titleOf(g), hero = i === 0 && g.played;
    const url = covers[i] ? URL.createObjectURL(covers[i]) : ''; if (url) urls.push(url);
    return `<li data-id="${esc(g.id)}" data-system="${g.kind}"${hero ? ' class="hero"' : ''}>
      <button type="button" class="cover" data-do="play" aria-label="${hero ? 'Continuar' : 'Jogar'} ${esc(title)}">${url ? '<img alt="">' : `<span class="initials" aria-hidden="true">${esc(mark(title))}</span>`}<span class="go" aria-hidden="true">▶ ${hero ? 'Continuar' : 'Jogar'}</span></button>
      <div class="info"><div><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}<small>${SYSTEM[g.kind]?.label || g.kind}, ${bytes(g.size)}</small></div><button type="button" class="ghost" data-do="options" aria-label="Opções de ${esc(title)}">⋯</button></div></li>`;
  }).join('') : '<li class="none">Sua estante está vazia. Toque em Adicionar jogos e escolha os arquivos no aparelho.</li>';
  // A política de segurança não deixa o endereço entrar pelo HTML montado: vai pela propriedade.
  let n = 0; for (const [i, img] of [...list.querySelectorAll('li')].map((li) => li.querySelector('img')).entries()) if (img) img.src = urls[n++];
}

export async function options(id, repaint, say) {
  const g = (await games.list()).find((x) => x.id === id); if (!g) return;
  const [title, sub] = games.titleOf(g), d = document.createElement('dialog');
  d.className = 'openwith gameopt'; d.setAttribute('aria-label', `Opções de ${title}`);
  d.innerHTML = `<h2>${esc(title)}</h2><p class="hint">${esc(g.name)}</p>
    <form data-rename><input maxlength="80" aria-label="Nome na estante" value="${esc(g.title || [title, sub].filter(Boolean).join(' - '))}"><button class="btn small">Salvar nome</button></form>
    <button type="button" class="btn alt" data-x="ra">Conquistas</button>
    <label class="btn alt file">Escolher capa<input type="file" accept="image/*" data-cover></label>
    <button type="button" class="btn alt" data-x="auto">Usar capa do jogo</button>
    <button type="button" class="btn danger" data-x="remove">Remover jogo</button><button type="button" class="link" data-x="close">Fechar</button>`;
  const done = async (text) => { d.close(); await repaint(); if (text) say(text); };
  d.addEventListener('close', () => d.remove());
  d.addEventListener('submit', async (e) => { e.preventDefault(); await games.update(id, { title: d.querySelector('[data-rename] input').value.trim() }); done(); });
  d.querySelector('[data-cover]').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const img = await createImageBitmap(f), c = document.createElement('canvas');
      c.width = 480; c.height = Math.max(1, Math.round(480 * img.height / img.width)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      await games.write(id, 'capa', await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85))); await games.update(id, { custom: true }); done('Capa trocada.');
    } catch { done('Não consegui ler esta imagem.'); }
  });
  let sure = false;
  d.addEventListener('click', async (e) => {
    const what = e.target.closest('[data-x]')?.dataset.x; if (!what) return;
    if (what === 'close') return d.close();
    if (what === 'ra') { d.close(); return gameSheet(id); }
    if (what === 'auto') { await games.write(id, 'capa', null); await games.update(id, { custom: false }); return done('A capa volta na próxima vez que jogar.'); }
    if (!sure) { sure = true; e.target.textContent = 'Confirmar: apaga o jogo e o progresso'; return; }
    await games.remove(id); done('Jogo removido.');
  });
  document.body.append(d); d.showModal();
}

// Guarda a tela atual como capa. Quadro todo de uma cor (carregando, tela preta) não serve.
export async function saveCover(game, run) {
  if (!game || !run?.shot || game.custom) return;
  const from = await run.shot(); if (!from?.width) return;
  const probe = document.createElement('canvas'); probe.width = probe.height = 24;
  const p = probe.getContext('2d', { willReadFrequently: true }); p.drawImage(from, 0, 0, 24, 24);
  const d = p.getImageData(0, 0, 24, 24).data; let differ = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 30) differ++;
  if (differ < 24) return;
  const to = document.createElement('canvas'); to.width = 480; to.height = Math.round(480 * from.height / from.width);
  const g = to.getContext('2d'); g.imageSmoothingEnabled = from.width >= 480; g.drawImage(from, 0, 0, to.width, to.height);
  const blob = await new Promise((ok) => to.toBlob(ok, 'image/jpeg', 0.85));
  if (blob) await games.write(game.id, 'capa', blob);
}
