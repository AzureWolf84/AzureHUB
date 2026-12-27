// Trava com a biometria do próprio aparelho. Protege a tela do Den; não cifra os dados dos apps.
const KEY = 'azure-den.trava', AWAY = 5 * 60e3;
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const challenge = () => crypto.getRandomValues(new Uint8Array(32));
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const locked = () => !!saved();
export const supported = async () => { try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };

export async function verify() {
  const id = saved(); if (!id) return true;
  try { await navigator.credentials.get({ publicKey: { challenge: challenge(), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60000 } }); return true; } catch { return false; }
}
export async function enable() {
  try {
    const c = await navigator.credentials.create({ publicKey: {
      challenge: challenge(), rp: { name: 'Azure Den' }, user: { id: challenge(), name: 'den', displayName: 'Azure Den' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000 } });
    localStorage.setItem(KEY, b64(c.rawId)); return true;
  } catch { return false; }
}
export async function disable() { if (!(await verify())) return false; localStorage.removeItem(KEY); return true; }

// Cobre o Den ao abrir e depois de 5 minutos fora.
export function guard() {
  let cover = null, hiddenAt = 0;
  const show = () => {
    if (cover || !locked()) return;
    cover = document.createElement('dialog'); cover.className = 'locked'; cover.setAttribute('aria-label', 'Azure Den travado');
    cover.innerHTML = '<h2>Azure Den travado</h2><button type="button" class="btn" data-unlock>Destravar</button><button type="button" class="link" data-escape>Cadastrar a biometria de novo</button>';
    cover.addEventListener('cancel', (e) => e.preventDefault());
    cover.addEventListener('close', () => { if (cover) cover.showModal(); });
    const open = async () => { if (await verify() && cover) close(); };
    cover.querySelector('[data-unlock]').addEventListener('click', open);
    const close = () => { const d = cover; cover = null; d.close(); d.remove(); };
    // Chave apagada ou trocada: cadastrar outra exige o desbloqueio do aparelho, então não abre brecha.
    cover.querySelector('[data-escape]').addEventListener('click', async () => { if (await enable()) close(); });
    document.body.append(cover); cover.showModal(); open();
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > AWAY) show(); });
  show();
}
