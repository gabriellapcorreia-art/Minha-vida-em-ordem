import { normalize } from '../domain.js';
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

export async function prepareWishShopping(ctx,wish,plan) {
  if (!ctx.enabledModules.includes('compras') || !ctx.planner.canCommitMixed || ['adquirido','arquivado'].includes(wish.state)) {
    throw new UserError('Use um desejo ativo e habilite Compras em uma sessão autenticada.');
  }
  if (wish.shoppingId) throw new UserError('Este desejo já tem um item na lista de compras.');
  const rows = (await ctx.store.list('compras')).filter(item => !item.arquivado && !item.comprado && normalize(item.nome) === normalize(wish.name));
  if (rows.length > 1) throw new UserError('Identifique um único item de compra com o título deste desejo.');
  const [existing] = rows;
  const id = existing?.id ?? crypto.randomUUID();
  const fields = existing ? {nome:existing.nome} : {nome:wish.name,...(Number.isFinite(wish.value) && {valor_estimado:wish.value})};
  plan.legacy.push({table:'compras',id,before:existing ?? null,fields});
  plan.changes.push({kind:'desejos',id:wish.id,before:wish,fields:{shoppingId:id},validate:(_,list) => {
    if (list('desejos').some(item => item.id !== wish.id && item.shoppingId === id)) {
      throw new UserError('Esse item já está vinculado a outro desejo.');
    }
  }});
}

export async function prepareProductRestock(ctx,product,plan) {
  if (!ctx.enabledModules.includes('compras') || !ctx.planner.canCommitMixed) {
    throw new UserError('Habilite Compras em uma sessão autenticada para vincular a reposição.');
  }
  const pending = (await ctx.store.list('compras')).filter(row => !row.comprado && !row.arquivado &&
    (row.id === product.shoppingId || normalize(row.nome) === normalize(product.name)));
  if (pending.length > 1) throw new UserError('Há mais de uma compra pendente para esse produto.');
  const [existing] = pending;
  if (existing && product.shoppingId === existing.id) return;
  const id = existing?.id ?? crypto.randomUUID();
  plan.legacy.push({table:'compras',id,before:existing ?? null,fields:existing ? {nome:existing.nome} :
    {nome:product.name,categoria:'Reposição'}});
  plan.changes.push({kind:'produtos',id:product.id,before:product,fields:{shoppingId:id}});
}

export async function syncWishAcquisition(ctx,purchase,checked,plan,completedAt) {
  const links = (await ctx.planner.list('desejos')).filter(row => row.shoppingId === purchase.id);
  if (links.length > 1) throw new UserError('Revise os desejos vinculados a esta compra antes de alterar a situação.');
  const [wish] = links;
  if (!wish) return;
  let fields;
  if (checked && !purchase.comprado && !['arquivado','adquirido'].includes(wish.state)) {
    fields = {state:'adquirido',shoppingPreviousState:wish.state,shoppingAcquired:true,shoppingAcquiredAt:completedAt};
  } else if (!checked && purchase.comprado && wish.state === 'adquirido' && wish.shoppingAcquired &&
      wish.shoppingAcquiredAt && Date.parse(wish.shoppingAcquiredAt) === Date.parse(purchase.data_compra)) {
    fields = {state:wish.shoppingPreviousState || 'desejado',shoppingPreviousState:'',shoppingAcquired:false,shoppingAcquiredAt:''};
  }
  if (!fields) return;
  plan.changes.push({kind:'desejos',id:wish.id,before:wish,fields});
  plan.changes.push({kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{
    action:checked ? 'wish_purchase_completed' : 'wish_purchase_reversed',
    target:wish.id,purchase:purchase.id,previousStatus:wish.state,date:new Date().toISOString(),
  }});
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
