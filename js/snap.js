// Encaixe de janelas: metades, quartos e tela cheia, por arrasto ou teclado. Funções puras.
const EDGE = 16, CORNER = 96;

export function zoneAt(x, y, W, H) {
  const left = x <= EDGE, right = x >= W - EDGE;
  if (left || right) {
    const side = left ? 'l' : 'r';
    return y <= CORNER ? `t${side}` : y >= H - CORNER ? `b${side}` : left ? 'left' : 'right';
  }
  return y <= 4 ? 'max' : null;
}
export function zoneRect(zone, W, H) {
  const hw = Math.floor(W / 2), hh = Math.floor(H / 2);
  const x = /l$|^left$/.test(zone) ? 0 : hw, w = x ? W - hw : hw;
  if (zone === 'max') return { x: 0, y: 0, w: W, h: H };
  if (zone === 'left' || zone === 'right') return { x, y: 0, w, h: H };
  const y = zone.startsWith('t') ? 0 : hh;
  return { x, y, w, h: y ? H - hh : hh };
}
// Para onde cada seta leva a janela, a partir de onde ela está ('' = solta).
const NEXT = {
  ArrowLeft: { '': 'left', right: '', tr: 'tl', br: 'bl', max: 'left' },
  ArrowRight: { '': 'right', left: '', tl: 'tr', bl: 'br', max: 'right' },
  ArrowUp: { '': 'max', left: 'tl', right: 'tr', bl: 'left', br: 'right' },
  ArrowDown: { max: '', left: 'bl', right: 'br', tl: 'left', tr: 'right', '': 'min' },
};
export const nextZone = (zone, key) => (key in NEXT ? NEXT[key][zone] ?? zone : null);
