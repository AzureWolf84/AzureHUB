// Calendário com os compromissos e tarefas com data do app Tarefas.
import * as agenda from './agenda.js';
import * as alerts from './alerts.js';
import { ICONS } from './icons.js';
import { esc, bySlugOf } from './catalog.js';

const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const long = (s) => { const t = new Date(`${s}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); return t[0].toUpperCase() + t.slice(1); };

export const agendaScreen = {
  title: 'Agenda', icon: ICONS.agenda, size: [560, 720],
  html: () => `<div class="agenda"><div data-missing hidden><p>A agenda usa os dados do app Tarefas. Abra o Tarefas uma vez neste aparelho.</p><div class="row"><button type="button" class="btn" data-app="tarefas">Abrir Tarefas</button></div></div>
    <div data-main hidden><header class="month-head"><button type="button" class="btn alt small" data-a="prev" aria-label="Mês anterior">‹</button><h3 data-title></h3><button type="button" class="btn alt small" data-a="next" aria-label="Próximo mês">›</button><button type="button" class="btn alt small" data-a="today">Hoje</button></header>
    <div class="grid" data-grid></div><h3 data-day></h3><ul class="events" data-list></ul>
    <form class="form" data-form autocomplete="off"><h4 data-form-title>Novo compromisso</h4><label class="field">Título<input name="title" maxlength="200" required></label>
      <div class="pair"><label class="field">Data<input type="date" name="date" required></label><label class="field">Hora<input type="time" name="time"></label></div>
      <label class="field">Local<input name="local" maxlength="200"></label>
      <div class="row"><button class="btn" data-save>Adicionar</button><button type="button" class="btn alt" data-a="cancel" hidden>Cancelar edição</button></div></form>
    <label class="field">Lembrete<select data-lead>${agenda.LEADS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
    <p class="hint" data-note></p><div class="row"><button type="button" class="btn alt small" data-a="alerts" hidden>Permitir avisos</button><button type="button" class="btn alt small" data-app="tarefas">Abrir Tarefas</button></div></div></div>`,
  wire(el, ctx) {
    const root = el.querySelector('.agenda'), $ = (s) => root.querySelector(s), form = $('[data-form]');
    let items = [], day = agenda.iso(new Date()), month = new Date(), editing = '', sure = '', alive = true;
    month.setDate(1);
    const fail = (x) => ctx.toast(x?.message || 'Não foi possível gravar');
    const note = () => {
      $('[data-note]').textContent = `O lembrete aparece enquanto o Den está aberto, mesmo minimizado. Com o Den encerrado, ele não toca.${alerts.on() ? '' : ' Sem a permissão de avisos, aparece só dentro do Den.'}`;
      $('[data-a=alerts]').hidden = alerts.on() || !alerts.supported;
    };
    function draw() {
      const y = month.getFullYear(), m = month.getMonth(), today = agenda.iso(new Date()), count = {};
      for (const t of items) if (t.status !== 'done') count[t.dueDate] = (count[t.dueDate] || 0) + 1;
      const title = month.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
      $('[data-title]').textContent = title[0].toUpperCase() + title.slice(1);
      const days = new Date(y, m + 1, 0).getDate(), lead = new Date(y, m, 1).getDay();
      $('[data-grid]').innerHTML = WEEK.map((d) => `<b aria-hidden="true">${d}</b>`).join('') + '<span></span>'.repeat(lead) + Array.from({ length: days }, (_, i) => {
        const key = agenda.iso(new Date(y, m, i + 1)), n = count[key] || 0;
        return `<button type="button" data-d="${key}" class="${key === today ? 'today' : ''}${n ? ' has' : ''}" aria-pressed="${key === day}" aria-label="${long(key)}${n ? `, ${n} ${n === 1 ? 'item' : 'itens'}` : ''}">${i + 1}${n ? `<i>${n}</i>` : ''}</button>`;
      }).join('');
      $('[data-day]').textContent = long(day);
      const rows = items.filter((t) => t.dueDate === day);
      $('[data-list]').innerHTML = rows.map((t) => {
        const id = esc(t.id), done = t.status === 'done';
        return `<li class="${done ? 'done' : ''}"><div><b>${esc(t.title)}</b><small>${[t.dueTime || 'Dia inteiro', t.local, t.recurrence ? 'Repete' : ''].filter(Boolean).map(esc).join('. ')}</small></div><div class="row">${t.recurrence ? '' : `<button type="button" class="btn small alt" data-done="${id}">${done ? 'Reabrir' : 'Concluir'}</button>`}<button type="button" class="btn small alt" data-edit="${id}">Editar</button><button type="button" class="btn small danger" data-del="${id}">${sure === t.id ? 'Toque de novo' : 'Excluir'}</button></div></li>`;
      }).join('') || '<li class="hint">Nada neste dia.</li>';
    }
    async function load() {
      let found;
      try { found = await agenda.list(); } catch { found = null; }
      if (!alive) return;
      $('[data-missing]').hidden = found !== null; $('[data-main]').hidden = found === null;
      items = found || []; draw();
    }
    const reset = () => {
      editing = ''; form.reset(); form.elements.date.value = day;
      $('[data-form-title]').textContent = 'Novo compromisso'; $('[data-save]').textContent = 'Adicionar'; $('[data-a=cancel]').hidden = true;
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      try {
        // A observação feita no Tarefas não é tocada pela edição daqui.
        const old = items.find((t) => t.id === editing);
        const saved = editing ? await agenda.update(editing, { ...data, notes: old?.notes }) : await agenda.create(data);
        day = saved.dueDate; month = new Date(`${day}T12:00:00`); month.setDate(1); reset(); ctx.toast('Salvo no Tarefas'); await load();
      } catch (x) { fail(x); }
    });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b || b.closest('[data-form] [data-save]') || b.dataset.app) return;
      const { a, d, done, edit, del } = b.dataset;
      if (del !== sure) sure = '';
      try {
        if (d) { day = d; if (!editing) form.elements.date.value = d; }
        else if (a === 'prev' || a === 'next') month.setMonth(month.getMonth() + (a === 'next' ? 1 : -1));
        else if (a === 'today') { day = agenda.iso(new Date()); month = new Date(); month.setDate(1); if (!editing) form.elements.date.value = day; }
        else if (a === 'cancel') reset();
        else if (a === 'alerts') { await alerts.toggle(); note(); }
        else if (done) { const t = items.find((x) => x.id === done); await agenda.setDone(done, t.status !== 'done'); await load(); return; }
        else if (edit) {
          const t = items.find((x) => x.id === edit); editing = edit;
          form.elements.title.value = t.title; form.elements.date.value = t.dueDate; form.elements.time.value = t.dueTime || ''; form.elements.local.value = t.local || '';
          $('[data-form-title]').textContent = 'Editar compromisso'; $('[data-save]').textContent = 'Salvar'; $('[data-a=cancel]').hidden = false; form.elements.title.focus();
          return;
        } else if (del) {
          if (sure === del) { await agenda.remove(del); sure = ''; if (editing === del) reset(); ctx.toast('Foi para a lixeira do Tarefas'); await load(); return; }
          sure = del;
        } else return;
      } catch (x) { fail(x); await load(); return; }
      draw();
    });
    $('[data-lead]').value = agenda.lead();
    $('[data-lead]').addEventListener('change', (e) => { if (!agenda.setLead(e.target.value)) ctx.toast('O navegador não permitiu salvar'); });
    const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('tarefas-app') : null;
    if (channel) channel.onmessage = () => load();
    const seen = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', seen);
    note(); reset(); load();
    return () => { alive = false; channel?.close(); document.removeEventListener('visibilitychange', seen); };
  },
};
