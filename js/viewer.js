// Abre um arquivo dentro do Den: imagem, vídeo, áudio, texto e PDF.
import { ICONS } from './icons.js';
import { esc } from './catalog.js';

const TEXT = /\.(txt|md|csv|json|log|xml|html?|js|mjs|css|ya?ml|ini|srt|vtt)$/i;
export function kindOf(name, mime = '') {
  if (/^image\//.test(mime) || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(name)) return 'image';
  if (/^video\//.test(mime) || /\.(mp4|webm|mov|m4v)$/i.test(name)) return 'video';
  if (/^audio\//.test(mime) || /\.(mp3|m4a|ogg|opus|wav|flac|aac)$/i.test(name)) return 'audio';
  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  return /^text\//.test(mime) || /json|xml/.test(mime) || TEXT.test(name) ? 'text' : '';
}
// O navegador decide pelo tipo, e um arquivo salvo nem sempre traz o certo.
const TYPES = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

async function pdf(box, blob, live) {
  const lib = await import('./vendor/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await lib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false, useSystemFonts: true }).promise;
  if (!live()) return doc.destroy();
  box.innerHTML = `<div class="pager"><button type="button" class="btn alt small" data-p="-1">Anterior</button><span role="status"></span><button type="button" class="btn alt small" data-p="1">Próxima</button><button type="button" class="btn alt small" data-zoom>Ampliar</button></div><div class="page"><canvas></canvas></div>`;
  const canvas = box.querySelector('canvas'), label = box.querySelector('[role=status]');
  let n = 1, zoom = 1, task = null;
  const draw = async () => {
    const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), width = box.querySelector('.page').clientWidth * zoom;
    // Limite de pixels: página gigante não derruba o aparelho.
    const scale = Math.min((width / base.width) * Math.min(devicePixelRatio, 2), Math.sqrt(12e6 / (base.width * base.height))), view = page.getViewport({ scale });
    task?.cancel(); canvas.width = view.width; canvas.height = view.height; canvas.style.width = `${width}px`;
    task = page.render({ canvasContext: canvas.getContext('2d'), viewport: view });
    label.textContent = `${n} de ${doc.numPages}`;
    for (const b of box.querySelectorAll('[data-p]')) b.disabled = n + Number(b.dataset.p) < 1 || n + Number(b.dataset.p) > doc.numPages;
    try { await task.promise; canvas.dataset.page = String(n); } catch (e) { if (e?.name !== 'RenderingCancelledException') throw e; }
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.p) { n = Math.min(Math.max(n + Number(b.dataset.p), 1), doc.numPages); box.querySelector('.page').scrollTop = 0; }
    else if ('zoom' in b.dataset) { zoom = zoom === 1 ? 2 : 1; b.textContent = zoom === 1 ? 'Ampliar' : 'Reduzir'; }
    else return;
    draw();
  });
  await draw();
  return () => doc.destroy();
}

export function download(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 600000);
}
export function view(name, blob) {
  const kind = kindOf(name, blob.type), d = document.createElement('dialog');
  let url = '', stop = null, open = true;
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' }), share = !!navigator.canShare?.({ files: [file] });
  d.className = 'viewer'; d.setAttribute('aria-label', name);
  d.innerHTML = `<div class="head"><h2>${esc(name)}</h2>${share ? '<button type="button" class="btn alt small" data-share>Compartilhar</button>' : ''}<button type="button" class="btn alt small" data-get>Baixar</button><button type="button" class="wm" data-x aria-label="Fechar">${ICONS.close}</button></div><div class="content"><p>Abrindo</p></div>`;
  const box = d.querySelector('.content');
  d.addEventListener('close', () => { open = false; stop?.(); if (url) URL.revokeObjectURL(url); d.remove(); });
  d.querySelector('.head').addEventListener('click', (e) => {
    if (e.target.closest('[data-x]')) d.close();
    else if (e.target.closest('[data-get]')) download(name, blob);
    else if (e.target.closest('[data-share]')) navigator.share({ files: [file] }).catch(() => {});
  });
  document.body.append(d); d.showModal();
  (async () => {
    // HTML e afins nunca são executados: aparecem como texto. Os demais tipos só podem ser baixados.
    if (kind === 'image' || kind === 'video' || kind === 'audio') {
      url = URL.createObjectURL(kind === 'image' && !blob.type ? new Blob([blob], { type: TYPES[name.split('.').pop().toLowerCase()] || '' }) : blob);
      const el = document.createElement(kind === 'image' ? 'img' : kind); el.src = url; if (kind === 'image') el.alt = name; else { el.controls = true; el.playsInline = true; }
      el.addEventListener('error', () => { box.innerHTML = '<p>Este formato não abre no navegador. Use Baixar.</p>'; });
      box.replaceChildren(el);
    } else if (kind === 'text') {
      const pre = document.createElement('pre'); pre.textContent = await blob.slice(0, 200000).text(); box.replaceChildren(pre);
      if (blob.size > 200000) box.insertAdjacentHTML('beforeend', '<p class="hint">Mostrando o começo. Baixe para ver tudo.</p>');
    } else if (kind === 'pdf') {
      stop = await pdf(box, blob, () => open);
    } else box.innerHTML = '<p>Este tipo não abre dentro do Den. Use Baixar ou Compartilhar.</p>';
  })().catch(() => { box.innerHTML = '<p>Não foi possível abrir este arquivo. Use Baixar.</p>'; });
}
