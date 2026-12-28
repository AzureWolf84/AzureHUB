// OneDrive pessoal, somente leitura: login da Microsoft (código com PKCE) e Microsoft Graph, sem biblioteca.
// O ID do aplicativo é público por definição; não existe chave secreta neste fluxo.
const CLIENT = '0a113fe6-fffd-41b3-aa8b-0857b3155bae';
const LOGIN = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SCOPE = 'Files.Read offline_access';
const KEY = 'azure-den-onedrive', ASK = 'azure-den-onedrive-pedido';

const redirect = () => new URL('./', location.origin + location.pathname).href;
const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64(crypto.getRandomValues(new Uint8Array(48)));

export const connected = () => !!get(KEY)?.refresh;
export const disconnect = () => { localStorage.removeItem(KEY); localStorage.removeItem(ASK); };

export async function connect() {
  const verifier = random(), state = random();
  put(ASK, { verifier, state, at: Date.now() });
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  location.assign(`${LOGIN}/authorize?${new URLSearchParams({ client_id: CLIENT, response_type: 'code', redirect_uri: redirect(), response_mode: 'fragment', scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' })}`);
}

async function token(fields) {
  let res;
  try { res = await fetch(`${LOGIN}/token`, { method: 'POST', body: new URLSearchParams({ client_id: CLIENT, scope: SCOPE, ...fields }) }); } catch { throw new Error('Sem conexão com a Microsoft.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw Object.assign(new Error('A Microsoft recusou o acesso. Conecte de novo.'), { code: data.error });
  put(KEY, { access: data.access_token, refresh: data.refresh_token || fields.refresh_token, until: Date.now() + (data.expires_in - 120) * 1000 });
}

// Volta do login: a resposta vem depois do "#", que não é enviado a nenhum servidor.
let returned = false;
export const takeReturn = () => { const v = returned; returned = false; return v; };
export async function completeLogin() {
  const answer = new URLSearchParams(location.hash.slice(1));
  if (!answer.get('state') || !(answer.get('code') || answer.get('error'))) return null;
  history.replaceState(null, '', location.pathname);
  const ask = get(ASK); localStorage.removeItem(ASK);
  returned = true;
  // Resposta sem pedido feito aqui, com outro "state" ou velha é descartada.
  if (!ask || ask.state !== answer.get('state') || Date.now() - ask.at > 15 * 60000) return { error: 'O login do OneDrive expirou. Toque em Conectar de novo.' };
  if (answer.get('error')) return { error: 'O login do OneDrive foi cancelado ou recusado.' };
  try { await token({ grant_type: 'authorization_code', code: answer.get('code'), redirect_uri: redirect(), code_verifier: ask.verifier }); } catch (e) { return { error: e.message }; }
  return {};
}

async function access(force) {
  const saved = get(KEY);
  if (!saved) throw new Error('OneDrive desconectado.');
  if (!force && Date.now() < saved.until) return saved.access;
  try { await token({ grant_type: 'refresh_token', refresh_token: saved.refresh }); } catch (e) {
    // O login de um app web vale 24 horas; depois disso é preciso entrar de novo.
    if (e.code === 'invalid_grant' || e.code === 'interaction_required') { disconnect(); throw new Error('O acesso ao OneDrive venceu. Conecte de novo.'); }
    throw e;
  }
  return get(KEY).access;
}

async function graph(url, retry = true) {
  // O token só vai para o Graph, nunca para outro endereço.
  if (!url.startsWith(`${GRAPH}/`)) throw new Error('Endereço inesperado.');
  let res;
  const bearer = await access(!retry);
  try { res = await fetch(url, { headers: { Authorization: `Bearer ${bearer}` } }); } catch { throw new Error('Sem conexão com o OneDrive.'); }
  if (res.status === 401 && retry) return graph(url, false);
  if (!res.ok) throw new Error(res.status === 404 ? 'Este item não está mais no OneDrive.' : `O OneDrive respondeu com erro ${res.status}.`);
  return res.json();
}

export async function list(folder, next) {
  const data = await graph(next || `${GRAPH}/me/drive/${folder ? `items/${encodeURIComponent(folder)}` : 'root'}/children?$top=100`);
  return { items: (data.value || []).map((x) => ({ id: x.id, name: x.name, size: x.size || 0, folder: !!x.folder, count: x.folder?.childCount })), next: data['@odata.nextLink'] || '' };
}

// Endereço temporário, já autorizado, para baixar o arquivo sem mandar o token junto.
export async function link(id) {
  const data = await graph(`${GRAPH}/me/drive/items/${encodeURIComponent(id)}?select=id,name,@microsoft.graph.downloadUrl`);
  const url = data['@microsoft.graph.downloadUrl'];
  if (!url?.startsWith('https://')) throw new Error('O OneDrive não liberou o download deste item.');
  return url;
}
