// Avisos do sistema enquanto o Den está aberto, mesmo minimizado. Sem servidor de notificações.
const KEY = 'azure-den.avisos';
export const supported = 'Notification' in window && 'serviceWorker' in navigator;
export const on = () => { try { return supported && Notification.permission === 'granted' && localStorage.getItem(KEY) === 'sim'; } catch { return false; } };
export async function toggle() {
  if (on()) { localStorage.removeItem(KEY); return true; }
  if ((await Notification.requestPermission()) !== 'granted') return false;
  localStorage.setItem(KEY, 'sim'); return true;
}
// O texto não leva conteúdo: a tela bloqueada não revela o que chegou.
export async function notify(tag, body, screen) {
  if (!on() || !document.hidden) return;
  const reg = await navigator.serviceWorker.getRegistration();
  await reg?.showNotification('Azure Den', { body, tag, data: screen, icon: 'icons/icon-192.png' });
}
