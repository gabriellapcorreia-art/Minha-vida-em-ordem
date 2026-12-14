import { UserError } from '../errors.js';
import { saveLife } from '../life/operations.js';

export { annualNext } from '../life/operations.js';

export async function wishForecast(ctx, row) {
  const existing = (await ctx.planner.list('movimentacoes')).find(item => item.origin === row.id);
  if (existing && existing.status !== 'previsto') throw new UserError('O lançamento já foi liquidado ou cancelado. Edite na Central financeira.');
  return saveLife(ctx, 'movimentacoes', {
    name: row.name, type: 'despesa', value: row.value, date: row.due,
    category: 'Desejos', recurring: 'nenhuma', status: 'previsto',
  }, existing?.id, { origin: row.id, originKind: 'wish' });
}

export async function celebrateEntry(ctx, row) {
  if ((await ctx.store.list('conquistas')).some(item => item.id === row.id)) return;
  try {
    return await ctx.store.add('conquistas', {
      id: row.id, titulo: row.name, categoria: 'Pessoal', data_conquista: row.date,
    });
  } catch (error) {
    if (error.code !== '23505') throw error;
  }
}
