import { supabase } from './supabase-client.js';

export const VAPID_PUBLIC_KEY = 'BMsXMhDRifKGH3WPXlZCNmWjNx8Gla7nY3IP8LJpNrctJ3sMDkyhVumC3GyLwFRt1qo3Ni_ZWG77MVJYARrJvI8';
export const NOTIFY_URL = 'https://kapfygnwwthhftfbaigx.supabase.co/functions/v1/notify-device';

function b64uToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function enablePush(deviceId) {
  if (!pushSupported()) throw new Error('Notificações não suportadas neste navegador');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Permissão de notificação negada');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(VAPID_PUBLIC_KEY) });
  }
  const j = sub.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert(
    { device_id: deviceId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth },
    { onConflict: 'endpoint' }
  );
  if (error) throw error;
}

export async function notifyDevice(targetDeviceId, openUrl) {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) return;
  try {
    await fetch(NOTIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: 'sb_publishable__y40C5i4R_GkAmvMdew5JA_qTSq8MMd' },
      body: JSON.stringify(openUrl ? { target: targetDeviceId, url: openUrl } : { target: targetDeviceId })
    });
  } catch (_) { /* melhor esforço: o item já está persistido e aparece ao abrir o app */ }
}
