import {
  ensureSession, getMyDevice, listRoomDevices, createRoom, createPairingPin, redeemPairingPin,
  setMyPresence, addClipboardItem, listClipboard, supabase, leaveRoom, renameMyDevice
} from './supabase-client.js';
import { isStale, startPresence } from './presence.js';
import { sendFile, listIncoming, downloadIncoming, formatBytes, MAX_RELAY_BYTES } from './transfers.js';
import { DirectLink } from './p2p.js';
import { SendQueue } from './queue.js';
import { enablePush, notifyDevice, pushSupported } from './push.js';
import { readSharedInbox, clearSharedInbox } from './share.js';

const $ = (sel) => document.querySelector(sel);
const state = { device: null, roomId: null, devicesById: new Map(), incoming: new Map(), stopPresence: null, link: null, received: new Map() };

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function effectiveStatus(d) {
  if (isStale(d.last_seen)) return 'offline';
  return d.status;
}

function card(d) {
  const isMe = !!state.device && d.id === state.device.id;
  const st = effectiveStatus(d);
  const dot = st === 'online' ? 'on' : st === 'background' ? 'bg' : 'off';
  const label = st === 'online' ? 'Online' : st === 'background' ? 'Segundo plano' : 'Offline';
  const battery = d.battery_level != null ? `${d.battery_level}%` : '—';
  const net = d.network_type || '—';
  return `
    <article class="dev-card">
      <header class="dev-head">
        <h2 class="dev-name">${escapeHtml(d.name)}${isMe ? ' <span class="you">você</span>' : ''}</h2>
        <span class="dev-kind">${d.kind === 'tablet' ? 'Tablet' : 'Smartphone'}</span>
      </header>
      <p class="dev-status"><span class="dot ${dot}"></span>${label}</p>
      <dl class="dev-stats">
        <div><dt class="k">Bateria</dt><dd>${battery}</dd></div>
        <div><dt class="k">Rede</dt><dd>${escapeHtml(net)}</dd></div>
      </dl>
      ${isMe ? '<button data-rename="1" class="btn btn-s btn-ghost rename-btn">Renomear este aparelho</button>' : ''}
    </article>`;
}

async function refreshCards() {
  if (!state.roomId) return;
  const devices = await listRoomDevices(state.roomId);
  state.devicesById = new Map(devices.map((d) => [d.id, d]));
  $('#cards').innerHTML = devices.map(card).join('');
}

function clipItem(it) {
  const from = state.devicesById.get(it.from_device);
  const who = it.from_device === state.device?.id ? 'Você' : (from?.name ?? 'Outro aparelho');
  const when = new Date(it.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  return `
    <li class="item">
      <div class="item-body">
        <p class="meta">${escapeHtml(who)} · ${when}</p>
        <p class="txt">${it.kind === 'link' ? `<a href="${escapeHtml(it.content)}" target="_blank" rel="noopener">${escapeHtml(it.content)}</a>` : escapeHtml(it.content)}</p>
      </div>
      <div class="acts">
        <button data-copy="${escapeHtml(it.content)}" class="btn btn-s">Copiar</button>
        ${it.kind === 'link' ? `<button data-openpeer="${escapeHtml(it.content)}" class="btn btn-s btn-ghost">Abrir no outro</button>` : ''}
      </div>
    </li>`;
}

async function refreshClipboard() {
  if (!state.roomId) return;
  const items = await listClipboard(state.roomId);
  $('#clip-list').innerHTML = items.length ? items.map(clipItem).join('') : '<li class="empty">Nenhum item nos últimos 7 dias.</li>';
}

function showOnboarding() {
  $('#onboarding').classList.remove('hidden');
  $('#dashboard').classList.add('hidden');
}

function showDashboard() {
  $('#onboarding').classList.add('hidden');
  $('#dashboard').classList.remove('hidden');
}

async function refreshIncoming() {
  if (!state.device) return;
  const items = await listIncoming(state.device.id);
  $('#incoming-list').innerHTML = items.length ? items.map((t) => {
    const from = state.devicesById.get(t.from_device)?.name ?? 'Outro aparelho';
    return `<li class="item">
      <div class="item-body"><p class="txt">${escapeHtml(t.file_name)}</p>
      <p class="meta">${escapeHtml(from)} · ${formatBytes(t.size_bytes)}</p></div>
      <button data-download="${t.id}" class="btn btn-s">Baixar</button></li>`;
  }).join('') : '<li class="empty">Nenhum arquivo pendente.</li>';
  state.incoming = new Map(items.map((t) => [t.id, t]));
}

async function startRealtime() {
  supabase
    .channel('room-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'devices' }, () => refreshCards())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'clipboard_items' }, () => refreshClipboard())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'transfers' }, () => refreshIncoming())
    .subscribe();
  setInterval(refreshCards, 30 * 1000);
}

async function loadSharedPanel() {
  const params = new URLSearchParams(location.search);
  if (!params.has('shared')) return;
  const inbox = await readSharedInbox();
  if (!inbox) return;
  const parts = [];
  if (inbox.url) parts.push({ kind: 'link', label: inbox.url, value: inbox.url });
  if (inbox.text) parts.push({ kind: 'text', label: inbox.text, value: inbox.text });
  for (const f of inbox.files) parts.push({ kind: 'file', label: f.name, value: f });
  state.sharePending = { parts, inbox };
  $('#share-list').innerHTML = parts.map((p, i) =>
    `<li class="item">
      <p class="txt">${escapeHtml(p.label)}</p>
      <button data-sendshare="${i}" class="btn btn-s">Enviar</button></li>`).join('');
  $('#share-panel').classList.remove('hidden');
}

$('#share-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-sendshare]');
  if (!btn || !state.sharePending) return;
  const item = state.sharePending.parts[Number(btn.dataset.sendshare)];
  const peer = [...state.devicesById.values()].find((d) => d.id !== state.device.id);
  if (!peer) { $('#status').textContent = 'Nenhum outro aparelho na sala.'; return; }
  try {
    if (item.kind === 'file') {
      const f = new File([item.value.blob], item.value.name, { type: item.value.type });
      if (state.link && state.link.isOpen()) await state.link.sendFile(f, () => {});
      else {
        if (f.size > MAX_RELAY_BYTES) throw new Error('Arquivo acima de 50 MB exige conexão direta ativa.');
        await sendFile(f, state.roomId, peer.id, () => {});
      }
    } else {
      await addClipboardItem(item.kind === 'link' ? 'link' : 'text', item.value);
    }
    notifyDevice(peer.id);
    btn.textContent = 'Enviado';
    btn.disabled = true;
  } catch (err) { $('#status').textContent = 'Falha ao enviar: ' + err.message; }
});

$('#btn-share-clear').addEventListener('click', async () => {
  await clearSharedInbox();
  state.sharePending = null;
  $('#share-panel').classList.add('hidden');
  history.replaceState(null, '', location.pathname);
});

async function enterRoom() {
  state.device = await getMyDevice();
  state.roomId = state.device.room_id;
  showDashboard();
  await refreshCards();
  await refreshClipboard();
  await refreshIncoming();
  await startRealtime();
  if (state.stopPresence) state.stopPresence();
  state.stopPresence = startPresence(setMyPresence);
  setupDirectLink();
  await loadSharedPanel();
}

function setupDirectLink() {
  if (state.link) state.link.close();
  state.link = new DirectLink({
    roomId: state.roomId,
    myDeviceId: state.device.id,
    onState: (s) => { $('#direct-state').textContent = directLabel(s); },
    onProgress: (dir, name, p) => { $('#direct-progress-label').textContent = `${dir === 'recv' ? 'Recebendo' : 'Enviando'} ${name}: ${Math.round(p * 100)}%`; },
    onDone: (name, size) => { $('#status').textContent = `Recebido e salvo: ${name} (${formatBytes(size)})`; },
    onError: (msg) => { $('#status').textContent = msg; },
    onFile: (blob, name) => {
      const id = crypto.randomUUID();
      state.received.set(id, { blob, name });
      refreshReceived();
      $('#status').textContent = `Arquivo recebido direto: ${name}`;
    }
  });
}

function directLabel(s) {
  return ({ waiting: 'Aguardando o outro aparelho…', connecting: 'Negociando conexão…', connected: 'Conexão direta ativa', closed: 'Conexão direta encerrada', failed: 'Falha na conexão direta (rede bloqueia)', timeout: 'Sem resposta do outro aparelho', disconnected: 'Conexão direta interrompida' })[s] || s;
}

function refreshReceived() {
  const items = [...state.received.entries()];
  $('#received-list').innerHTML = items.length ? items.map(([id, r]) =>
    `<li class="item">
      <p class="txt">${escapeHtml(r.name)}</p>
      <button data-save="${id}" class="btn btn-s">Salvar</button></li>`).join('')
    : '<li class="empty">Nenhum arquivo recebido direto.</li>';
}

async function boot() {
  try {
    await ensureSession();
    const d = await getMyDevice();
    if (d) await enterRoom(); else showOnboarding();
  } catch (err) {
    $('#status').textContent = 'Erro ao iniciar: ' + err.message;
  }
}

$('#btn-create').addEventListener('click', async () => {
  const name = $('#device-name').value.trim() || 'Este aparelho';
  const kind = $('#device-kind').value;
  try {
    await createRoom(name, kind);
    $('#pin-box').textContent = await createPairingPin();
    $('#pin-area').classList.remove('hidden');
    await enterRoom();
  } catch (err) { $('#status').textContent = err.message; }
});

$('#btn-pair').addEventListener('click', async () => {
  const pin = $('#pin-input').value.trim();
  const name = $('#device-name').value.trim() || 'Este aparelho';
  const kind = $('#device-kind').value;
  try {
    await redeemPairingPin(pin, name, kind);
    await enterRoom();
  } catch (err) { $('#status').textContent = err.message; }
});

$('#btn-send').addEventListener('click', async () => {
  const text = $('#clip-input').value.trim();
  if (!text) return;
  const kind = /^https?:\/\//i.test(text) ? 'link' : 'text';
  try {
    await addClipboardItem(kind, text);
    const peer = [...state.devicesById.values()].find((d) => d.id !== state.device.id);
    if (peer) notifyDevice(peer.id);
    $('#clip-input').value = '';
    $('#status').textContent = '';
  } catch (err) { $('#status').textContent = err.message; }
});

$('#clip-list').addEventListener('click', async (e) => {
  const open = e.target.closest('[data-openpeer]');
  if (open) {
    const peer = [...state.devicesById.values()].find((d) => d.id !== state.device.id);
    if (!peer) { $('#status').textContent = 'Nenhum outro aparelho na sala.'; return; }
    await notifyDevice(peer.id, open.dataset.openpeer);
    $('#status').textContent = 'Link enviado para abrir no outro aparelho (o usuário precisa tocar na notificação).';
    return;
  }
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  try {
    await navigator.clipboard.writeText(btn.dataset.copy);
    btn.textContent = 'Copiado';
    setTimeout(() => (btn.textContent = 'Copiar'), 1500);
  } catch (err) { $('#status').textContent = 'Não foi possível copiar: ' + err.message; }
});

const queue = new SendQueue({
  getLink: () => state.link,
  getRoomId: () => state.roomId,
  getTargetId: () => {
    const peer = [...state.devicesById.values()].find((d) => d.id !== state.device?.id);
    return peer ? peer.id : null;
  },
  onChange: () => renderQueue(),
  onNotify: (id) => notifyDevice(id)
});

function renderQueue() {
  const items = queue.items;
  $('#queue-list').innerHTML = items.length ? items.map((it) => {
    const pct = Math.round(it.progress * 100);
    const meta = [formatBytes(it.file.size), it.status, it.path, it.error].filter(Boolean).join(' · ');
    const bar = it.status === 'enviando'
      ? `<div class="progress"><div style="height:100%;width:${pct}%;background:linear-gradient(90deg,var(--pri),var(--acc));box-shadow:0 0 10px var(--acc)"></div></div>`
      : '';
    const cancel = (it.status === 'enviando' || it.status === 'aguardando')
      ? `<button data-qcancel="${it.id}" class="btn btn-s btn-ghost">Cancelar</button>` : '';
    const retry = (it.status === 'erro' || it.status === 'cancelado')
      ? `<button data-qretry="${it.id}" class="btn btn-s">Tentar de novo</button>` : '';
    return `<li class="item"><div class="item-body">
      <p class="txt">${escapeHtml(it.file.name)}</p>
      <p class="meta">${escapeHtml(meta)}</p>${bar}
    </div><div class="acts">${cancel}${retry}</div></li>`;
  }).join('') : '<li class="empty">Fila vazia.</li>';
  const total = queue.totalBytes();
  $('#queue-summary').textContent = items.length
    ? `${queue.doneCount()}/${items.length} concluídos · ${formatBytes(total)} na fila` : '';
}

$('#btn-upload').addEventListener('click', () => {
  const files = [...$('#file-input').files];
  if (!files.length) { $('#status').textContent = 'Escolha um ou mais arquivos.'; return; }
  queue.add(files);
  $('#file-input').value = '';
  $('#status').textContent = `${files.length} arquivo(s) adicionados à fila.`;
});

$('#queue-list').addEventListener('click', (e) => {
  const c = e.target.closest('[data-qcancel]');
  if (c) { queue.cancel(Number(c.dataset.qcancel)); return; }
  const r = e.target.closest('[data-qretry]');
  if (r) queue.retry(Number(r.dataset.qretry));
});

$('#btn-queue-clear').addEventListener('click', () => queue.clearDone());

$('#incoming-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-download]');
  if (!btn) return;
  const t = state.incoming.get(btn.dataset.download);
  if (!t) return;
  try {
    await downloadIncoming(t);
    await refreshIncoming();
  } catch (err) { $('#status').textContent = 'Falha no download: ' + err.message; }
});

$('#btn-direct').addEventListener('click', async () => {
  const peers = [...state.devicesById.values()].filter((d) => d.id !== state.device.id);
  if (peers.length === 0) { $('#status').textContent = 'Nenhum outro aparelho na sala.'; return; }
  try { await state.link.connect(peers[0].id); }
  catch (err) { $('#status').textContent = err.message; }
});

$('#received-list').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-save]');
  if (!btn) return;
  const r = state.received.get(btn.dataset.save);
  if (!r) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(r.blob);
  a.download = r.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.device) {
    refreshCards(); refreshClipboard(); refreshIncoming();
  }
});

$('#btn-notify').addEventListener('click', async () => {
  if (!state.device) return;
  try {
    await enablePush(state.device.id);
    $('#status').textContent = 'Notificações ativadas neste aparelho.';
  } catch (err) { $('#status').textContent = err.message; }
});

if (!pushSupported()) { const b = document.getElementById('btn-notify'); if (b) b.disabled = true; }

let pinCountdown = null;

$('#cards').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-rename]');
  if (!btn || !state.device) return;
  const current = state.devicesById.get(state.device.id)?.name || '';
  const next = window.prompt('Novo nome deste aparelho (até 60 caracteres):', current);
  if (next === null) return;
  const clean = next.trim();
  if (!clean) { $('#status').textContent = 'O nome não pode ficar vazio.'; return; }
  try {
    await renameMyDevice(clean);
    state.device.name = clean;
    await refreshCards();
    $('#status').textContent = `Aparelho renomeado para "${clean}".`;
  } catch (err) { $('#status').textContent = 'Erro ao renomear: ' + err.message; }
});

$('#btn-pin').addEventListener('click', async () => {
  try {
    const pin = await createPairingPin();
    $('#pin-live-box').textContent = String(pin).replace(/(\d{3})(\d{3})/, '$1 $2');
    $('#pin-live').classList.remove('hidden');
    let left = 600;
    if (pinCountdown) clearInterval(pinCountdown);
    const tick = () => {
      const m = String(Math.floor(left / 60)).padStart(2, '0');
      const sec = String(left % 60).padStart(2, '0');
      $('#pin-timer').textContent = `${m}:${sec}`;
      if (left <= 0) { clearInterval(pinCountdown); $('#pin-live').classList.add('hidden'); }
      left -= 1;
    };
    tick();
    pinCountdown = setInterval(tick, 1000);
    $('#status').textContent = 'PIN gerado. Válido por 10 minutos.';
  } catch (err) { $('#status').textContent = 'Erro ao gerar PIN: ' + err.message; }
});

$('#btn-reset').addEventListener('click', async () => {
  const ok = window.confirm('Sair da sala remove este aparelho do grupo. Os outros aparelhos continuam na sala. Continuar?');
  if (!ok) return;
  try {
    await leaveRoom();
    location.reload();
  } catch (err) { $('#status').textContent = 'Erro ao sair da sala: ' + err.message; }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js');
}

boot();
