import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-client.js';

export const MAX_RELAY_BYTES = 52428800;

export function formatBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

export async function uploadToRelay(file, roomId, transferId, onProgress, signal) {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session.access_token;
  const path = `${roomId}/${transferId}`;
  const url = `${SUPABASE_URL}/storage/v1/object/hub-transfers/${path}`;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', SUPABASE_PUBLISHABLE_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300) ? resolve() : reject(new Error('Upload falhou: ' + xhr.status + ' ' + xhr.responseText));
    xhr.onerror = () => reject(new Error('Falha de rede no upload'));
    xhr.onabort = () => reject(new DOMException('Envio cancelado', 'AbortError'));
    if (signal) {
      if (signal.aborted) { reject(new DOMException('Envio cancelado', 'AbortError')); return; }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(file);
  });
}

export async function sendFile(file, roomId, toDeviceId, onProgress, signal) {
  if (file.size > MAX_RELAY_BYTES) throw new Error('Arquivo acima de 50 MB: use conexão direta');
  const transferId = crypto.randomUUID();
  const { error } = await supabase.rpc('create_transfer', {
    p_id: transferId, p_to: toDeviceId, p_name: file.name, p_size: file.size
  });
  if (error) throw error;
  try {
    await uploadToRelay(file, roomId, transferId, onProgress, signal);
  } catch (err) {
    await supabase.from('transfers').update({ status: 'expired' }).eq('id', transferId);
    throw err;
  }
  return transferId;
}

export async function listIncoming(myDeviceId) {
  const { data, error } = await supabase
    .from('transfers')
    .select('id, from_device, file_name, size_bytes, storage_path, created_at, expires_at')
    .eq('to_device', myDeviceId)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function downloadIncoming(t) {
  const { data, error } = await supabase.storage.from('hub-transfers').download(t.storage_path);
  if (error) throw error;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = t.file_name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  const { error: e2 } = await supabase.rpc('mark_transfer_delivered', { p_id: t.id });
  if (e2) throw e2;
}
