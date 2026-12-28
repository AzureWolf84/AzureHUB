// Foto, vídeo e gravação de voz. Tudo vai para a pasta "Capturas" de Meus arquivos, neste aparelho.
import * as files from './files.js';
import { ICONS } from './icons.js';
import { goTo } from './screens-mine.js';

export const FOLDER = 'Capturas';
async function folder() {
  const found = (await files.all()).find((n) => n.type === 'folder' && !n.trashed && n.parent === '' && n.name === FOLDER);
  return (found || await files.mkdir('', FOLDER)).id;
}
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}h${pad(d.getMinutes())}m${pad(d.getSeconds())}`;
const pick = (list) => (window.MediaRecorder && list.find((t) => MediaRecorder.isTypeSupported(t))) || '';
const denied = (e) => (e?.name === 'NotAllowedError' ? 'Permissão negada. Libere nas configurações do site.' : e?.name === 'NotFoundError' ? 'Este aparelho não tem o que foi pedido (câmera ou microfone).' : 'Não foi possível abrir. Outro app pode estar usando.');

export const cameraScreen = {
  title: 'Câmera e voz', icon: ICONS.camera, size: [520, 680],
  html: () => `<div class="capture"><fieldset class="seg" aria-label="Modo">${[['photo', 'Foto'], ['video', 'Vídeo'], ['voice', 'Voz']].map(([v, t]) => `<label class="choice"><input type="radio" name="cap" value="${v}" id="cap-${v}"${v === 'photo' ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
    <video data-view muted playsinline autoplay hidden></video><p class="clockrec" data-time hidden>00:00</p>
    <div class="row"><button type="button" class="btn" data-c="start">Ligar câmera</button><button type="button" class="btn alt" data-c="flip" hidden>Virar</button><button type="button" class="btn alt" data-c="off" hidden>Desligar</button></div>
    <p data-state role="status"></p><div class="row"><button type="button" class="btn alt small" data-c="open">Abrir Capturas</button></div></div>`,
  wire(el, ctx) {
    const root = el.querySelector('.capture'), $ = (s) => root.querySelector(s), view = $('[data-view]');
    let mode = 'photo', facing = 'environment', stream = null, rec = null, timer = 0, alive = true, opening = false, saved = '';
    const say = (t) => { $('[data-state]').textContent = t; };
    const paint = () => {
      const on = !!stream, recording = !!rec;
      $('[data-c=start]').textContent = mode === 'voice' ? (recording ? 'Parar e salvar' : 'Gravar voz') : !on ? 'Ligar câmera' : mode === 'photo' ? 'Tirar foto' : recording ? 'Parar e salvar' : 'Gravar vídeo';
      $('[data-c=flip]').hidden = !on || mode === 'voice' || recording; $('[data-c=off]').hidden = !on || mode === 'voice' || recording;
      view.hidden = !on || mode === 'voice'; $('[data-time]').hidden = !recording;
      for (const r of root.querySelectorAll('[name=cap]')) r.disabled = recording;
    };
    const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; view.srcObject = null; };
    async function open(constraints) {
      stop(); opening = true;
      try {
        const s = await navigator.mediaDevices.getUserMedia(constraints);
        if (!alive) { s.getTracks().forEach((t) => t.stop()); return false; }
        stream = s; say(''); return true;
      } catch (e) { say(denied(e)); return false; } finally { opening = false; }
    }
    const camera = async () => {
      if (await open({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: mode === 'video' })) view.srcObject = stream;
      paint();
    };
    async function keep(name, blob) {
      try { await files.add(await folder(), name, blob); saved = name; if (alive) say(`Salvo em ${FOLDER}: ${name}`); else ctx.toast(`Gravação salva em ${FOLDER}`); }
      catch (x) { const m = x.message || 'Não foi possível salvar'; if (alive) say(m); else ctx.toast(m); }
    }
    function shoot() {
      const c = document.createElement('canvas'); c.width = view.videoWidth; c.height = view.videoHeight;
      if (!c.width) return say('A câmera ainda está abrindo.');
      c.getContext('2d').drawImage(view, 0, 0);
      c.toBlob((b) => (b ? keep(`Foto ${stamp()}.jpg`, b) : say('Não foi possível gerar a foto')), 'image/jpeg', 0.92);
    }
    function record() {
      const voice = mode === 'voice', type = pick(voice ? ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'] : ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']);
      if (!window.MediaRecorder) return say('Este navegador não grava.');
      const chunks = []; let size = 0, seconds = 0;
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      r.ondataavailable = (e) => { if (!e.data.size) return; chunks.push(e.data); size += e.data.size; if (size > files.MAX * 0.95 && r.state === 'recording') { r.stop(); ctx.toast('Limite de 500 MB: gravação encerrada'); } };
      r.onstop = async () => {
        clearInterval(timer); rec = null;
        const mime = (r.mimeType || type || (voice ? 'audio/webm' : 'video/webm')).split(';')[0], ext = mime.includes('mp4') ? (voice ? 'm4a' : 'mp4') : mime.includes('ogg') ? 'ogg' : 'webm';
        if (voice || !alive) stop();
        if (alive) paint();
        if (chunks.length) await keep(`${voice ? 'Voz' : 'Vídeo'} ${stamp()}.${ext}`, new Blob(chunks, { type: mime }));
      };
      r.start(1000); rec = r;
      $('[data-time]').textContent = '00:00';
      timer = setInterval(() => { seconds++; $('[data-time]').textContent = `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`; }, 1000);
      say('Gravando'); paint();
    }
    root.addEventListener('change', async (e) => {
      if (e.target.name !== 'cap') return;
      mode = e.target.value; say('');
      if (mode === 'voice') stop(); else if (stream) return camera();
      paint();
    });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-c]'); if (!b || opening) return;
      const c = b.dataset.c;
      if (c === 'flip') { facing = facing === 'user' ? 'environment' : 'user'; return camera(); }
      if (c === 'off') { stop(); paint(); return; }
      if (c === 'open') { const list = await files.all(), f = list.find((n) => n.type === 'folder' && !n.trashed && n.parent === '' && n.name === FOLDER); if (!f) return ctx.toast('Ainda não há capturas'); goTo(f.id); ctx.open('arquivos'); return; }
      if (rec) return rec.stop();
      if (mode === 'voice') { if (await open({ audio: true })) record(); return; }
      if (!stream) return camera();
      if (mode === 'photo') shoot(); else record();
    });
    paint();
    // Fechar a tela durante a gravação encerra e salva.
    return () => { alive = false; clearInterval(timer); if (rec && rec.state !== 'inactive') rec.stop(); else stop(); };
  },
};
