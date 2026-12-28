// Tela do player: fila com o que está em Meus arquivos ou escolhido no aparelho.
import * as player from './player.js';
import * as files from './files.js';
import { ICONS } from './icons.js';
import { esc } from './catalog.js';

const REPEAT = { off: 'Repetir: não', all: 'Repetir: fila', one: 'Repetir: faixa' };
export const fromFiles = (nodes) => nodes.map((n) => ({ name: n.name, mime: n.mime, id: n.id, load: () => files.blobOf(n.id) }));

export const playerScreen = {
  title: 'Player', icon: ICONS.player, size: [480, 660],
  html: () => `<div class="player"><div class="stage" data-stage></div><h3 data-now></h3><p class="hint" data-error role="status"></p>
    <div class="row transport"><button type="button" class="btn alt" data-p="prev">Anterior</button><button type="button" class="btn" data-p="toggle">Tocar</button><button type="button" class="btn alt" data-p="next">Próxima</button></div>
    <div class="row"><button type="button" class="btn alt small" data-p="shuffle" aria-pressed="false">Aleatório</button><button type="button" class="btn alt small" data-p="repeat">Repetir: não</button><button type="button" class="btn alt small" data-p="clear">Limpar fila</button></div>
    <div class="row"><button type="button" class="btn small" data-p="all">Tocar Meus arquivos</button><label class="btn alt small file">Escolher do aparelho<input type="file" multiple accept="audio/*,video/*" data-pick></label></div>
    <ol class="queue" data-queue></ol></div>`,
  wire(el, ctx) {
    const root = el.querySelector('.player'), $ = (s) => root.querySelector(s);
    player.mount($('[data-stage]'));
    const draw = () => {
      const s = player.state(), v = player.media();
      $('[data-stage]').classList.toggle('audio', !s.video); $('[data-stage]').hidden = s.at < 0;
      v.setAttribute('aria-label', s.name || 'Player');
      $('[data-now]').textContent = s.name || 'Nada na fila';
      $('[data-error]').textContent = s.error;
      $('[data-p=toggle]').textContent = s.playing ? 'Pausar' : 'Tocar';
      $('[data-p=shuffle]').setAttribute('aria-pressed', s.shuffle);
      $('[data-p=repeat]').textContent = REPEAT[s.repeat];
      $('[data-queue]').innerHTML = s.queue.map((n, i) => `<li><button type="button" data-jump="${i}"${i === s.at ? ' aria-current="true"' : ''}>${esc(n)}</button></li>`).join('');
    };
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.jump) return player.jump(+b.dataset.jump);
      const act = b.dataset.p;
      if (act === 'prev') player.prev(); else if (act === 'next') player.next(); else if (act === 'toggle') player.toggle();
      else if (act === 'shuffle') player.toggleShuffle(); else if (act === 'repeat') player.cycleRepeat(); else if (act === 'clear') player.clear();
      else if (act === 'all') {
        const list = await files.all();
        const found = list.filter((n) => n.type === 'file' && files.alive(list, n.id) && player.isMedia(n.name, n.mime)).sort((a, z) => a.name.localeCompare(z.name, 'pt-BR', { numeric: true }));
        if (found.length) player.play(fromFiles(found)); else ctx.toast('Não há música nem vídeo em Meus arquivos');
      }
    });
    root.addEventListener('change', (e) => {
      if (!e.target.matches('[data-pick]')) return;
      const picked = [...e.target.files].filter((f) => player.isMedia(f.name, f.type)); e.target.value = '';
      if (picked.length) player.add(picked.map((f) => ({ name: f.name, mime: f.type, load: async () => f }))); else ctx.toast('Nenhum áudio ou vídeo escolhido');
    });
    const off = player.onChange(draw); draw();
    return () => { off(); player.release(); };
  },
};
