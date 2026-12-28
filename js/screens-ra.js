// Janelas de conquistas: a conta e as conquistas de um jogo da estante.
import * as games from './games.js';
import * as ra from './ra.js';
import { esc } from './catalog.js';

const JF = 'https://antelmojogosfechados.lovable.app/trofeus';

function sheet(label) {
  const d = document.createElement('dialog');
  d.className = 'openwith gameopt trophies'; d.setAttribute('aria-label', label);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target.closest('[data-x=close]')) d.close(); });
  document.body.append(d); d.showModal();
  return d;
}
const close = '<button type="button" class="link" data-x="close">Fechar</button>';

export async function accountSheet(after) {
  const d = sheet('Conquistas'), who = await ra.account();
  d.innerHTML = `<h2>Conquistas</h2>${who ? `<p>Conta: <b>${esc(who.user)}</b></p>
    <p class="hint">Abra “⋯” em um jogo e toque em Conquistas.</p>
    <button type="button" class="btn alt" data-x="forget">Desconectar deste aparelho</button>`
    : `<p class="hint">Usa a internet. Seu usuário e sua Web API Key ficam só neste aparelho e são enviados apenas ao retroachievements.org. Pegue a chave em retroachievements.org, em Settings, “Web API Key”. Não é a sua senha.</p>
    <form data-connect><input name="user" autocomplete="off" autocapitalize="off" maxlength="40" aria-label="Usuário do RetroAchievements" placeholder="Usuário" required><input name="key" type="password" autocomplete="off" maxlength="64" aria-label="Web API Key" placeholder="Web API Key" required><button class="btn small">Conectar</button></form>`}
    <p role="status" data-msg></p><a class="btn alt" href="${JF}" target="_blank" rel="noopener noreferrer">Ver troféus no Jogos Fechados</a>
    <p class="hint">Jogar no Den não desbloqueia conquistas.</p>${close}`;
  d.querySelector('[data-connect]')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target, msg = d.querySelector('[data-msg]'), button = form.querySelector('button');
    button.disabled = true; msg.textContent = 'Conferindo…';
    try { await ra.connect(form.elements.user.value, form.elements.key.value); d.close(); await (after ? after() : accountSheet()); }
    catch (x) { msg.textContent = x.message; button.disabled = false; }
  });
  d.querySelector('[data-x=forget]')?.addEventListener('click', async () => { await ra.forget(); d.close(); accountSheet(); });
}

export async function gameSheet(id) {
  const g = (await games.list()).find((x) => x.id === id); if (!g) return;
  const who = await ra.account();
  if (!who) return accountSheet(() => gameSheet(id));
  const [title] = games.titleOf(g), d = sheet(`Conquistas de ${title}`);
  d.innerHTML = `<h2>${esc(title)}</h2><p role="status" data-msg>Procurando…</p><div data-body></div>${close}`;
  const msg = d.querySelector('[data-msg]'), body = d.querySelector('[data-body]');

  const pick = async (why) => {
    const rows = await ra.gameList(g.kind, who);
    msg.textContent = why;
    body.innerHTML = `<input type="search" aria-label="Nome do jogo no RetroAchievements" value="${esc(title)}"><ul class="found"></ul>`;
    const input = body.querySelector('input'), list = body.querySelector('ul');
    const show = () => {
      const hits = ra.search(rows, input.value);
      list.innerHTML = hits.length ? hits.map((h) => `<li><button type="button" class="btn alt small" data-game="${h.id}">${esc(h.title)}</button></li>`).join('') : '<li class="hint">Nenhum jogo com esse nome neste console.</li>';
    };
    input.addEventListener('input', show); show();
    list.addEventListener('click', async (e) => {
      const n = Number(e.target.closest('[data-game]')?.dataset.game); if (!n) return;
      await games.update(id, { ra: n }); g.ra = n; open(n).catch(fail);
    });
  };

  const open = async (gameId) => {
    msg.textContent = 'Buscando conquistas…'; body.innerHTML = '';
    const data = await ra.progress(gameId, who), done = data.items.filter((a) => a.date);
    const points = (list) => list.reduce((s, a) => s + a.points, 0);
    msg.textContent = data.stale ? 'Sem conexão: mostrando a última cópia.' : '';
    body.innerHTML = `<p><b>${esc(data.title)}</b></p><p>${done.length} de ${data.items.length} conquistas, ${points(done)} de ${points(data.items)} pontos</p>
      <progress max="${data.items.length || 1}" value="${done.length}"></progress><ul class="cheevos">${data.items.map((a) => `<li class="${a.date ? 'won' : ''}"><img alt="" loading="lazy" width="48" height="48"><div><b>${esc(a.title)}</b><span>${esc(a.text)}</span><small>${a.points} pontos${a.date ? `, obtida em ${esc(a.date.slice(0, 10).split('-').reverse().join('/'))}${a.hardcore ? ' (hardcore)' : ''}` : ''}</small></div></li>`).join('')}</ul>
      <button type="button" class="link" data-x="other">Não é este jogo</button>`;
    body.querySelectorAll('img').forEach((img, i) => { const a = data.items[i]; if (a.badge) img.src = `${ra.MEDIA}/Badge/${a.badge}${a.date ? '' : '_lock'}.png`; });
    body.querySelector('[data-x=other]').addEventListener('click', () => pick('Escolha o jogo certo.').catch(fail));
  };

  const fail = (x) => {
    msg.textContent = x.message;
    if (!body.querySelector('[data-x=account]')) {
      body.insertAdjacentHTML('beforeend', '<button type="button" class="btn alt small" data-x="account">Conta do RetroAchievements</button>');
      body.querySelector('[data-x=account]').addEventListener('click', () => { d.close(); accountSheet(() => gameSheet(id)); });
    }
  };

  try {
    const found = await ra.identify(g, who);
    if (found) await open(found);
    else await pick(g.kind === 'ps1' ? 'PlayStation: escolha o jogo pelo nome.' : 'Não reconheci este arquivo (tradução, modificação ou versão sem conquistas). Escolha pelo nome.');
  } catch (x) { fail(x); }
}
