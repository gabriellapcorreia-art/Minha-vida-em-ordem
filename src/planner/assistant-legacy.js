import { parseCommand, normalize, toInstant, localDateTime } from '../domain.js';
import { UserError } from '../errors.js';
import { taskDependency } from './rules.js';
import { parseAgendaChange, prepareAgendaChange } from './assistant-records.js';

const kinds = {
  agenda: ['agenda', 'titulo'], compras: ['compras', 'nome'], habitos: ['habitos', 'nome'],
  conquistas: ['conquistas', 'titulo'], notas: ['test_notes', 'content'],
};

export function legacyCommand(text, day) {
  const established = parseCommand(text, day);
  if (established) return established;
  const agenda = parseAgendaChange(text);
  if (agenda) return { ...agenda, type: 'event-change' };
  const match = text.match(/^(consultar|criar|editar|cancelar|concluir)\s+(agenda|compras|h[áa]bitos|conquistas|notas)(?:\s*:\s*(.+?)(?:\s*\|\s*(.+))?)?$/iu);
  if (!match) return null;
  return { type: 'legacy-record', verb: normalize(match[1]), route: normalize(match[2]), name: match[3]?.trim(), value: match[4]?.trim() };
}

export async function prepareLegacy(ctx, action, plan) {
  const route = { event: 'agenda', 'event-change': 'agenda', purchase: 'compras', habit: 'habitos' }[action.type] ?? action.route;
  if (!ctx.enabledModules.includes(route)) throw new UserError('Este módulo está desativado.');
  const [table, key] = kinds[route];
  const rows = await ctx.store.list(table);
  const add = (source, fields, target = table) => {
    const entry = { table: target, id: source?.id ?? crypto.randomUUID(), before: source ?? null, fields };
    if (plan.legacy.some(row => row.table === target && (row.id === entry.id ||
      !row.before && !entry.before && JSON.stringify(row.fields) === JSON.stringify(entry.fields)))) {
      throw new UserError('Há alterações repetidas no mesmo lote.');
    }
    plan.legacy.push(entry);
  };
  if (action.type === 'event-change') {
    const { event, patch, task } = await prepareAgendaChange(ctx, action, { linked: ctx.enabledModules.includes('projetos') });
    const { name, ...before } = event;
    if (task) {
      const fields = { agendaPending: false };
      if (patch.titulo) fields.name = patch.titulo;
      if (patch.status) fields.state = { concluido: 'concluida', cancelado: 'cancelada' }[patch.status];
      if (patch.inicio) {
        const [day, time] = localDateTime(patch.inicio, ctx.zone).split('T');
        fields.deadline = day;
        fields.agendaTime = patch.dia_inteiro ? '' : time;
      }
      plan.changes.push({ kind: 'tasks', before: task, id: task.id, fields,
        validate: (row, list) => taskDependency(row, list('tasks')) });
    }
    add(before, patch);
    plan.requiresConfirmation ||= action.verb === 'cancelar';
    plan.steps.push('Atualizar compromisso ' + name);
    return;
  }
  const find = () => {
    const matches = rows.filter(row => normalize(row[key]) === normalize(action.name ?? '') && (route !== 'habitos' || row.ativo !== false));
    if (matches.length !== 1) throw new UserError('Informe o título exato de um único registro.');
    return matches[0];
  };
  if (action.type === 'event') {
    const start = toInstant(action.start, ctx.zone);
    if (rows.some(row => row.status !== 'cancelado' && Date.parse(row.inicio) === Date.parse(start) && normalize(row.titulo) === normalize(action.name))) {
      throw new UserError('Esse compromisso já está na agenda.');
    }
    add(null, { titulo: action.name, inicio: start });
  } else if (action.type === 'habit') {
    const habit = find();
    const current = (await ctx.store.list('habitos_registros')).find(row => row.data === action.day && row.habito_id === habit.id);
    if (current?.status === 'concluido') throw new UserError('O hábito já foi concluído nesta data.');
    add(current, { habito_id: habit.id, data: action.day, status: 'concluido' }, 'habitos_registros');
  } else if (action.type === 'purchase' || action.verb === 'criar' && route !== 'agenda') {
    if (!action.name || action.name.length > (route === 'notas' ? 1000 : 150)) throw new UserError('Confira o tamanho do registro.');
    if (rows.some(row => normalize(row[key]) === normalize(action.name) && !row.comprado && row.ativo !== false)) throw new UserError('Já existe um registro com esse título.');
    add(null, { [key]: action.name });
  } else if (action.verb === 'consultar') {
    const selected = action.name ? [find()] : rows;
    plan.reads ??= [];
    plan.reads.push(route + ' · ' + selected.length + ' registro(s)' + (selected.length ? ' · ' + selected.slice(0, 5).map(row => row[key]).join(', ') : ''));
    return;
  } else if (action.verb === 'editar' && action.value && action.value.length <= (route === 'notas' ? 1000 : 150) && route !== 'agenda') {
    add(find(), { [key]: action.value });
  } else if (action.verb === 'concluir' && route === 'compras') {
    add(find(), { comprado: true, data_compra: new Date().toISOString() });
  } else if (action.verb === 'cancelar' && route === 'habitos') {
    add(find(), { ativo: false });
    plan.requiresConfirmation = true;
  } else {
    throw new UserError('Use a tela do módulo para esta alteração.');
  }
  plan.steps.push('Atualizar ' + route + ' · ' + action.name);
}
