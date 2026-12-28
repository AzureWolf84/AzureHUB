/* Ponte do Azure Den: serviços comuns para os apps deste endereço. Tudo fica no aparelho.
 * Tema: se o Den estiver em Dia ou Noite, o app acompanha ("Seguir o aparelho" não interfere).
 * Arquivos: escolher um arquivo oferece também os de Meus arquivos; baixar oferece guardar uma cópia lá.
 * Se esta peça não carregar, o app segue funcionando como antes. */
(() => {
  'use strict';
  if (window.azureDenPonte || !window.indexedDB) return;
  const root = document.documentElement;
  const script = document.currentScript?.src || new URL('/AzureHUB/shared/ponte.js', location.href).href;
  const app = (document.title.split(/\s[-–—|·]\s/)[0] || 'App').trim().slice(0, 40);

  /* Tema */
  const theme = () => { try { const t = JSON.parse(localStorage.getItem('azure-den.prefs'))?.theme; return t === 'light' || t === 'dark' ? t : ''; } catch { return ''; } };
  const paint = () => { const t = theme(); if (t && root.dataset.theme !== t) root.dataset.theme = t; };
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  addEventListener('storage', (e) => { if (e.key === 'azure-den.prefs') paint(); });
  addEventListener('pageshow', paint);
  paint();

  /* Arquivos */
  let lib = null, files = [];
  const load = () => import(new URL('../js/files.js', script).href);
  async function refresh() {
    try {
      // Sem o banco, o Den nunca guardou nada aqui: não cria um só para olhar.
      if (indexedDB.databases && !(await indexedDB.databases()).some((d) => d.name === 'azure-den-arquivos')) { files = []; lib = lib || await load(); return; }
      lib = lib || await load();
      const list = await lib.all();
      files = list.filter((n) => n.type === 'file' && lib.alive(list, n.id))
        .map((n) => ({ ...n, path: lib.pathOf(list, n.id).slice(0, -1).map((x) => x.name).join(' / ') }))
        .sort((a, b) => b.at - a.at);
    } catch { files = []; }
  }
  const fits = (accept, n) => {
    const rules = String(accept || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
    const name = n.name.toLowerCase(), mime = (n.mime || '').toLowerCase();
    return !rules.length || rules.some((r) => (r[0] === '.' ? name.endsWith(r) : r.endsWith('/*') ? mime.startsWith(r.slice(0, -1)) : mime === r));
  };
  const size = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

  // Estilos por CSSOM: valem mesmo nos apps cuja política bloqueia folhas externas.
  const CSS = `dialog.den-p{position:fixed;inset:0;margin:auto;height:fit-content;min-height:0;max-width:420px;overflow:auto;box-sizing:border-box}
.den-p{border:0;border-radius:16px;padding:16px;width:min(92vw,420px);max-height:80vh;background:#fff;color:#0b1736;font:15px/1.4 system-ui,sans-serif;box-shadow:0 18px 60px #0006;text-align:left}
.den-p::backdrop{background:#0008}.den-p h2{font-size:18px;margin:0 0 12px;color:inherit}.den-p ul{list-style:none;margin:12px 0;padding:0;max-height:45vh;overflow:auto}
.den-p button,.den-t button{font:600 14px system-ui,sans-serif;min-height:44px;border-radius:10px;border:1px solid #0b57c4;background:#fff;color:#0b57c4;padding:8px 14px;cursor:pointer;width:auto;margin:0}
.den-p button.den-main{background:#0b57c4;color:#fff;width:100%}.den-p li button{width:100%;display:flex;justify-content:space-between;gap:10px;margin:4px 0;border-color:#c9d6ea;color:#0b1736;text-align:left;overflow-wrap:anywhere}
.den-p li small{display:block;font-weight:400;opacity:.7}.den-p li button[aria-pressed=true]{background:#dbe9ff;border-color:#0b57c4}.den-p .den-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.den-t{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483647;display:flex;gap:10px;align-items:center;width:max-content;max-width:94vw;background:#0b1736;color:#fff;padding:8px 8px 8px 14px;border-radius:14px;font:14px/1.3 system-ui,sans-serif;box-shadow:0 8px 30px #0005}
.den-t button{border-color:#7fe9ff;background:#7fe9ff;color:#06122e}.den-t button.den-x{background:transparent;color:#fff;border-color:transparent}`;
  let styled = false;
  function style() {
    if (styled) return; styled = true;
    try { const s = new CSSStyleSheet(); s.replaceSync(CSS); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; } catch { /* sem estilo, ainda usável */ }
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const host = () => { try { const open = document.querySelectorAll('dialog:modal'); return open[open.length - 1] || document.body; } catch { return document.body; } };

  const inputClick = HTMLInputElement.prototype.click, anchorClick = HTMLAnchorElement.prototype.click;
  let direct = null;
  const wanted = (input) => input.type === 'file' && input !== direct && !input.disabled && !input.capture && !input.webkitdirectory && files.some((n) => fits(input.accept, n));

  function choose(input) {
    style();
    const d = el('dialog', 'den-p'), list = el('ul'), picked = new Set(), matches = files.filter((n) => fits(input.accept, n));
    const close = () => { d.close(); d.remove(); };
    d.append(el('h2', '', input.multiple ? 'Escolher arquivos' : 'Escolher arquivo'));
    const device = el('button', 'den-main', 'Do aparelho ou da nuvem');
    device.onclick = () => { close(); direct = input; try { inputClick.call(input); } finally { direct = null; } };
    async function use(ids) {
      const dt = new DataTransfer();
      for (const id of ids) {
        const n = matches.find((x) => x.id === id), blob = await lib.blobOf(id);
        if (blob) dt.items.add(new File([blob], n.name, { type: n.mime || blob.type }));
      }
      close();
      if (!dt.files.length) return;
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const row = el('div', 'den-row'), cancel = el('button', '', 'Cancelar'), ok = el('button', '', 'Usar marcados');
    cancel.onclick = close; ok.onclick = () => picked.size && use([...picked]);
    for (const n of matches) {
      const li = el('li'), b = el('button'), name = el('span', '', n.name);
      if (n.path) name.append(el('small', '', n.path));
      b.append(name, el('span', '', size(n.size)));
      b.onclick = () => {
        if (!input.multiple) { use([n.id]); return; }
        if (picked.has(n.id)) picked.delete(n.id); else picked.add(n.id);
        b.setAttribute('aria-pressed', String(picked.has(n.id)));
      };
      li.append(b); list.append(li);
    }
    row.append(cancel); if (input.multiple) row.append(ok);
    d.append(device, el('h2', '', 'De Meus arquivos (Azure Den)'), list, row);
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    d.addEventListener('click', (e) => e.stopPropagation());
    host().append(d); d.showModal();
  }

  // Cópia no Den: lembra o conteúdo de cada endereço temporário criado pelo app.
  const blobs = new Map(), create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (obj) => {
    const url = create(obj);
    if (obj instanceof Blob) { blobs.set(url, obj); if (blobs.size > 8) blobs.delete(blobs.keys().next().value); }
    return url;
  };
  URL.revokeObjectURL = (url) => { blobs.delete(url); revoke(url); };
  function fromData(url) {
    const m = /^data:([^,]*),(.*)$/s.exec(url);
    if (!m) return null;
    const type = m[1].split(';')[0];
    try {
      if (!/;base64/i.test(m[1])) return new Blob([decodeURIComponent(m[2])], { type });
      const bin = atob(m[2]), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type });
    } catch { return null; }
  }
  let toast = null, timer = 0;
  function say(text, action) {
    style(); toast?.remove(); clearTimeout(timer);
    toast = el('div', 'den-t'); toast.setAttribute('role', 'status'); toast.append(el('span', '', text));
    if (action) {
      const go = el('button', '', 'Guardar'), x = el('button', 'den-x', 'Não');
      go.onclick = (e) => { e.stopPropagation(); toast.remove(); action(); };
      x.onclick = (e) => { e.stopPropagation(); toast.remove(); };
      toast.append(go, x);
    }
    host().append(toast);
    timer = setTimeout(() => toast.remove(), action ? 9000 : 3500);
  }
  function offer(a) {
    if (!a.hasAttribute('download')) return;
    const blob = blobs.get(a.href) || (a.href.startsWith('data:') ? fromData(a.href) : null);
    if (!blob) return;
    const name = a.download || 'arquivo';
    setTimeout(() => say('Guardar cópia no Azure Den?', async () => {
      try {
        lib = lib || await load();
        const list = await lib.all();
        const folder = list.find((n) => n.type === 'folder' && !n.parent && !n.trashed && n.name === lib.cleanName(app)) || await lib.mkdir('', app);
        await lib.add(folder?.id || '', name, blob);
        say(`Guardado em Meus arquivos / ${app}`); refresh();
      } catch (e) { say(e?.message || 'Não foi possível guardar.'); }
    }), 0);
  }

  HTMLInputElement.prototype.click = function click() {
    if (!this.isConnected && wanted(this)) return choose(this);
    return inputClick.call(this);
  };
  HTMLAnchorElement.prototype.click = function click() {
    if (!this.isConnected) offer(this);
    return anchorClick.call(this);
  };
  addEventListener('click', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && wanted(t)) { e.preventDefault(); e.stopPropagation(); choose(t); return; }
    const a = t instanceof Element && t.closest('a[download]');
    if (a) offer(a);
  }, true);
  addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  window.azureDenPonte = { version: 1, refresh, tema: theme };
  refresh();
})();
