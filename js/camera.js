// Câmera ao vivo, de um aparelho para outro, sem passar pelo servidor e sem som.
// Só liga com toque no aparelho que filma: ninguém a aciona de fora.
import * as acc from './account.js';
import { gathered, ICE } from './direct.js';

export const cam = { mode: '', state: '', peer: '', stream: null, note: '' };
export const offers = new Map();   // convites de quem quer mostrar a câmera para este aparelho
let pc = null, turn = 0, paint = () => {};
export const onCamera = (fn) => { paint = fn; return () => { if (paint === fn) paint = () => {}; }; };
const set = (change) => { Object.assign(cam, change); paint(); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function stop(note = '') {
  turn++;
  if (cam.mode === 'filmando') cam.stream?.getTracks().forEach((t) => t.stop());
  pc?.close(); pc = null;
  set({ mode: '', state: '', peer: '', stream: null, note });
}
function watchLink(mine, channel) {
  const over = () => { if (mine === turn) stop('A transmissão terminou.'); };
  channel.addEventListener('close', over);
  pc.addEventListener('connectionstatechange', () => { if (mine !== turn) return; if (pc.connectionState === 'connected') set({ state: 'ao vivo' }); if (['failed', 'closed'].includes(pc.connectionState)) over(); });
}
export async function share(to, peer, facing = 'environment') {
  stop(); const mine = turn;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 } }, audio: false }); } catch { return set({ note: 'O navegador não liberou a câmera.' }); }
  if (mine !== turn) return stream.getTracks().forEach((t) => t.stop());
  set({ mode: 'filmando', state: 'aguardando', peer, stream });
  try {
    pc = new RTCPeerConnection({ iceServers: ICE });
    for (const t of stream.getTracks()) pc.addTrack(t, stream);
    watchLink(mine, pc.createDataChannel('camera'));
    await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
    const sid = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
    await acc.rtcOffer(sid, to, pc.localDescription.sdp);
    for (let i = 0; i < 100; i++) {
      await sleep(3000); if (mine !== turn) return;
      const answer = await acc.rtcPoll(sid);
      if (mine !== turn) return;
      if (answer) return void await pc.setRemoteDescription({ type: 'answer', sdp: answer });
    }
    stop('Ninguém abriu a transmissão. A câmera foi desligada.');
  } catch (e) { if (mine === turn) stop(acc.why(e)); }
}
export async function watch(sid) {
  const offer = offers.get(sid); if (!offer) return;
  offers.delete(sid); stop(); const mine = turn;
  set({ mode: 'assistindo', state: 'conectando', peer: offer.peer });
  try {
    pc = new RTCPeerConnection({ iceServers: ICE });
    pc.addEventListener('track', (e) => { if (mine === turn) set({ stream: e.streams[0] }); });
    pc.addEventListener('datachannel', (e) => watchLink(mine, e.channel));
    pc.addEventListener('connectionstatechange', () => { if (mine === turn && pc.connectionState === 'connected') set({ state: 'ao vivo' }); });
    await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
    await acc.rtcAnswer(sid, pc.localDescription.sdp);
    setTimeout(() => { if (mine === turn && cam.state !== 'ao vivo') stop('Essa transmissão já acabou.'); }, 20000);
  } catch (e) { if (mine === turn) stop(acc.why(e)); }
}
export function offered(offer, peer) {
  if (offers.has(offer.sid) || Date.now() - offer.at > 5 * 60e3) return;
  offers.set(offer.sid, { ...offer, peer }); paint();
  setTimeout(() => { if (offers.delete(offer.sid)) paint(); }, Math.max(0, offer.at + 5 * 60e3 - Date.now()));
}
