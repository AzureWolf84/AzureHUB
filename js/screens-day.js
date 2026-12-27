import * as day from './day.js';
import { esc, bySlugOf } from './catalog.js';
import { iconOf } from './screens-apps.js';
import { ACTIONS } from './actions.js';
import { ICONS } from './icons.js';

const waiting = (i) => ({ main: `Abra ${i.short} uma vez`, sub: 'O resumo aparece em seguida', lines: [] });
const stamp = (at) => { const d = new Date(at), t = day.iso(new Date()), h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), w = day.when(day.iso(d), t); return w === 'hoje' ? `Dados de ${h}` : `Dados de ${w}, ${h}`; };

/* ---------- Início ---------- */
export function homeDay() {
  if (!day.asked()) return `<div class="ask"><h2>Seu dia aqui</h2><p>Escolha quais apps podem mostrar um resumo nesta tela.</p><div class="row"><button type="button" class="btn" data-go="resumo">Escolher apps</button><button type="button" class="btn alt" data-day-no>Agora não</button></div></div>`;
  const rows = day.rows(); if (!rows.length) return '';
  return `<header><h2>Seu dia${day.demo ? ' <em>Exemplo</em>' : ''}</h2><button type="button" class="link" data-go="resumo">Ver tudo</button></header><ul>${rows.map(({ item, data }) => { const d = data || waiting(item); return `<li><button type="button" class="dayrow ${d.tone || ''}" data-app="${esc(item.slug)}" aria-label="${esc(`${item.name}: ${d.main}. ${d.sub}. Abrir`)}">${iconOf(item)}<span><b>${esc(d.main)}</b><small>${esc(d.sub)}</small></span></button></li>`; }).join('')}</ul>`;
}
export const homeActions = () => ACTIONS.map((a) => `<button type="button" data-go="acao-${a.id}">${ICONS[a.icon]}<span>${a.title}</span></button>`).join('');

/* ---------- Seu dia, completo ---------- */
let reveal = false;
function block({ id, item, data }) {
  const d = data || waiting(item), rest = d.total > d.lines.length && id !== 'scanner' ? d.total - d.lines.length : 0;
  return `<section class="dayblock"><div class="who">${iconOf(item)}<div><h3>${esc(item.name)}</h3><p>${esc(d.main)}${d.sub ? `. ${esc(d.sub)}` : ''}</p></div><button type="button" class="btn alt small" data-app="${esc(item.slug)}" aria-label="Abrir ${esc(item.name)}">Abrir</button></div>
    ${d.secret ? `<dl class="facts">${d.secret.map(([k, v]) => `<div><dt>${k}</dt><dd>${reveal ? esc(v) : '<span class="veil" aria-label="Valor oculto">R$ ••••</span>'}</dd></div>`).join('')}</dl><button type="button" class="btn alt small" data-reveal aria-pressed="${reveal}">${reveal ? 'Ocultar valores' : 'Mostrar valores'}</button>` : ''}
    ${d.lines.length ? `<ul class="lines">${d.lines.map(([a, b, money, lap]) => `<li><span>${esc(a)}</span>${b ? `<small>${esc(b)}</small>` : ''}${lap ? `<b>${esc(lap)}</b>` : money && reveal ? `<b>${esc(money)}</b>` : ''}</li>`).join('')}</ul>` : ''}${rest ? `<p class="hint">Mais ${rest} no app.</p>` : ''}${data ? `<p class="hint">${stamp(data.at)}${data.from ? `, de ${esc(data.from)}` : ''}</p>` : ''}</section>`;
}
const perms = () => `<section class="perms"><h3>O que o Den pode ler</h3><p>${day.demo ? 'Nesta prévia os dados são de exemplo. No endereço publicado, nada aparece antes da sua permissão.' : 'Cada app autorizado grava um resumo de até 2 KB neste navegador. Desligar apaga o resumo na hora. Só sai do aparelho o que você ligar em Aparelhos, cifrado.'}</p>
  <ul>${day.SOURCES.map((s) => { const i = bySlugOf(s.id); return i ? `<li><label class="check"><input type="checkbox" data-grant="${s.id}" ${day.granted().includes(s.id) ? 'checked' : ''}>${iconOf(i)}<span><b>${esc(i.name)}</b><small>${s.shows}</small></span></label></li>` : ''; }).join('')}</ul>
  <p class="hint">Os números valem para este navegador. Um registro feito em outro aparelho só aparece aqui se o próprio app sincronizar.</p></section>`;
export const dayScreen = {
  title: 'Seu dia', size: [640, 660], html: () => '<div data-day></div>',
  wire(el, ctx) {
    reveal = false; const box = el.querySelector('[data-day]'); let last = '';
    const draw = () => {
      const rows = day.rows(), html = rows.length ? rows.map(block).join('') + perms() : perms(); if (html === last) return; last = html;
      const at = document.activeElement, key = box.contains(at) && ['data-grant', 'data-app', 'data-reveal'].map((k) => at.hasAttribute(k) && `[${k}="${at.getAttribute(k)}"]`).find(Boolean);
      box.innerHTML = html; if (key) box.querySelector(key)?.focus({ preventScroll: true });
    };
    box.addEventListener('change', (e) => { const id = e.target.dataset.grant; if (!id) return; const on = e.target.checked; if (!day.toggle(id, on)) { ctx.toast('O navegador não permitiu salvar'); return; } if (!day.demo) ctx.toast(on ? `Abra ${bySlugOf(id).short} uma vez para o resumo aparecer` : 'Resumo apagado'); });
    box.addEventListener('click', (e) => { if (e.target.closest('[data-reveal]')) { reveal = !reveal; draw(); } });
    draw(); const off = day.onDay(draw), timer = setInterval(draw, 30000);
    return () => { off(); clearInterval(timer); };
  },
};
