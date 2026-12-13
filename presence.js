const STALE_MS = 90 * 1000;
const HEARTBEAT_MS = 30 * 1000;

export function isStale(lastSeenIso) {
  return Date.now() - new Date(lastSeenIso).getTime() > STALE_MS;
}

export async function readDeviceInfo() {
  let battery = null;
  try {
    if (navigator.getBattery) {
      const b = await navigator.getBattery();
      battery = Math.round(b.level * 100);
    }
  } catch { battery = null; }
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const network = conn ? (conn.effectiveType || conn.type || 'desconhecida') : 'desconhecida';
  return { battery, network };
}

export function startPresence(sendFn) {
  let status = document.visibilityState === 'visible' ? 'online' : 'background';

  const beat = async () => {
    const { battery, network } = await readDeviceInfo();
    try { await sendFn(status, battery, network); } catch (_) {}
  };

  document.addEventListener('visibilitychange', () => {
    status = document.visibilityState === 'visible' ? 'online' : 'background';
    beat();
  });
  window.addEventListener('pagehide', () => { status = 'offline'; beat(); });

  beat();
  const timer = setInterval(beat, HEARTBEAT_MS);
  return () => clearInterval(timer);
}
