import {
  ensureSession, getMyDevice, listRoomDevices, createRoom, createPairingPin, redeemPairingPin,
  setMyPresence, addClipboardItem, listClipboard, supabase
} from './supabase-client.js';
import { isStale, startPresence } from './presence.js';
import { sendFile, listIncoming, downloadIncoming, formatBytes, MAX_RELAY_BYTES } from './transfers.js';
import { DirectLink } from './p2p.js';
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
  const st = effectiveStatus(d);
  const dot = st === 'online' ? 'bg-emerald-400' : st === 'background' ? 'bg-amber-400' : 'bg-slate-500';
  const label = st === 'online' ? 'Online' : st === 'background' ? 'Segundo plano' : 'Offline';
  const battery = d.battery_level != null ? `${d.battery_level}%` : '—';
  const net = d.network_type || '—';
  return `
    <article class="rounded-2xl bg-panel/60 border border-accent/20 p-5 flex flex-col gap-3">
      <header class="flex items-center justify-between">
        <h2 class="text-lg font-semibold text-ink">${escapeHtml(d.name)}</h2>
        <span class="text-xs uppercase tracking-wide text-accent">${d.kind === 'tablet' ? 'Tablet' : 'Smartphone'}</span>
      </header>
      <p class="flex items-center gap-2 text-sm text-ink/80"><span class="inline-block h-2.5 w-2.5 rounded-full ${dot}"></span>${label}</p>
      <dl class="grid grid-cols-2 gap-2 text-sm text-ink/70">
        <div><dt class="text-xs text-accent/80">Bateria</dt><dd>${battery}</dd></div>
        <div><dt class="text-xs text-accent/80">Rede</dt><dd>${escapeHtml(net)}</dd></div>
      </dl>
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
    <li class="flex items-start justify-between gap-3 rounded-lg bg-bg/60 border border-accent/15 p-3">
      <div class="min-w-0">
        <p class="text-xs text-accent/80">${escapeHtml(who)} · ${when}</p>
        <p class="break-words text-sm text-ink">${it.kind === 'link' ? `<a class="underline" href="${escapeHtml(it.content)}" target="_blank" rel="noopener">${escapeHtml(it.content)}</a>` : escapeHtml(it.content)}</p>
      </div>
      <div class="flex shrink-0 flex-col gap-1">
        <button data-copy="${escapeHtml(it.content)}" class="rounded-md bg-primary px-3 py-1 text-xs font-semibold hover:bg-accent">Copiar</button>
        ${it.kind === 'link' ? `<button data-openpeer="${escapeHtml(it.content)}" class="rounded-md border border-accent/40 px-3 py-1 text-xs hover:bg-panel">Abrir no outro</button>` : ''}
      </div>
    </li>`;
}

async function refreshClipboard() {
  if (!state.roomId) return;
  const items = await listClipboard(state.roomId);
  $('#clip-list').innerHTML = items.length ? items.map(clipItem).join('') : '<li class="text-sm text-ink/60">Nenhum item nos últimos 7 dias.</li>';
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
    return `<li class="flex items-center justify-between gap-3 rounded-lg bg-bg/60 border border-accent/15 p-3">
      <div class="min-w-0"><p class="truncate text-sm">${escapeHtml(t.file_name)}</p>
      <p class="text-xs text-accent/80">${escapeHtml(from)} · ${formatBytes(t.size_bytes)}</p></div>
      <button data-download="${t.id}" class="shrink-0 rounded-md bg-primary px-3 py-1 text-xs font-semibold hover:bg-accent">Baixar</button></li>`;
  }).join('') : '<li class="text-sm text-ink/60">Nenhum arquivo pendente.</li>';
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
    `<li class="flex items-center justify-between gap-3 rounded-lg bg-bg/60 border border-accent/15 p-3">
      <p class="truncate text-sm min-w-0">${escapeHtml(p.label)}</p>
      <button data-sendshare="${i}" class="shrink-0 rounded-md bg-primary px-3 py-1 text-xs font-semibold hover:bg-accent">Enviar</button></li>`).join('');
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
    onFile: (blob, name) => {
      const id = crypto.randomUUID();
      state.received.set(id, { blob, name });
      refreshReceived();
      $('#status').textContent = `Arquivo recebido direto: ${name}`;
    }
  });
}

function directLabel(s) {
  return ({ connecting: 'Conectando…', connected: 'Conexão direta ativa', closed: 'Conexão direta encerrada', failed: 'Falha na conexão direta (pode exigir TURN)', disconnected: 'Conexão direta interrompida' })[s] || s;
}

function refreshReceived() {
  const items = [...state.received.entries()];
  $('#received-list').innerHTML = items.length ? items.map(([id, r]) =>
    `<li class="flex items-center justify-between gap-3 rounded-lg bg-bg/60 border border-accent/15 p-3">
      <p class="truncate text-sm min-w-0">${escapeHtml(r.name)}</p>
      <button data-save="${id}" class="shrink-0 rounded-md bg-primary px-3 py-1 text-xs font-semibold hover:bg-accent">Salvar</button></li>`).join('')
    : '<li class="text-sm text-ink/60">Nenhum arquivo recebido direto.</li>';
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

$('#btn-upload').addEventListener('click', async () => {
  const file = $('#file-input').files[0];
  if (!file) { $('#status').textContent = 'Escolha um arquivo.'; return; }
  const devices = [...state.devicesById.values()].filter((d) => d.id !== state.device.id);
  if (devices.length === 0) { $('#status').textContent = 'Nenhum outro aparelho na sala.'; return; }
  const target = devices[0];
  const bar = $('#upload-bar');
  $('#upload-progress').classList.remove('hidden');
  bar.style.width = '0%';
  try {
    if (state.link && state.link.isOpen()) {
      await state.link.sendFile(file, (p) => { bar.style.width = Math.round(p * 100) + '%'; });
      $('#status').textContent = 'Arquivo enviado direto para ' + target.name + '.';
    } else {
      if (file.size > MAX_RELAY_BYTES) throw new Error('Arquivo acima de 50 MB exige conexão direta ativa. Toque em "Conectar direto".');
      await sendFile(file, state.roomId, target.id, (p) => { bar.style.width = Math.round(p * 100) + '%'; });
      notifyDevice(target.id);
      $('#status').textContent = 'Arquivo enviado pelo relay para ' + target.name + '.';
    }
    $('#file-input').value = '';
  } catch (err) { $('#status').textContent = err.message; }
  finally { setTimeout(() => $('#upload-progress').classList.add('hidden'), 1500); }
});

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

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js');
}

boot();
