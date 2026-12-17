import { chooseRoutine, routineState } from './routine-versions.js';
import { habitScheduled } from './habit-schedule.js';
import { dayInZone, normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { eventOnDay } from './rules.js';
import { prepareLegacy } from './assistant-legacy.js';

export async function prepareChecklistBatch(ctx, plan, { list, items = [], marks = [], except, habitsOnly = false }) {
  const day = ctx.today;
  const scoped = route => ctx.enabledModules.includes(route);
  if (habitsOnly && !scoped('habitos')) throw new UserError('O módulo Hábitos está desativado.');
  const [habits, records, agenda] = await Promise.all([
    scoped('habitos') && (habitsOnly || items.some(row => row.kind === 'habit')) ? ctx.store.list('habitos') : [],
    scoped('habitos') && (habitsOnly || items.some(row => row.kind === 'habit')) ? ctx.store.list('habitos_registros') : [],
    scoped('agenda') && items.some(row => row.kind === 'event') ? ctx.store.list('agenda') : [],
  ]);
  const routines = await ctx.planner.list('rituais');
  const selected = plan.routineSelections?.get(day) ?? chooseRoutine(routines,day,day);
  const habitItems = habitsOnly ? habits.map(row => ({ kind: 'habit', reference: row.id })) : items;
  const candidates = [];
  const seen = new Set();
  for (const item of habitItems) {
    if (item.archived) continue;
    const identity = item.kind + ':' + (item.reference ?? item.id);
    if (seen.has(identity)) continue;
    seen.add(identity);
    if (item.kind === 'manual' && (!item.due || item.due <= day)) {
      candidates.push({ item, name: item.name, mark: marks.find(row => row.item === item.id && row.date === day) });
    }
    const habit = item.kind === 'habit' && habits.find(row => row.id === item.reference && row.ativo !== false);
    if (habit && habitScheduled(habit, day, ctx.zone)) {
      candidates.push({ item, habit, name: habit.nome, record: records.find(row => row.habito_id === habit.id && row.data === day) });
    }
    const event = item.kind === 'event' && agenda.find(row => row.id === item.reference && row.status !== 'cancelado' && !row.arquivado &&
      eventOnDay(row, day, value => dayInZone(new Date(value), ctx.zone)));
    if (event) candidates.push({ item, event, name: event.titulo });
  }
  const target = except ? normalize(except) : '';
  let exclusions = target ? candidates.filter(row => normalize(row.name) === target) : [];
  if (target && !exclusions.length) exclusions = candidates.filter(row => normalize(row.name) === target.replace(/^(a|o|as|os) /, ''));
  if (except && exclusions.length !== 1) throw new UserError('Identifique uma única exceção entre os itens elegíveis. Nada foi gravado.');
  const open = candidates.filter(row => !exclusions.includes(row) && !row.mark?.done &&
    (row.event || routineState(selected,row.item.kind + ':' + (row.item.reference ?? row.item.id),row.record?.status) !== 'dispensado') &&
    row.record?.status !== 'concluido' && row.event?.status !== 'concluido');
  if (open.some(row => row.habit || row.event) && !ctx.planner.canCommitMixed) {
    throw new UserError('Use a prévia autenticada para concluir itens vinculados no mesmo lote.');
  }
  plan.excludedHabitIds = exclusions.flatMap(row => row.habit ? [row.habit.id] : []);
  for (const { item, habit, event, mark, record } of open) {
    if (list) {
      plan.checks ??= [];
      plan.checks.push({ kind: 'checklistItems', before: item });
    }
    if (habit) {
      if (plan.legacy.some(step => step.table === 'habitos_registros' && step.fields.habito_id === habit.id &&
          step.fields.data === day && step.fields.status === 'concluido')) continue;
      await prepareLegacy(ctx, { type: 'habit', name: habit.nome, day, reference: habit.id, expected: habit, expectedRecord: record ?? null, guardHabit: true }, plan);
    }
    else if (event) await prepareLegacy(ctx, { type: 'event-change', verb: 'concluir', detail: event.titulo, reference: event.id, expected: event }, plan);
    else {
      const identity = { item: item.id, date: day };
      plan.changes.push({ kind: 'checklistMarks', id: crypto.randomUUID(), before: mark ?? null, identity,
        fields: { ...identity, done: true } });
    }
  }
  if (list && open.length) plan.checks.push({ kind: 'checklists', before: list });
  if (!open.length) (plan.reads ??= []).push('Nenhum item elegível em aberto.');
  plan.steps.push('Concluir ' + open.length + (open.length === 1 ? ' item' : ' itens') + (list ? ' · ' + list.name : ' · hábitos') + (except ? ' · exceto ' + except : ''));
  if (list) plan.checklistContext = list.name;
}
