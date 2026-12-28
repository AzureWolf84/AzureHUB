// Editor de texto do Den. Só abre o que é texto UTF-8, para nunca estragar outro arquivo ao salvar.
import { esc } from './catalog.js';
import { kindOf } from './viewer.js';

export const EDIT_MAX = 2e6;
export const editable = (name, mime, size) => size <= EDIT_MAX && (kindOf(name, mime) === 'text' || (!name.includes('.') && !mime));
export async function textOf(blob) {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await blob.arrayBuffer()); }
  catch { throw new Error('Este arquivo não é texto UTF-8. Editar aqui poderia estragá-lo.'); }
}
// save(texto) grava; o editor só fecha sem perguntar quando não há mudança pendente.
export function edit(name, text, save, ctx) {
  const d = document.createElement('dialog'); d.className = 'viewer editor'; d.setAttribute('aria-label', `Editar ${name}`);
  d.innerHTML = `<div class="head"><h2>${esc(name)}</h2><button type="button" class="btn small" data-e="save">Salvar</button><button type="button" class="btn alt small" data-e="close">Fechar</button></div>
    <textarea aria-label="Texto de ${esc(name)}" spellcheck="true"></textarea><p class="hint" role="status"></p>`;
  const area = d.querySelector('textarea'), note = d.querySelector('[role=status]'), close = d.querySelector('[data-e=close]');
  // A caixa de texto do navegador troca CRLF por LF: guarda o padrão do arquivo para devolver igual.
  const crlf = text.includes('\r\n');
  area.value = text;
  let saved = area.value, asked = false, busy = false;
  const dirty = () => area.value !== saved;
  const leave = () => {
    if (!dirty() || asked) { d.close(); return; }
    asked = true; close.textContent = 'Descartar mudanças'; note.textContent = 'Há mudanças sem salvar.';
  };
  area.addEventListener('input', () => { asked = false; close.textContent = 'Fechar'; note.textContent = ''; });
  d.addEventListener('cancel', (e) => { e.preventDefault(); leave(); });
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', async (e) => {
    const what = e.target.closest('[data-e]')?.dataset.e;
    if (what === 'close') leave();
    else if (what === 'save' && !busy) {
      busy = true;
      const now = area.value;
      try { await save(crlf ? now.replace(/\n/g, '\r\n') : now); saved = now; asked = false; close.textContent = 'Fechar'; note.textContent = 'Salvo.'; }
      catch (x) { note.textContent = x?.message || 'Não foi possível salvar.'; ctx?.toast(note.textContent); }
      busy = false;
    }
  });
  document.body.append(d); d.showModal(); area.focus(); area.setSelectionRange(0, 0);
}
