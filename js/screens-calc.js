// Calculadora. O histórico fica só neste aparelho.
import { evaluate, format } from './calc.js';
import { ICONS } from './icons.js';
import { esc } from './catalog.js';

const KEY = 'azure-den.calc';
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v.filter((x) => Array.isArray(x) && x.length === 2).slice(0, 20) : []; } catch { return []; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v.slice(0, 20))); } catch { /* sem histórico */ } };
const KEYS = [['C', 'clear', 'Limpar'], ['( )', 'paren', 'Parênteses'], ['%', '%', 'Porcentagem'], ['÷', '÷', 'Dividir'], '7', '8', '9', ['×', '×', 'Multiplicar'], '4', '5', '6', ['−', '−', 'Subtrair'], '1', '2', '3', ['+', '+', 'Somar'], '0', ',', ['⌫', 'back', 'Apagar'], ['=', '=', 'Igual']];

export const calcScreen = {
  title: 'Calculadora', icon: ICONS.calculadora, size: [360, 640],
  html: () => `<div class="calc"><input type="text" inputmode="none" data-expr aria-label="Conta" autocomplete="off" spellcheck="false" maxlength="200"><p class="result" data-result aria-live="polite">&nbsp;</p>
    <div class="keys">${KEYS.map((k) => { const [t, v, name] = Array.isArray(k) ? k : [k, k, k]; return `<button type="button" data-k="${v}" aria-label="${name}" class="${'÷×−+='.includes(v) ? 'op' : ''}">${t}</button>`; }).join('')}</div>
    <div class="row"><button type="button" class="btn alt small" data-copy>Copiar resultado</button><button type="button" class="btn alt small" data-wipe>Limpar histórico</button></div><ul class="lines" data-log></ul></div>`,
  wire(el, ctx) {
    const root = el.querySelector('.calc'), input = root.querySelector('[data-expr]'), out = root.querySelector('[data-result]');
    let log = read();
    const draw = () => { root.querySelector('[data-log]').innerHTML = log.map(([a, b], i) => `<li><button type="button" class="link" data-use="${i}">${esc(a)} = <b>${esc(b)}</b></button></li>`).join(''); };
    const preview = () => { let v = ' '; try { if (input.value) v = format(evaluate(input.value)); } catch { /* ainda digitando */ } out.textContent = v; };
    const put = (t) => { const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a; input.setRangeText(t, a, b, 'end'); preview(); };
    const solve = () => {
      if (!input.value) return;
      try { const r = format(evaluate(input.value)); if (input.value !== r) { log = [[input.value, r], ...log]; write(log); draw(); } input.value = r; out.textContent = ' '; }
      catch (x) { out.textContent = x.message; }
    };
    const press = (k) => {
      if (k === '=') solve();
      else if (k === 'clear') { input.value = ''; preview(); }
      else if (k === 'back') { const a = input.selectionStart, b = input.selectionEnd; if (a === b && a) input.setRangeText('', a - 1, a, 'end'); else input.setRangeText('', a, b, 'end'); preview(); }
      else if (k === 'paren') { const t = input.value.slice(0, input.selectionStart), open = (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length; put(open > 0 && /[\d,%)]$/.test(t) ? ')' : '('); }
      else put(k);
    };
    root.querySelector('.keys').addEventListener('pointerdown', (e) => e.preventDefault());
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) press(b.dataset.k);
      else if (b.dataset.use) { input.value = log[+b.dataset.use][1]; preview(); }
      else if ('wipe' in b.dataset) { log = []; write(log); draw(); }
      else if ('copy' in b.dataset) { try { await navigator.clipboard.writeText(out.textContent.trim() || input.value); ctx.toast('Copiado'); } catch { ctx.toast('O navegador não permitiu copiar'); } }
    });
    input.addEventListener('input', preview);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); solve(); }
      else if (e.key === '*') { e.preventDefault(); put('×'); }
      else if (e.key === '/') { e.preventDefault(); put('÷'); }
      else if (e.key === '-') { e.preventDefault(); put('−'); }
    });
    draw(); input.focus({ preventScroll: true });
  },
};
