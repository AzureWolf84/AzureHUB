// Botões na tela: desenho por console, toque preciso e vibração.
export const SYSTEM = {
  nes: { label: 'NES', ratio: '16/15', face: [['b', 'B'], ['a', 'A']] },
  gb: { label: 'Game Boy', ratio: '10/9', face: [['b', 'B'], ['a', 'A']] },
  gbc: { label: 'Game Boy Color', ratio: '10/9', face: [['b', 'B'], ['a', 'A']] },
  gba: { label: 'Game Boy Advance', ratio: '3/2', face: [['b', 'B'], ['a', 'A']], left: [['l', 'L']], right: [['r', 'R']] },
  snes: { label: 'Super Nintendo', ratio: '4/3', kind: 'diamond', face: [['x', 'X'], ['y', 'Y'], ['a', 'A'], ['b', 'B']], left: [['l', 'L']], right: [['r', 'R']] },
  // No controle virtual do libretro, A, B e C do Mega Drive são y, b, a; X, Y e Z são l, x, r.
  md: { label: 'Mega Drive', ratio: '4/3', kind: 'six', face: [['l', 'X'], ['x', 'Y'], ['r', 'Z'], ['y', 'A'], ['b', 'B'], ['a', 'C']], mode: 'Mode' },
  ps1: { label: 'PlayStation', ratio: '4/3', kind: 'diamond', face: [['x', '△', 'Triângulo'], ['y', '□', 'Quadrado'], ['a', '○', 'Círculo'], ['b', '✕', 'Xis']], left: [['l2', 'L2'], ['l', 'L1']], right: [['r', 'R1'], ['r2', 'R2']] },
};
const button = ([id, text, label = text]) => `<button type="button" class="k k-${id}" data-key="${id}" aria-label="${label}">${text}</button>`;
export function padsHtml(kind) {
  const s = SYSTEM[kind];
  const sh = s.left ? `<div class="sh"><div>${s.left.map(button).join('')}</div><div>${s.right.map(button).join('')}</div></div>` : '';
  return `${sh}<div class="dpad" role="group" aria-label="Direcional"><i data-dir="up">▲</i><i data-dir="left">◀</i><i data-dir="right">▶</i><i data-dir="down">▼</i></div>`
    + `<div class="ab ${s.kind || 'two'}">${s.face.map(button).join('')}</div><div class="mid">${button(['select', s.mode || 'Select'])}${button(['start', 'Start'])}</div>`;
}

// Direções pelo ângulo do dedo em relação ao centro. Cada eixo vale até 60° de distância dele, o que deixa
// 60° para cada direção reta e 30° para cada diagonal. O miolo não aciona nada.
export function directions(dx, dy, radius) {
  const d = Math.hypot(dx, dy);
  if (d < radius * 0.18) return [];
  const out = [];
  if (Math.abs(dx) > d * 0.5) out.push(dx < 0 ? 'left' : 'right');
  if (Math.abs(dy) > d * 0.5) out.push(dy < 0 ? 'up' : 'down');
  return out;
}

export const BUZZ = [['off', 'Vibração desligada', 0], ['low', 'Vibração fraca', 12], ['high', 'Vibração forte', 28]];

// press(tecla, origem, ligado); buzz() a cada acionamento novo. Devolve release() e off().
export function touchPads(pads, press, buzz) {
  const fingers = new Map(); // dedo -> { zone, keys }
  const set = (id, keys) => {
    const f = fingers.get(id); let fresh = false;
    for (const k of f.keys) if (!keys.includes(k)) press(k, id, false);
    for (const k of keys) if (!f.keys.includes(k)) { press(k, id, true); fresh = true; }
    f.keys = keys; if (fresh) buzz();
  };
  // O botão mais perto do dedo vale, com folga em volta; no meio de dois botões vizinhos, valem os dois.
  function nearest(x, y) {
    const near = [...pads.querySelectorAll('.k')].map((b) => {
      const r = b.getBoundingClientRect();
      const out = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      return { b, out, center: Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)), size: Math.min(r.width, r.height) };
    }).filter((c) => c.size && c.out < 14).sort((a, b) => a.out - b.out || a.center - b.center);
    if (!near.length) return [];
    const [one, two] = near, face = (c) => c.b.parentElement.classList.contains('ab');
    if (two && face(one) && face(two) && two.center - one.center < one.size * 0.18) return [one.b.dataset.key, two.b.dataset.key];
    return [one.b.dataset.key];
  }
  const read = (f, e) => {
    if (f.zone !== 'dpad') return nearest(e.clientX, e.clientY);
    const r = pads.querySelector('.dpad').getBoundingClientRect();
    return directions(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, r.width / 2);
  };
  const down = (e) => {
    e.preventDefault();
    if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
    // O dedo que começa no direcional continua nele até sair da tela, mesmo que escorregue para fora.
    fingers.set(e.pointerId, { zone: e.target.closest('.dpad') ? 'dpad' : 'buttons', keys: [] });
    set(e.pointerId, read(fingers.get(e.pointerId), e));
  };
  const move = (e) => { const f = fingers.get(e.pointerId); if (f) set(e.pointerId, read(f, e)); };
  const lift = (e) => { if (!fingers.has(e.pointerId)) return; set(e.pointerId, []); fingers.delete(e.pointerId); };
  const menu = (e) => e.preventDefault();
  pads.addEventListener('pointerdown', down); pads.addEventListener('contextmenu', menu);
  addEventListener('pointermove', move); addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  return {
    release: () => fingers.clear(),
    off: () => { removeEventListener('pointermove', move); removeEventListener('pointerup', lift); removeEventListener('pointercancel', lift); },
  };
}
