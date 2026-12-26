// Três propostas do lobo. Todas usam viewBox 0 0 200 200 e cores próprias,
// para que o ícone instalado e o desenho na tela sejam idênticos.
const poly = (pts, fill, extra = '') => `<polygon points="${pts}" fill="${fill}" stroke="${fill}" stroke-width=".6" ${extra}/>`;
const mirror = (inner) => `${inner}<g transform="matrix(-1 0 0 1 200 0)">${inner}</g>`;
const C = { night: '#040A20', deep: '#0A1E52', blue: '#0B3C9C', mid: '#1C66D6', sky: '#3697D6', ice: '#A9D3F2', snow: '#EAF5FF', eye: '#7FE9FF' };

function guardiao() {
  const half =
    poly('146,20 170,82 142,76 116,54', C.blue) + poly('146,20 170,82 159,77', C.sky) + poly('144,40 156,76 140,72 127,58', C.night) +
    poly('100,46 116,54 142,76 126,88 100,74', C.mid) + poly('142,76 170,82 176,104 150,104 126,88', C.blue) +
    poly('176,104 192,128 168,126 150,104', C.mid) + poly('168,126 184,152 158,146 146,120 150,104', C.ice) +
    poly('158,146 162,172 138,162 134,136 146,120', C.snow) + poly('138,162 134,184 118,176 122,152 134,136', C.ice) +
    poly('100,74 126,88 116,104 116,132 100,132', C.sky) + poly('126,88 150,104 146,120 134,122 116,104', C.deep) +
    poly('116,104 134,122 134,136 122,152 116,132', C.snow) +
    poly('100,132 116,132 126,150 120,168 100,172', C.snow) + poly('100,172 120,168 118,176 110,190 100,194', C.ice) +
    poly('117,107 144,102 137,113 125,114', C.eye) + poly('129,105 135,104 133,112 128,112', C.night);
  return mirror(half) + poly('82,132 118,132 113,147 100,155 87,147', C.night) + poly('90,135 110,135 105,140 95,140', C.sky) +
    '<path d="M100 154V165M100 165 84 171M100 165 116 171" fill="none" stroke="#040A20" stroke-width="3" stroke-linecap="round"/>';
}

function cacador() {
  return (
    poly('98,58 118,20 130,64 116,76', C.deep) + poly('118,20 130,64 123,62', C.sky) +
    poly('52,70 64,16 98,58 80,78', C.blue) + poly('66,36 86,60 72,68', C.night) + poly('64,16 98,58 91,57', C.sky) +
    poly('52,70 80,78 64,112 34,100', C.deep) + poly('34,100 64,112 56,138 10,130', C.blue) +
    poly('10,130 56,138 54,164 18,164', C.mid) + poly('18,164 54,164 72,196 34,190', C.blue) +
    poly('80,78 98,58 116,76 108,92', C.mid) + poly('116,76 130,64 146,84 144,94 108,92', C.sky) +
    poly('80,78 108,92 90,120 64,112', C.blue) + poly('64,112 90,120 84,148 56,138', C.ice) +
    poly('56,138 84,148 82,172 54,164', C.snow) + poly('54,164 82,172 100,198 72,196', C.ice) +
    poly('144,94 184,104 186,112 150,116 108,92', C.mid) + poly('90,120 108,92 150,116 124,132', C.snow) +
    poly('150,116 186,112 188,124 172,138 124,132', C.snow) + poly('90,120 124,132 122,144 84,148', C.ice) +
    poly('124,132 172,138 164,142 122,144', C.night) + poly('122,144 164,142 158,158 124,168 84,148', C.sky) +
    poly('84,148 124,168 112,184 82,172', C.ice) + poly('82,172 112,184 100,198', C.snow) +
    poly('172,101 190,103 196,112 190,124 178,118', '#12327A') + poly('178,104 189,106 191,111 181,110', C.sky) +
    poly('112,92 142,95 134,107 121,104', C.night) + poly('117,94 138,96 132,104 123,102', C.eye) + poly('126,95 131,96 130,103 126,102', C.night)
  );
}

function toca() {
  // A boca da toca tem o contorno do lobo: orelhas, juba e focinho são recortados na rocha.
  const rock =
    poly('100,0 134,4 140,24 116,60 100,64', C.mid) + poly('134,4 168,26 152,54 140,24', C.sky) +
    poly('168,26 188,66 156,80 152,54', C.mid) + poly('188,66 199,112 174,106 156,80', C.sky) +
    poly('199,112 197,158 162,132 174,106', C.mid) + poly('197,158 188,196 138,196 126,166 142,136 162,132', C.blue) +
    poly('138,196 100,196 100,184 126,166', C.deep);
  const face =
    poly('100,72 118,82 114,112 122,146 100,150', '#0A1A48') + poly('118,82 146,94 122,112 114,112', '#07123A');
  return (
    mirror(rock) +
    `<path d="M100 66 117 62 142 26 155 80 174 106 158 107 162 132 142 135 126 166 100 185 74 166 58 135 38 132 42 107 26 106 45 80 58 26 83 62Z" fill="${C.night}" stroke="${C.ice}" stroke-width="4" stroke-linejoin="round"/>` +
    mirror(face + poly('117,110 145,99 137,114 125,117', C.eye)) +
    poly('84,146 116,146 110,159 100,165 90,159', C.sky)
  );
}

export const WOLVES = [
  { id: 'toca', name: 'Toca', note: 'A entrada da caverna tem a forma do lobo.', draw: toca },
  { id: 'guardiao', name: 'Guardião', note: 'De frente, facetado, olhar direto.', draw: guardiao },
  { id: 'cacador', name: 'Caçador', note: 'De perfil, mais próximo do ícone anterior.', draw: cacador },
];
export const wolfById = (id) => WOLVES.find((w) => w.id === id) || WOLVES[0];
export const wolfSvg = (id, label = '') =>
  `<svg viewBox="0 0 200 200" class="wolf" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${wolfById(id).draw()}</svg>`;
