// Contas da calculadora. Analisador próprio: nada do que se digita é executado como código.
const OPS = { '+': 1, '-': 1, '*': 2, '/': 2 };
const clean = (v) => Number(v.toPrecision(12));
export function evaluate(text) {
  const src = String(text).replace(/\s/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\./g, '').replace(/,/g, '.');
  let i = 0;
  const peek = () => src[i];
  const fail = () => { throw new Error('Conta incompleta'); };
  function number() {
    const m = /^(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?/.exec(src.slice(i));
    if (!m) fail();
    i += m[0].length; return Number(m[0]);
  }
  // Devolve o valor e se veio com %, porque "200+10%" soma dez por cento de 200.
  function unit() {
    if (peek() === '-') { i++; const u = unit(); return { v: -u.v, pct: u.pct }; }
    if (peek() === '+') { i++; return unit(); }
    let v;
    if (peek() === '(') { i++; v = expr(1); if (peek() === ')') i++; else if (i < src.length) fail(); }
    else v = number();
    let pct = false;
    while (peek() === '%') { i++; pct = true; v /= 100; }
    return { v, pct };
  }
  function expr(min) {
    let left = unit(), v = left.v, lone = left.pct;
    while (OPS[peek()] >= min) {
      const op = src[i++];
      if (OPS[op] === 2) { const r = unit().v; if (op === '/' && r === 0) throw new Error('Não dá para dividir por zero'); v = op === '*' ? v * r : v / r; lone = false; continue; }
      // Soma e subtração: resolve antes o lado direito (× e ÷ têm prioridade).
      const start = i, first = unit(); let r = first.v, pct = first.pct;
      while (OPS[peek()] === 2) { const o = src[i++], x = unit().v; if (o === '/' && x === 0) throw new Error('Não dá para dividir por zero'); r = o === '*' ? r * x : r / x; pct = false; }
      if (start === i) fail();
      const add = pct ? v * r : r;
      v = op === '+' ? v + add : v - add; lone = false;
    }
    return v;
  }
  const v = expr(1);
  if (i !== src.length || !Number.isFinite(v)) fail();
  return clean(v);
}
export const format = (v) => (Math.abs(v) >= 1e15 || (v && Math.abs(v) < 1e-9) ? String(v).replace('.', ',') : v.toLocaleString('pt-BR', { maximumFractionDigits: 10 }));
