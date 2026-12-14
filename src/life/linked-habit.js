import { UserError } from '../errors.js';
import { habitScheduled } from '../planner/habit-schedule.js';

export async function linkHabitCompletion(ctx,row,plan) {
  if (row.habit) {
    if (!ctx.enabledModules.includes('habitos')) throw new UserError('Ative o módulo Hábitos para atualizar o vínculo.');
    const habit = (await ctx.store.list('habitos')).find(item => 'habitos:' + item.id === row.habit);
    if (!habit || habit.ativo === false || !habitScheduled(habit, ctx.today, ctx.zone)) {
      throw new UserError('O hábito vinculado precisa estar ativo e programado para hoje.');
    }
    if (plan.excludedHabitIds?.includes(habit.id)) throw new UserError('O hábito excluído está vinculado a outro item do lote. Revise a seleção.');
    const mark = (await ctx.store.list('habitos_registros')).find(item => item.habito_id === habit.id && item.data === ctx.today);
    const staged = plan.legacy.find(item => item.table === 'habitos_registros' && item.fields.habito_id === habit.id && item.fields.data === ctx.today);
    if (staged && staged.fields.status !== 'concluido') throw new UserError('O lote contém marcações incompatíveis para o mesmo hábito.');
    if (mark?.status !== 'concluido' && !staged) {
      if (!plan.legacy.some(item => item.table === 'habitos' && item.id === habit.id)) plan.legacy.push({ table: 'habitos', id: habit.id, before: habit, fields: { ativo: habit.ativo } });
      plan.legacy.push({ table: 'habitos_registros', id: mark?.id ?? crypto.randomUUID(), before: mark ?? null,
        fields: { habito_id: habit.id, data: ctx.today, status: 'concluido' } });
    }
  }
}
