import { supabase } from './supabase-client.js';

const CHUNK = 16 * 1024;
const LOW_WATER = 256 * 1024;
const HIGH_WATER = 1024 * 1024;
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

export class DirectLink {
  constructor({ roomId, myDeviceId, onFile, onState, onProgress }) {
    this.roomId = roomId;
    this.me = myDeviceId;
    this.onFile = onFile;
    this.onState = onState || (() => {});
    this.onProgress = onProgress || (() => {});
    this.pc = null;
    this.dc = null;
    this.peerId = null;
    this.incoming = null;
    this.wakeLock = null;
    this.channel = supabase.channel(`p2p:${roomId}`, { config: { broadcast: { self: false } } });
    this.ready = new Promise((resolve, reject) => {
      this.channel.on('broadcast', { event: 'signal' }, ({ payload }) => this._onSignal(payload));
      this.channel.subscribe((status) => (status === 'SUBSCRIBED' ? resolve() : status === 'CHANNEL_ERROR' ? reject(new Error('canal p2p falhou')) : null));
    });
  }

  async _send(to, type, data) {
    await this.ready;
    await this.channel.send({ type: 'broadcast', event: 'signal', payload: { from: this.me, to, type, data } });
  }

  _newPc(peerId) {
    this.peerId = peerId;
    this.pc = new RTCPeerConnection({ iceServers: ICE });
    this.pc.onicecandidate = (e) => { if (e.candidate) this._send(peerId, 'ice', e.candidate); };
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      this.onState(s);
      if (s === 'failed' || s === 'disconnected' || s === 'closed') this._releaseWake();
    };
    this.pc.ondatachannel = (e) => this._bindChannel(e.channel);
    return this.pc;
  }

  async connect(peerId) {
    const pc = this._newPc(peerId);
    this._bindChannel(pc.createDataChannel('files', { ordered: true }));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this._send(peerId, 'offer', pc.localDescription);
    this.onState('connecting');
  }

  async _onSignal(msg) {
    if (msg.to !== this.me) return;
    if (msg.type === 'offer') {
      if (this.pc && this.pc.connectionState === 'connected') return;
      const pc = this._newPc(msg.from);
      await pc.setRemoteDescription(msg.data);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await this._send(msg.from, 'answer', pc.localDescription);
    } else if (msg.type === 'answer' && this.pc) {
      await this.pc.setRemoteDescription(msg.data);
    } else if (msg.type === 'ice' && this.pc) {
      try { await this.pc.addIceCandidate(msg.data); } catch (_) {}
    }
  }

  _bindChannel(dc) {
    this.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = LOW_WATER;
    dc.onopen = () => { this.onState('connected'); };
    dc.onclose = () => this.onState('closed');
    dc.onmessage = (e) => this._onMessage(e.data);
  }

  _onMessage(data) {
    if (typeof data === 'string') {
      const m = JSON.parse(data);
      if (m.type === 'meta') {
        this.incoming = { id: m.id, name: m.name, size: m.size, parts: [], received: 0 };
        this.onProgress('recv', m.name, 0);
      } else if (m.type === 'end' && this.incoming) {
        const blob = new Blob(this.incoming.parts, { type: m.mime || 'application/octet-stream' });
        this.onFile(blob, this.incoming.name);
        this.incoming = null;
        this._releaseWake();
      }
      return;
    }
    if (this.incoming) {
      this.incoming.parts.push(data);
      this.incoming.received += data.byteLength;
      this.onProgress('recv', this.incoming.name, this.incoming.received / this.incoming.size);
    }
  }

  async sendFile(file, onProgress) {
    if (!this.dc || this.dc.readyState !== 'open') throw new Error('Conexão direta não está aberta');
    await this._acquireWake();
    const id = crypto.randomUUID();
    this.dc.send(JSON.stringify({ type: 'meta', id, name: file.name, size: file.size, mime: file.type }));
    let offset = 0;
    while (offset < file.size) {
      if (this.dc.bufferedAmount > HIGH_WATER) {
        await new Promise((res) => {
          const h = () => { this.dc.removeEventListener('bufferedamountlow', h); res(); };
          this.dc.addEventListener('bufferedamountlow', h);
        });
      }
      const slice = file.slice(offset, offset + CHUNK);
      this.dc.send(await slice.arrayBuffer());
      offset += slice.size;
      onProgress && onProgress(offset / file.size);
    }
    this.dc.send(JSON.stringify({ type: 'end', id, mime: file.type }));
    this._releaseWake();
  }

  isOpen() { return !!this.dc && this.dc.readyState === 'open'; }

  async _acquireWake() {
    try { if ('wakeLock' in navigator) this.wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {}
  }
  _releaseWake() {
    try { if (this.wakeLock) { this.wakeLock.release(); this.wakeLock = null; } } catch (_) {}
  }

  close() {
    this._releaseWake();
    try { this.dc && this.dc.close(); } catch (_) {}
    try { this.pc && this.pc.close(); } catch (_) {}
    supabase.removeChannel(this.channel);
  }
}
