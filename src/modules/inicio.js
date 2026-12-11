import { dayInZone } from '../domain.js';
import { el, card } from '../ui.js';

export async function home(ctx) {
  const { store: db, today, zone } = ctx;
  const read = (module, table) => ctx.enabledModules.includes(module) ? db.list(table) : [];
  const [events, habits, purchases, records] = await Promise.all([
    read('agenda', 'agenda'), read('habitos', 'habitos'), read('compras', 'compras'), read('habitos', 'habitos_registros'),
  ]);
  const todayEvents = events.filter(row => dayInZone(new Date(row.inicio), zone) === today && row.status !== 'cancelado');
  const completed = new Set(records.filter(row => row.data === today && row.status === 'concluido').map(row => row.habito_id));
  const summaries = [
    ['Agenda', todayEvents.length + ' compromisso(s) com início hoje', 'agenda'],
    ['Hábitos', habits.filter(row => row.ativo !== false && completed.has(row.id)).length + ' hábito(s) concluído(s) hoje', 'habitos'],
    ['Compras', purchases.filter(row => !row.comprado).length + ' item(ns) pendente(s)', 'compras'],
  ];
  const grid = el('div', null, 'grid');
  for (const [label, detail, route] of summaries) {
    if (!ctx.enabledModules.includes(route)) continue;
    const link = el('a', 'Abrir ' + label.toLowerCase());
    link.href = '#' + route;
    grid.append(card(label, el('p', detail), link));
  }
  return grid.childElementCount ? grid : el('p', 'Nenhum módulo adicional disponível.', 'muted');
}
