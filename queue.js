import { sendFile as relaySend, formatBytes, MAX_RELAY_BYTES } from './transfers.js';

const MAX_ITEM_BYTES = 5 * 1024 * 1024 * 1024;

export class SendQueue {
  constructor({ getLink, getRoomId, getTargetId, onChange, onNotify }) {
    this.getLink = getLink;
    this.getRoomId = getRoomId;
    this.getTargetId = getTargetId;
    this.onChange = onChange || (() => {});
    this.onNotify = onNotify || (() => {});
    this.items = [];
    this.running = false;
    this.seq = 0;
  }

  add(files) {
    for (const f of files) {
      const it = { id: ++this.seq, file: f, status: 'aguardando', progress: 0, error: '', path: '', ctrl: null };
      if (f.size > MAX_ITEM_BYTES) { it.status = 'erro'; it.error = 'acima de 5 GB'; }
      this.items.push(it);
    }
    this.onChange();
    this._run();
  }

  _run() {
    if (this.running) return;
    this.running = true;
    this._loop().finally(() => { this.running = false; this.onChange(); });
  }

  async _loop() {
    let next;
    while ((next = this.items.find((i) => i.status === 'aguardando'))) {
      await this._sendOne(next);
    }
  }

  async _sendOne(it) {
    const link = this.getLink();
    const target = this.getTargetId();
    it.status = 'enviando';
    it.progress = 0;
    it.error = '';
    it.ctrl = new AbortController();
    this.onChange();
    try {
      if (link && link.isOpen()) {
        it.path = 'direto';
        await link.sendFile(it.file, (p) => { it.progress = p; this.onChange(); }, it.ctrl.signal);
      } else {
        if (it.file.size > MAX_RELAY_BYTES) throw new Error('sem conexão direta: acima de 50 MB exige conexão direta ativa');
        if (!target) throw new Error('nenhum outro aparelho na sala');
        it.path = 'relay';
        await relaySend(it.file, this.getRoomId(), target, (p) => { it.progress = p; this.onChange(); }, it.ctrl.signal);
        this.onNotify(target);
      }
      it.status = 'concluído';
      it.progress = 1;
    } catch (e) {
      if (it.ctrl && it.ctrl.signal.aborted) {
        it.status = 'cancelado';
      } else {
        it.status = 'erro';
        it.error = e.message;
      }
    } finally {
      it.ctrl = null;
      this.onChange();
    }
  }

  cancel(id) {
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    if (it.status === 'enviando' && it.ctrl) it.ctrl.abort();
    else if (it.status === 'aguardando' || it.status === 'erro') it.status = 'cancelado';
    this.onChange();
  }

  retry(id) {
    const it = this.items.find((i) => i.id === id);
    if (!it || !(it.status === 'erro' || it.status === 'cancelado')) return;
    if (it.file.size > MAX_ITEM_BYTES) return;
    it.status = 'aguardando';
    it.error = '';
    this.onChange();
    this._run();
  }

  clearDone() {
    this.items = this.items.filter((i) => !['concluído', 'cancelado'].includes(i.status));
    this.onChange();
  }

  totalBytes() { return this.items.reduce((a, i) => a + i.file.size, 0); }
  doneCount() { return this.items.filter((i) => i.status === 'concluído').length; }
}

export { formatBytes };
