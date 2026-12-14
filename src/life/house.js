import { normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { habitScheduled } from '../planner/habit-schedule.js';
import { lifeEventFields, validateLifeRecord } from './operations.js';
import { routineToday } from './recurrence.js';

export function houseCommand(text) {
  const match = text.match(/^(?:concluir tarefa (?:da|de) casa\s*:|fiz a tarefa (?:da|de) casa)\s*(.+?)\s*[.!]?$/iu);
  return match ? { type: 'house-complete', name: match[1].trim() } : null;
}

export async function prepareHouse(ctx, action, plan) {
  if (!ctx.enabledModules.includes('casa')) throw new UserError('Ative Organização da casa primeiro.');
  const rows = await ctx.planner.list('tarefasdomesticas');
  const matches = routineToday(rows, ctx.today).filter(row => action.id ? [row.id, row.origin].includes(action.id)
    : normalize(row.name) === normalize(action.name));
  if (matches.length !== 1) throw new UserError('Identifique uma única tarefa doméstica prevista para hoje.');
  const row = matches[0];
  if (row.date === ctx.today && row.status === 'realizado') return;
  const isOccurrence = row.date !== ctx.today;
  const id = isOccurrence ? crypto.randomUUID() : row.id;
  const fields = isOccurrence ? { ...row, date: ctx.today, status: 'realizado', origin: row.id, recurring: 'nenhuma', intervalDays: '' }
    : { status: 'realizado' };
  delete fields.id;
  if ((row.habit || row.restock || row.scheduled) && !ctx.planner.canCommitMixed) {
    throw new UserError('A sessão precisa permitir alterações conjuntas para concluir esta tarefa vinculada.');
  }
  if (row.habit) {
    if (!ctx.enabledModules.includes('habitos')) throw new UserError('Ative o módulo Hábitos para atualizar o vínculo.');
    const habit = (await ctx.store.list('habitos')).find(item => 'habitos:' + item.id === row.habit);
    if (!habit || habit.ativo === false || !habitScheduled(habit, ctx.today, ctx.zone)) {
      throw new UserError('O hábito vinculado precisa estar ativo e programado para hoje.');
    }
    const mark = (await ctx.store.list('habitos_registros')).find(item => item.habito_id === habit.id && item.data === ctx.today);
    if (mark?.status !== 'concluido') {
      plan.legacy.push({ table: 'habitos', id: habit.id, before: habit, fields: { ativo: habit.ativo } });
      plan.legacy.push({ table: 'habitos_registros', id: mark?.id ?? crypto.randomUUID(), before: mark ?? null,
        fields: { habito_id: habit.id, data: ctx.today, status: 'concluido' } });
    }
  }
  if (row.restock) {
    if (!ctx.enabledModules.includes('compras')) throw new UserError('Ative Compras para verificar a reposição.');
    const purchases = await ctx.store.list('compras');
    const source = purchases.find(item => 'compras:' + item.id === row.restock);
    if (!source) throw new UserError('O item vinculado para reposição está indisponível.');
    if (source.comprado && !purchases.some(item => !item.comprado && !item.arquivado && normalize(item.nome) === normalize(source.nome))) {
      plan.legacy.push({ table: 'compras', id: crypto.randomUUID(), before: null, fields: { nome: source.nome, revisao_origem:0 } });
    }
  }
  if (row.scheduled) {
    if (!ctx.enabledModules.includes('agenda')) throw new UserError('Ative a Agenda para atualizar o vínculo.');
    const event = (await ctx.store.list('agenda')).find(item => item.id === id);
    if (!isOccurrence && !event) throw new UserError('O compromisso vinculado está indisponível.');
    plan.legacy.push({ table: 'agenda', id, before: event ?? null,
      fields: event ? {status:'concluido'} : {...lifeEventFields({ ...row, ...fields }, 'Organização da casa', ctx.zone),revisao_origem:0} });
  }
  if (isOccurrence) (plan.checks ??= []).push({ kind: 'tarefasdomesticas', before: row, undo:true });
  plan.changes.push({ kind: 'tarefasdomesticas', id, before: isOccurrence ? null : row, fields,
    validate: (updated, list) => validateLifeRecord('tarefasdomesticas', updated, list) });
  plan.steps.push('Concluir a tarefa doméstica de hoje e atualizar os vínculos configurados');
}
