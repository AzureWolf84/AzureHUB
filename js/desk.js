// Arrumação dos ícones do início. Só contas com listas, sem tela.
// A ordem vem dos favoritos; a pasta é um nome compartilhado por favoritos.
export function group(ids, folders = {}) {
  const out = [], seen = new Map();
  for (const id of ids) {
    const name = folders[id];
    if (!name) { out.push({ id }); continue; }
    if (seen.has(name)) seen.get(name).ids.push(id);
    else { const f = { name, ids: [id] }; seen.set(name, f); out.push(f); }
  }
  // Pasta com um app só não faz sentido: volta a ser ícone solto.
  return out.map((e) => (e.ids && e.ids.length < 2 ? { id: e.ids[0] } : e));
}
export function flatten(list) {
  const ids = [], folders = {};
  for (const e of list) {
    if (!e.ids) ids.push(e.id);
    else for (const id of e.ids) { ids.push(id); if (e.ids.length > 1) folders[id] = e.name; }
  }
  return { ids, folders };
}
export function freeName(list, base = 'Pasta') {
  const used = new Set(list.filter((e) => e.ids).map((e) => e.name));
  let name = base, n = 2;
  while (used.has(name)) name = `${base.slice(0, 20)} ${n++}`;
  return name;
}
// Leva o item "from" para antes da posição "before" (contada na lista atual).
export function move(list, from, before) {
  if (!list[from]) return list;
  const out = [...list], [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, before > from ? before - 1 : before)), 0, item);
  return out;
}
export function merge(list, from, onto) {
  const a = list[from], b = list[onto];
  if (!a || !b || from === onto) return list;
  const name = b.ids ? b.name : a.ids ? a.name : freeName(list);
  const folder = { name, ids: [...(b.ids || [b.id]), ...(a.ids || [a.id])] };
  return list.map((e, i) => (i === onto ? folder : e)).filter((_, i) => i !== from);
}
export function takeOut(list, at, id) {
  const f = list[at];
  if (!f?.ids?.includes(id)) return list;
  const rest = f.ids.filter((x) => x !== id), out = [...list];
  out.splice(at, 1, rest.length > 1 ? { name: f.name, ids: rest } : { id: rest[0] }, { id });
  return out;
}
export const dissolve = (list, at) => (list[at]?.ids ? [...list.slice(0, at), ...list[at].ids.map((id) => ({ id })), ...list.slice(at + 1)] : list);
export function rename(list, at, name) {
  const f = list[at], clean = String(name).trim().slice(0, 24);
  if (!f?.ids || !clean || clean === f.name) return list;
  const next = freeName(list.filter((_, i) => i !== at), clean);
  return list.map((e, i) => (i === at ? { name: next, ids: e.ids } : e));
}
