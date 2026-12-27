// Bloqueio local por biometria (WebAuthn). É uma tranca da tela do Den, não uma cifra dos dados.
const K = 'azure-den.lock.', AWAY = 5 * 60 * 1000;
const read = (k) => { try { return localStorage.getItem(K + k); } catch { return null; } };
const write = (k, v) => { try { v === null ? localStorage.removeItem(K + k) : localStorage.setItem(K + k, v); return true; } catch { return false; } };
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const enabled = () => !!read('cred');
let prompting = false, locked = false, box = null;
const guards = new Set(); // janelas de apps protegidos abertas: cada uma sabe se trancar

export async function supported() {
  try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}
async function hashCode(code, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.toUpperCase().replace(/[^A-Z0-9]/g, '')), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 300000 }, base, 256));
}
const verified = (data) => (new Uint8Array(data)[32] & 0x04) !== 0; // marca de "usuário conferido" (digital, rosto ou senha da tela)

export async function enable() {
  prompting = true;
  try {
    const c = await navigator.credentials.create({ publicKey: { challenge: random(32), rp: { name: 'Azure Den' }, user: { id: random(16), name: 'azure-den', displayName: 'Azure Den' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } });
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', code = [...random(12)].map((b) => abc[b % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
    const salt = random(16);
    if (!write('salt', b64(salt)) || !write('code', await hashCode(code, salt)) || !write('cred', b64(c.rawId))) throw new Error('O navegador não permitiu salvar.');
    write('seen', String(Date.now()));
    return code;
  } finally { prompting = false; }
}
export async function verify() {
  if (!enabled()) return true;
  prompting = true;
  try {
    const a = await navigator.credentials.get({ publicKey: { challenge: random(32), allowCredentials: [{ type: 'public-key', id: bytes(read('cred')) }], userVerification: 'required', timeout: 60000 } });
    return verified(a.response.authenticatorData);
  } catch { return false; } finally { prompting = false; }
}
function disable() { for (const k of ['cred', 'code', 'salt', 'seen']) write(k, null); }
export async function turnOff() { if (!(await verify())) return false; disable(); for (const g of guards) g.open(); return true; }

export const lockNow = () => { if (!enabled()) return; for (const g of guards) g.shut(); open(); };

/* Tela de bloqueio: um diálogo modal fica acima de tudo, inclusive de um app em tela cheia. */
function open() {
  write('seen', null); locked = true;
  if (box) return;
  box = document.createElement('dialog'); box.className = 'lockbox'; box.setAttribute('aria-label', 'Azure Den bloqueado');
  box.innerHTML = `<h2>Azure Den bloqueado</h2><p role="status"></p><button type="button" class="btn" data-unlock>Desbloquear</button>
    <details><summary>A biometria não funciona</summary><form class="form"><label class="field">Código de recuperação<input name="code" autocomplete="off" autocapitalize="characters" required></label>
    <div class="row"><button type="submit" class="btn alt">Desligar o bloqueio</button></div></form></details>`;
  const say = (t) => { box.querySelector('[role=status]').textContent = t; };
  const close = () => { const b = box; box = null; locked = false; write('seen', String(Date.now())); b.close(); b.remove(); };
  box.addEventListener('cancel', (e) => e.preventDefault());
  box.addEventListener('close', () => { if (locked && box) box.showModal(); });
  box.querySelector('[data-unlock]').addEventListener('click', async () => { say(''); if (await verify()) close(); else say('Não foi possível confirmar. Toque para tentar de novo.'); });
  box.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await hashCode(e.target.elements.code.value, bytes(read('salt'))) !== read('code')) { say('Código incorreto.'); return; }
    disable(); close(); for (const g of guards) g.open();
  });
  document.body.append(box); box.showModal();
}
export function start() {
  const expired = () => Date.now() - Number(read('seen') || 0) > AWAY;
  if (enabled() && expired()) open();
  const leaving = () => { if (enabled() && !locked && !prompting) write('seen', String(Date.now())); };
  // Página que já estava escondida não renova o prazo ao ser fechada.
  addEventListener('pagehide', () => { if (!document.hidden) leaving(); });
  document.addEventListener('visibilitychange', () => {
    if (prompting || !enabled()) return;
    if (document.hidden) { leaving(); for (const g of guards) g.shut(); return; }
    if (expired()) open();
  });
}
// Apps protegidos: "mount" só roda depois da biometria; sair do Den tranca de novo sem fechar o app.
export function guard(box, name, mount) {
  if (!enabled()) { mount(); return () => {}; }
  let mounted = false, veil = null;
  const g = {
    shut() {
      if (veil) return;
      veil = document.createElement('div'); veil.className = 'lockveil';
      veil.innerHTML = '<p></p><button type="button" class="btn">Desbloquear com biometria</button>';
      veil.querySelector('p').textContent = `${name} está protegido.`;
      veil.querySelector('button').addEventListener('click', async () => { if (await verify()) g.open(); });
      box.append(veil);
      for (const f of box.querySelectorAll('iframe')) { f.style.visibility = 'hidden'; f.inert = true; }
    },
    open() { veil?.remove(); veil = null; for (const f of box.querySelectorAll('iframe')) { f.style.visibility = ''; f.inert = false; } if (!mounted) { mounted = true; mount(); } },
  };
  guards.add(g); g.shut();
  if (!locked) verify().then((ok) => { if (ok && veil) g.open(); });
  return () => guards.delete(g);
}
