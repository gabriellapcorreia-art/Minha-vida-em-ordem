import { normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { advanceMonth, cents, lifeFields, validateLifeRecord } from '../life/operations.js';
import { availableCash, cashProjection, financeCurrency, financeDay, financeOccurrences, financeScope, invoiceBreakdown, weekEnd } from '../life/finance.js';

export function financeCommand(text) {
  const input = normalize(text).replace(/[.!?]$/, '');
  const queries = {
    'quanto preciso receber de outras pessoas neste mes':'receber',
    'quanto ainda falta pagar da minha fatura':'fatura',
    'quais despesas vencem nesta semana':'vencimentos',
    'quanto dinheiro realmente tenho disponivel':'saldo',
    'como ficara meu orcamento nos proximos meses':'previsao',
  };
  const scope = / empresarial$/.test(input) ? 'empresarial' : 'pessoal';
  const phrasing = input.replace(/ (pessoal|empresarial)$/,'');
  if (Object.hasOwn(queries,phrasing)) return {type:'finance-local',query:queries[phrasing],scope};
  const edit = /^(registrar pagamento da fatura|registrar estorno da fatura|corrigir valor de movimento)\s*:\s*(.+)$/iu.exec(text);
  return edit ? {type:'finance-local',verb:normalize(edit[1]),parts:edit[2].split('|').map(value => value.trim())} : null;
}

export async function prepareFinance(ctx, action, plan) {
  if (!ctx.enabledModules.includes('financeiro')) throw new UserError('Ative Finanças para consultar seus registros.');
  const [movements,bills,obligations,invoices,cards,banks] = await Promise.all(
    ['movimentacoes','contas','obrigacoes','faturas','cartoes','saldos'].map(kind => ctx.planner.list(kind)));
  const data = {movements,bills,obligations,invoices,cards,banks};
  const scope = action.scope;
  const month = ctx.today.slice(0,7);
  const money = financeCurrency;
  const reply = text => (plan.reads ??= []).push(text);
  if (action.query === 'receber' || action.query === 'vencimentos') {
    const due = action.query === 'receber'
      ? financeOccurrences({...data,movements:[],bills:[],invoices:[],cards:[]},month + '-01',financeDay(month,31),scope)
          .filter(item => item.amount > 0 && item.status !== 'realizado')
      : financeOccurrences(data,ctx.today,weekEnd(ctx.today),scope).filter(item => item.amount < 0 && item.status !== 'realizado');
    reply(due.length ? due.map(item => item.date + ' · ' + item.row.name + ' · ' + money(Math.abs(item.amount))).join('\n') +
      '\nTotal pendente · ' + money(due.reduce((sum,item) => sum + Math.abs(item.amount),0)) :
      'Nenhum valor pendente registrado para esse período na esfera ' + scope + '.');
    return;
  }
  if (action.query === 'fatura') {
    const open = invoices.filter(row => financeScope(row) === scope && row.status !== 'cancelado')
      .map(row => ({row,...invoiceBreakdown(row,movements,cards,invoices)})).filter(item => item.remaining > 0);
    reply(open.length ? open.map(item => item.row.name + ' · ' + item.row.month + ' · ' + money(item.remaining) +
      ' em aberto · ' + (item.due ? 'vence em ' + item.due : 'sem vencimento informado')).join('\n') :
      'Nenhuma fatura com valor em aberto registrado na esfera ' + scope + '.');
    return;
  }
  if (action.query === 'saldo') {
    const cash = availableCash(data,ctx.today,scope);
    const limit = cards.filter(row => financeScope(row) === scope).reduce((sum,row) => sum + cents(row.limit || 0),0);
    reply(cash.accounts ? 'Saldo das contas registradas · ' + money(cash.amount) + ' · ' + cash.accounts + ' conta(s)' +
      (cash.unlinked ? ' · ' + cash.unlinked + ' movimento(s) efetivo(s) sem conta vinculada' : '') : 'Sem saldo bancário informado para calcular o disponível.');
    if (limit) reply('Limite de crédito cadastrado · ' + money(limit));
    return;
  }
  if (action.query === 'previsao') {
    for (let offset = 0; offset < 3; offset++) {
      const target = advanceMonth(month + '-01',offset).slice(0,7);
      const flow = cashProjection(data,target,scope);
      reply(target + ' · realizado ' + money(flow.actual) + ' · previsto ' + money(flow.expected) +
        ' · fluxo projetado ' + money(flow.total));
    }
    return;
  }
  const [name, numeric, day, detail] = action.parts;
  const value = numeric?.replace(/^R\$\s*/i,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.');
  plan.requiresConfirmation = true;
  if (action.verb === 'corrigir valor de movimento') {
    const matches = movements.filter(row => normalize(row.name) === normalize(name ?? '') && row.date === day && row.status !== 'cancelado');
    if (matches.length !== 1 || !detail) throw new UserError('Informe um movimento único no formato título | valor | data original | motivo.');
    const [before] = matches;
    const fields = await lifeFields('movimentacoes',{...before,value});
    plan.changes.push({kind:'movimentacoes',id:before.id,before,fields:{value:fields.value}});
    plan.changes.push({kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{
      action:'finance_correction',target:before.id,effective:before.date,previousValue:before.value,value:fields.value,reason:detail.slice(0,500),
    }});
    plan.steps.push('Corrigir valor de ' + before.name + ' · ' + money(cents(before.value)) + ' → ' + money(cents(fields.value)));
    return;
  }
  const matches = invoices.filter(row => normalize(row.name) === normalize(name ?? '') && row.status !== 'cancelado');
  if (matches.length !== 1) throw new UserError('Informe o título exato de uma única fatura.');
  const [invoice] = matches;
  const payment = action.verb === 'registrar pagamento da fatura';
  if (!day || day > ctx.today) throw new UserError('Informe a data efetiva, até hoje.');
  const bank = detail && banks.filter(row => financeScope(row) === financeScope(invoice) && normalize(row.name) === normalize(detail));
  if (detail && bank.length !== 1) throw new UserError('Informe o título de uma conta bancária da mesma esfera.');
  const fields = await lifeFields('movimentacoes',{ name:(payment ? 'Pagamento · ' : 'Estorno · ') + invoice.name,
    type:payment ? 'despesa' : 'receita', value,date:day,scope:financeScope(invoice),invoice:'faturas:' + invoice.id,
    invoiceRole:payment ? 'pagamento' : 'estorno', status:'realizado',recurring:'nenhuma',
    bank:bank ? 'saldos:' + bank[0].id : '' });
  plan.changes.push({kind:'movimentacoes',id:crypto.randomUUID(),before:null,fields,validate:(row,list) => {
    validateLifeRecord('movimentacoes',row,list);
    if (list('movimentacoes').some(item => item.id !== row.id && item.invoice === row.invoice &&
        item.invoiceRole === row.invoiceRole && item.date === row.date && item.value === row.value && item.status !== 'cancelado')) {
      throw new UserError('Já existe um registro igual nesta fatura.');
    }
  }});
  plan.steps.push(fields.name + ' · ' + money(cents(fields.value)) + ' · ' + day);
}
