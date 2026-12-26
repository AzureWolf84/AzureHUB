// Rocha e paisagem geradas por semente fixa: o desenho é sempre o mesmo e não pesa no download.
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }
const tone = (t) => `fill="color-mix(in srgb,var(--rock-light) ${Math.round(t * 100)}%,var(--rock-dark))"`;

function rock(seed, flip) {
  const r = rng(seed), rows = 11, cols = 3, grid = [];
  for (let i = 0; i <= rows; i++) {
    const y = (900 / rows) * i, bulge = Math.abs(i / rows - 0.52) * 2;
    const reach = 120 + bulge ** 2 * 165 + (r() - 0.5) * 62;
    const line = [];
    for (let j = 0; j <= cols; j++) {
      const inner = j > 0 && j < cols;
      line.push([(reach * j) / cols + (inner ? (r() - 0.5) * 34 : 0), Math.max(0, Math.min(900, y + (i % rows && j ? (r() - 0.5) * 46 : 0)))]);
    }
    grid.push(line);
  }
  const at = ([x, y]) => `${(flip ? 300 - x : x).toFixed(1)},${y.toFixed(1)}`;
  let out = '', edge = '';
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
    const base = [0.03, 0.14, 0.42][j];
    for (const tri of r() > 0.5 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) out += `<polygon points="${tri.map(at).join(' ')}" ${tone(base + r() * [0.08, 0.2, 0.42][j])}/>`;
  }
  for (const line of grid) edge += `${at(line[cols])} `;
  return `${out}<polyline points="${edge}" fill="none" stroke="var(--rock-edge)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
}

function ridge(seed, y0, amp, step) {
  const r = rng(seed), pts = [];
  for (let x = -40, k = 0; x <= 1660; x += step * (0.7 + r() * 0.6), k++) pts.push([x, y0 - (k % 2 ? amp * (0.55 + r() * 0.45) : amp * r() * 0.25)]);
  return pts;
}
const area = (pts, fill) => `<polygon points="-60,1000 ${pts.map((p) => p.map((n) => n.toFixed(0)).join(',')).join(' ')} 1680,1000" fill="${fill}"/>`;
const caps = (pts) => pts.map((p, i) => {
  const a = pts[i - 1], b = pts[i + 1];
  if (!a || !b || p[1] >= a[1] || p[1] >= b[1]) return '';
  const mix = (q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], l = mix(a, 0.34), m = mix(b, 0.42);
  return `<polygon points="${[p, m, [p[0] + 14, m[1] - 16], [p[0] - 4, m[1] + 6], [p[0] - 16, l[1] - 8], l].map((q) => q.map((n) => n.toFixed(0)).join(',')).join(' ')}" fill="var(--snow)"/>`;
}).join('');

function pines(seed) {
  const r = rng(seed); let out = '';
  for (let i = 0; i < 46; i++) {
    const x = i * 36 + r() * 26 - 20, h = 46 + r() * 74, y = 905 + r() * 26, w = h * 0.3;
    out += `<path d="M${x.toFixed(0)} ${(y - h).toFixed(0)}l${(w * 0.55).toFixed(0)} ${(h * 0.45).toFixed(0)}h${(-w * 0.2).toFixed(0)}l${(w * 0.65).toFixed(0)} ${(h * 0.55).toFixed(0)}h${(-w * 2).toFixed(0)}l${(w * 0.65).toFixed(0)} ${(-h * 0.55).toFixed(0)}h${(-w * 0.2).toFixed(0)}z"/>`;
  }
  return `<g fill="var(--rock-dark)">${out}</g>`;
}

export function drawScene() {
  const r = rng(77); let stars = '';
  for (let i = 0; i < 90; i++) stars += `<circle class="star" cx="${(r() * 1600).toFixed(0)}" cy="${(r() * 560).toFixed(0)}" r="${(0.7 + r() * 1.5).toFixed(1)}" opacity="${(0.35 + r() * 0.65).toFixed(2)}"/>`;
  const far = ridge(12, 800, 250, 120), mid = ridge(31, 890, 170, 95);
  document.getElementById('land').innerHTML = stars + area(far, 'var(--far)') + caps(far) + area(mid, 'var(--mid)') + pines(5) + area(ridge(9, 965, 34, 150), 'var(--near)');
  document.getElementById('rock-l').innerHTML = rock(41, false);
  document.getElementById('rock-r').innerHTML = rock(97, true);
}
