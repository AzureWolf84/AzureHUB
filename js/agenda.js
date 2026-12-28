// Agenda do Den sobre os dados do Tarefas: compromisso é uma tarefa com data. Os dois apps dividem o endereço,
// então o que se grava aqui aparece no calendário do Tarefas, e o contrário. O código do Tarefas não muda.
const DB = 'tarefas-app';
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (t) => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error || new Error('Gravação interrompida')); });
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

// Nunca cria o banco: sem o Tarefas aberto ao menos uma vez, não há onde gravar.
async function open() {
  if (indexedDB.databases && !(await indexedDB.databases()).some((d) => d.name === DB)) return null;
  let created = false;
  const r = indexedDB.open(DB);
  r.onupgradeneeded = () => { created = true; r.transaction.abort(); };
  let db;
  try { db = await req(r); } catch (e) { if (created) return null; throw e; }
  db.onversionchange = () => db.close();
  if (!db.objectStoreNames.contains('tasks')) { db.close(); return null; }
  return db;
}
function tell() {
  if (!('BroadcastChannel' in globalThis)) return;
  const c = new BroadcastChannel(DB); c.postMessage('changed'); c.close();
}
const visible = (t) => t && !t.deletedAt && !t.archivedAt && typeof t.dueDate === 'string' && validDate(t.dueDate);
export const byTime = (a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || '99').localeCompare(b.dueTime || '99') || String(a.title).localeCompare(String(b.title), 'pt-BR');
/* null = o Tarefas ainda não foi aberto neste aparelho. */
export async function list() {
  const db = await open(); if (!db) return null;
  try { return (await req(db.transaction('tasks').objectStore('tasks').getAll())).filter(visible).sort(byTime); } finally { db.close(); }
}
// Lê e grava na mesma transação, para não passar por cima de uma edição feita no Tarefas nesse meio tempo.
async function change(id, fn) {
  const db = await open(); if (!db) throw new Error('Abra o Tarefas uma vez neste aparelho.');
  try {
    const t = db.transaction('tasks', 'readwrite'), os = t.objectStore('tasks'), end = done(t);
    const old = id ? await req(os.get(id)) : null;
    if (id && !old) { await end; throw new Error('Este compromisso não existe mais.'); }
    let next;
    try { next = fn(old); os.put(next); } catch (e) { t.abort(); await end.catch(() => {}); throw e; }
    await end; tell(); return next;
  } finally { db.close(); }
}
function fields({ title, date, time, local, notes }) {
  const f = { title: String(title || '').trim(), dueDate: date, dueTime: time || null, local: String(local || '').trim(), notes: String(notes || '') };
  // Os mesmos limites que o Tarefas aplica.
  if (!f.title) throw new Error('Informe o título.');
  if (f.title.length > 200) throw new Error('Use no máximo 200 caracteres no título.');
  if (f.local.length > 200 || f.notes.length > 5000) throw new Error('Texto longo demais.');
  if (!validDate(f.dueDate)) throw new Error('Data inválida.');
  if (f.dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(f.dueTime)) throw new Error('Horário inválido.');
  return f;
}
export const create = (data) => {
  const f = fields(data), now = new Date().toISOString();
  return change(null, () => ({ ...f, id: crypto.randomUUID(), priority: 2, status: 'todo', categoryId: null, tags: ['agenda'], subtasks: [], recurrence: null, seriesId: null, noteId: null,
    archivedAt: null, completedAt: null, completedDate: null, deletedAt: null, order: Date.now(), createdAt: now, updatedAt: now }));
};
export const update = (id, data) => { const f = fields(data); return change(id, (old) => ({ ...old, ...f, updatedAt: new Date().toISOString() })); };
// Vai para a lixeira do Tarefas, de onde pode ser restaurado.
export const remove = (id) => change(id, (old) => { const now = new Date().toISOString(); return { ...old, deletedAt: now, updatedAt: now }; });
export const setDone = (id, value) => change(id, (old) => {
  // Concluir uma série cria a próxima ocorrência, regra que é do Tarefas.
  if (old.recurrence) throw new Error('Tarefa repetida: conclua no app Tarefas.');
  const now = new Date();
  return { ...old, status: value ? 'done' : 'todo', completedAt: value ? now.toISOString() : null, completedDate: value ? iso(now) : null, updatedAt: now.toISOString() };
});

/* ---------- Lembretes enquanto o Den está aberto ---------- */
export const LEADS = [['', 'Sem lembrete'], ['0', 'Na hora'], ['10', '10 minutos antes'], ['30', '30 minutos antes'], ['60', '1 hora antes']];
export const due = (items, now, lead, sent) => {
  if (lead === '') return [];
  const out = [];
  for (const t of items) {
    if (!t.dueTime || t.status === 'done') continue;
    const at = new Date(`${t.dueDate}T${t.dueTime}:00`).getTime(), key = `${t.id}|${t.dueDate}|${t.dueTime}`;
    // Janela de 10 minutos após a hora: quem abre o Den muito depois não recebe aviso velho.
    if (now >= at - Number(lead) * 60000 && now < at + 600000 && !sent.has(key)) { sent.add(key); out.push(t); }
  }
  return out;
};
const KEY = 'azure-den.agenda';
export const lead = () => { try { const v = localStorage.getItem(KEY); return LEADS.some(([k]) => k === v) ? v : '10'; } catch { return ''; } };
export const setLead = (v) => { try { localStorage.setItem(KEY, v); return true; } catch { return false; } };
export function watch(show) {
  const sent = new Set();
  const look = async () => {
    try { const items = await list(); if (items) for (const t of due(items, Date.now(), lead(), sent)) show(t); } catch { /* tenta de novo no próximo ciclo */ }
  };
  look(); setInterval(look, 30000);
}
