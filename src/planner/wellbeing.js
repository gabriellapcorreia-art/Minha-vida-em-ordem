import { UserError } from '../errors.js';
import { lifeFields, validateLifeRecord } from '../life/operations.js';

export { annualNext } from '../life/operations.js';

export async function prepareWishForecast(ctx,row,plan) {
  if (!row.due || !Number.isFinite(row.value) || ['adquirido','arquivado'].includes(row.state)) {
    throw new UserError('Informe uma data e um valor para um desejo ativo.');
  }
  const matches = (await ctx.planner.list('movimentacoes')).filter(item => item.origin === row.id);
  if (matches.length > 1) throw new UserError('Revise as previsões já vinculadas na Central financeira.');
  const [existing] = matches;
  if (existing && existing.status !== 'previsto') throw new UserError('O lançamento já foi liquidado ou cancelado. Edite na Central financeira.');
  const fields = await lifeFields('movimentacoes',{
    name:row.name,type:'despesa',value:row.value,date:row.due,
    category:'Desejos',recurring:'nenhuma',status:'previsto',
  });
  (plan.checks ??= []).push({kind:'movimentacoes',filter:{origin:row.id},rows:matches});
  plan.changes.push({kind:'movimentacoes',id:existing?.id ?? crypto.randomUUID(),before:existing ?? null,
    fields:{...fields,origin:row.id,originKind:'wish'},validate:(item,list) => validateLifeRecord('movimentacoes',item,list)});
}

export async function wishForecast(ctx,row) {
  const plan = {changes:[]};
  await prepareWishForecast(ctx,row,plan);
  await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,[],plan.checks);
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
