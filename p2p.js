import { supabase } from './supabase-client.js';

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
const MAX_DIRECT_BYTES = 5 * 1024 * 1024 * 1024;
const DEFAULT_CHUNK = 65536;
const MAX_CHUNK = 262144;
const WINDOW = 16;
const ACK_EVERY = 2;
const ACK_TIMEOUT_MS = 60000;
const PULL_TIMEOUT_MS = 20000;
const BUFFER_HIGH = 8 * 1024 * 1024;
const NOSW_MAX_BYTES = 200 * 1024 * 1024;

export class DirectLink {
  constructor({ roomId, myDeviceId, onFile, onDone, onState, onProgress, onError }) {
    this.roomId = roomId;
    this.me = myDeviceId;
    this.onFile = onFile || (() => {});
    this.onDone = onDone || (() => {});
    this.onState = onState || (() => {});
    this.onProgress = onProgress || (() => {});
    this.onError = onError || (() => {});
    this.pc = null;
    this.dc = null;
    this.peerId = null;
    this.incoming = null;
    this.sending = false;
    this.acked = 0;
    this.ackWaiter = null;
    this.rejected = null;
    this.wakeLock = null;
    this.channel = supabase.channel(`p2p:${roomId}`, { config: { broadcast: { self: false } } });
    this.ready = new Promise((resolve, reject) => {
      this.channel.on('broadcast', { event: 'signal' }, ({ payload }) => {
        this._onSignal(payload).catch((err) => this.onError(err.message));
      });
      this.channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve();
        else if (status === 'CHANNEL_ERROR') reject(new Error('canal p2p falhou'));
      });
    });
  }

  async _send(to, type, data) {
    await this.ready;
    await this.channel.send({ type: 'broadcast', event: 'signal', payload: { from: this.me, to, type, data } });
  }

  _newPc(peerId) {
    if (this.pc) { try { this.pc.close(); } catch (_) {} }
    clearTimeout(this.connectWatch);
    this.peerId = peerId;
    this.pc = new RTCPeerConnection({ iceServers: ICE });
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      if (s === 'connected') clearTimeout(this.connectWatch);
      this.onState(s);
      if (s === 'failed' || s === 'disconnected' || s === 'closed') this._releaseWake();
    };
    this.pc.ondatachannel = (e) => this._bindChannel(e.channel);
    return this.pc;
  }

  _waitGathering(pc) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(resolve, 4000);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); }
      });
    });
  }

  _stopOffering() {
    clearInterval(this.offerTimer);
    this.offerTimer = null;
  }

  async connect(peerId) {
    if (this.pc && this.pc.connectionState === 'connected') return;
    this._stopOffering();
    const pc = this._newPc(peerId);
    this._bindChannel(pc.createDataChannel('files', { ordered: true }));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this._waitGathering(pc);
    const sdp = pc.localDescription;
    this.onState('waiting');
    let attempts = 0;
    const send = () => this._send(peerId, 'offer', sdp).catch(() => {});
    send();
    this.offerTimer = setInterval(() => {
      if (pc.remoteDescription) { this._stopOffering(); return; }
      attempts++;
      if (attempts > 10) {
        this._stopOffering();
        try { pc.close(); } catch (_) {}
        this.onState('timeout');
        this.onError('Sem resposta do outro aparelho em 30 s. Confirme que o app está aberto no outro aparelho e que ele está na mesma rede.');
        return;
      }
      send();
    }, 3000);
  }

  async _onSignal(msg) {
    if (msg.to !== this.me) return;
    if (msg.type === 'offer') {
      const sdp = msg.data && msg.data.sdp;
      if (this.pc && this.peerId === msg.from && this.lastOfferSdp === sdp) {
        if (this.answerSdp) this._send(msg.from, 'answer', this.answerSdp).catch(() => {});
        return;
      }
      if (this.pc && this.peerId === msg.from && this.pc.connectionState === 'connected') return;
      this.lastOfferSdp = sdp;
      const pc = this._newPc(msg.from);
      await pc.setRemoteDescription(msg.data);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await this._waitGathering(pc);
      this.answerSdp = pc.localDescription;
      await this._send(msg.from, 'answer', this.answerSdp);
    } else if (msg.type === 'answer' && this.pc && !this.pc.remoteDescription) {
      await this.pc.setRemoteDescription(msg.data);
      this._stopOffering();
      clearTimeout(this.connectWatch);
      this.connectWatch = setTimeout(() => {
        if (this.pc && this.pc.connectionState !== 'connected') {
          this.onState('failed');
          this.onError('Não foi possível estabelecer a conexão direta. A rede bloqueia a comunicação entre os aparelhos. Tente na mesma rede Wi-Fi ou no hotspot do celular.');
        }
      }, 30000);
    }
  }

  _bindChannel(dc) {
    this.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = 1024 * 1024;
    dc.onopen = () => this.onState('connected');
    dc.onclose = () => this.onState('closed');
    dc.onmessage = (e) => this._onMessage(e.data);
  }

  _onMessage(data) {
    if (typeof data === 'string') {
      const m = JSON.parse(data);
      if (m.type === 'meta') return this._openIncoming(m);
      if (m.type === 'ack') return this._onAck(m.n);
      if (m.type === 'end') return this._endIncoming();
      if (m.type === 'reject') return this._onReject(m.msg);
      return;
    }
    if (this.incoming && !this.incoming.rejected) {
      this.incoming.lastActivity = Date.now();
      this.incoming.queue.push(data);
      this._drain();
    }
  }

  _openIncoming(m) {
    if (this.incoming) {
      this._sendJson({ type: 'reject', msg: 'Receptor já está recebendo outro arquivo.' });
      return;
    }
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!sw && m.size > NOSW_MAX_BYTES) {
      this.onError('Recarregue o Azure HUB no receptor para gravar arquivos grandes em disco.');
      this._sendJson({ type: 'reject', msg: 'Receptor sem gravação em disco. Recarregue o app.' });
      return;
    }
    const inc = {
      id: m.id, name: m.name, size: m.size, mode: sw ? 'sw' : 'mem',
      queue: [], received: 0, forwarded: 0, credits: 0, ended: false,
      parts: [], port: null, pullTimer: null
    };
    this.incoming = inc;
    if (inc.mode === 'sw') {
      const ch = new MessageChannel();
      inc.port = ch.port1;
      inc.port.onmessage = (ev) => {
        const t = ev.data && ev.data.type;
        if (t === 'ready') {
          if (!inc.ready) {
            inc.ready = true;
            this._triggerDownload(inc.id, inc.name);
          }
        } else if (t === 'pull') {
          clearTimeout(inc.pullTimer);
          inc.credits++;
          this._drain();
        } else if (t === 'cancel') {
          this._abortIncoming('Download cancelado no receptor.');
        }
      };
      sw.postMessage({ type: 'open', id: inc.id, name: inc.name, size: inc.size }, [ch.port2]);
      inc.pullTimer = setTimeout(() => {
        this._abortIncoming('O download não iniciou no receptor. Permita downloads deste site no Chrome e tente de novo.');
      }, PULL_TIMEOUT_MS);
    }
    inc.lastActivity = Date.now();
    inc.watch = setInterval(() => {
      if (this.incoming === inc && Date.now() - inc.lastActivity > 30000) {
        this._abortIncoming('Receptor sem dados por 30 s. O Chrome pode ter interrompido o download; confira o gerenciador de downloads.');
      }
    }, 5000);
    this._acquireWake();
  }

  _triggerDownload(id, name) {
    const a = document.createElement('a');
    a.href = `dl/${id}`;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  _drain() {
    const inc = this.incoming;
    if (!inc || inc.rejected) return;
    if (inc.mode === 'sw') {
      while (inc.credits > 0 && inc.queue.length) {
        const buf = inc.queue.shift();
        const n = buf.byteLength;
        inc.credits--;
        inc.port.postMessage({ type: 'chunk', buf }, [buf]);
        inc.received += n;
        inc.forwarded++;
        if (inc.forwarded % ACK_EVERY === 0 || inc.queue.length === 0) this._sendJson({ type: 'ack', n: inc.forwarded });
        this.onProgress('recv', inc.name, inc.received / inc.size);
      }
    } else {
      while (inc.queue.length) {
        const buf = inc.queue.shift();
        inc.parts.push(buf);
        inc.received += buf.byteLength;
        inc.forwarded++;
        if (inc.forwarded % ACK_EVERY === 0 || inc.queue.length === 0) this._sendJson({ type: 'ack', n: inc.forwarded });
        this.onProgress('recv', inc.name, inc.received / inc.size);
      }
    }
    if (inc.ended && inc.queue.length === 0) this._finishIncoming();
  }

  _endIncoming() {
    if (!this.incoming) return;
    this.incoming.ended = true;
    this._drain();
  }

  _finishIncoming() {
    const inc = this.incoming;
    clearTimeout(inc.pullTimer);
    clearInterval(inc.watch);
    if (inc.mode === 'sw') {
      inc.port.postMessage({ type: 'end' });
    } else {
      this.onFile(new Blob(inc.parts, { type: 'application/octet-stream' }), inc.name);
    }
    this.incoming = null;
    this.onDone(inc.name, inc.size);
    this._releaseWake();
  }

  _abortIncoming(msg, fromRemote) {
    const inc = this.incoming;
    if (!inc) return;
    clearTimeout(inc.pullTimer);
    clearInterval(inc.watch);
    if (inc.port) inc.port.postMessage({ type: 'abort' });
    this.incoming = null;
    if (!fromRemote) this._sendJson({ type: 'reject', msg: 'Receptor não conseguiu gravar o arquivo.' });
    this.onError(msg);
    this._releaseWake();
  }

  _onAck(n) {
    if (n > this.acked) this.acked = n;
    if (this.ackWaiter) {
      const w = this.ackWaiter;
      this.ackWaiter = null;
      w.resolve();
    }
  }

  _onReject(msg) {
    this.rejected = msg || 'Receptor recusou o arquivo.';
    if (this.ackWaiter) {
      const w = this.ackWaiter;
      this.ackWaiter = null;
      w.reject(new Error(this.rejected));
    }
    if (this.incoming) this._abortIncoming('O remetente cancelou o envio.', true);
  }

  _waitAck() {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.ackWaiter = null;
        reject(new Error('Sem confirmação do receptor. Verifique se o download foi permitido e se o app está aberto nos dois aparelhos.'));
      }, ACK_TIMEOUT_MS);
      this.ackWaiter = {
        resolve: () => { clearTimeout(t); resolve(); },
        reject: (e) => { clearTimeout(t); reject(e); }
      };
    });
  }

  _waitBufferLow() {
    return new Promise((resolve) => {
      const h = () => { this.dc.removeEventListener('bufferedamountlow', h); resolve(); };
      this.dc.addEventListener('bufferedamountlow', h);
    });
  }

  _sendJson(obj) {
    if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(obj));
  }

  async sendFile(file, onProgress, signal) {
    if (!this.isOpen()) throw new Error('Conexão direta não está aberta');
    if (this.sending) throw new Error('Já existe um envio em andamento');
    if (file.size > MAX_DIRECT_BYTES) throw new Error('Arquivo acima de 5 GB');

    this.sending = true;
    this.rejected = null;
    this.acked = 0;
    this.ackWaiter = null;
    await this._acquireWake();
    const onAbort = () => {
      this._sendJson({ type: 'reject', msg: 'Envio cancelado pelo remetente.' });
      this._onReject('Envio cancelado.');
    };
    if (signal) {
      if (signal.aborted) { this.sending = false; this._releaseWake(); throw new DOMException('Envio cancelado', 'AbortError'); }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const id = crypto.randomUUID();
      const chunk = Math.min(MAX_CHUNK, (this.pc && this.pc.sctp && this.pc.sctp.maxMessageSize) || DEFAULT_CHUNK);
      this._sendJson({ type: 'meta', id, name: file.name, size: file.size, mime: file.type });

      const pipeline = [];
      let readOff = 0;
      let seq = 0;
      let sent = 0;
      const fill = () => {
        while (pipeline.length < 3 && readOff < file.size) {
          const o = readOff;
          const e = Math.min(o + chunk, file.size);
          readOff = e;
          pipeline.push(file.slice(o, e).arrayBuffer());
        }
      };
      fill();
      while (pipeline.length) {
        if (this.rejected) throw new Error(this.rejected);
        while (seq - this.acked >= WINDOW) {
          await this._waitAck();
          if (this.rejected) throw new Error(this.rejected);
        }
        if (this.dc.bufferedAmount > BUFFER_HIGH) await this._waitBufferLow();
        const buf = await pipeline.shift();
        fill();
        this.dc.send(buf);
        seq++;
        sent += buf.byteLength;
        if (onProgress) onProgress(sent / file.size);
      }
      while (this.acked < seq) {
        await this._waitAck();
        if (this.rejected) throw new Error(this.rejected);
      }
      this._sendJson({ type: 'end', id });
      if (onProgress) onProgress(1);
    } finally {
      if (signal) signal.removeEventListener('abort', onAbort);
      this.sending = false;
      this._releaseWake();
    }
  }

  isOpen() { return !!this.dc && this.dc.readyState === 'open'; }

  async _acquireWake() {
    try { if ('wakeLock' in navigator && !this.wakeLock) this.wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {}
  }

  _releaseWake() {
    try { if (this.wakeLock) { this.wakeLock.release(); this.wakeLock = null; } } catch (_) {}
  }

  close() {
    this._releaseWake();
    if (this.incoming && this.incoming.port) this.incoming.port.postMessage({ type: 'abort' });
    this.incoming = null;
    try { this.dc && this.dc.close(); } catch (_) {}
    try { this.pc && this.pc.close(); } catch (_) {}
    supabase.removeChannel(this.channel);
  }
}
