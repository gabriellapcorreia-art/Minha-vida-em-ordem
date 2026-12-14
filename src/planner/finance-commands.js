import { statementStatus, statementCandidates, statementLink } from '../life/statements.js';
import { normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { advanceMonth, cents, expensePlan, lifeFields, obligationSettled, validateLifeRecord } from '../life/operations.js';
import { availableCash, cardCycle, categoryBudget, cashProjection, financeCurrency, financeDay, financeOccurrences, financeScope, invoiceBreakdown, weekEnd } from '../life/finance.js';

const parseMoney = value => value?.replace(/^R\$\s*/i,'').replace(/\.(?=\d{3}(?:\D|$))/g,'').replace(',','.');

export function financeCommand(text) {
  const input = normalize(text).replace(/[.!?]$/, '');
  const queries = {
    'quanto preciso receber de outras pessoas neste mes':'receber',
    'quanto ainda falta pagar da minha fatura':'fatura',
    'quais despesas vencem nesta semana':'vencimentos',
    'quanto dinheiro realmente tenho disponivel':'saldo',
    'como ficara meu orcamento nos proximos meses':'previsao',
    'como esta a conciliacao do extrato':'extrato',
  };
  const scope = / empresarial$/.test(input) ? 'empresarial' : 'pessoal';
  const phrasing = input.replace(/ (pessoal|empresarial)$/,'');
  const budget = /^como esta meu orcamento (?:de|da categoria) (.+)$/.exec(phrasing);
  if (budget) return {type:'finance-local',query:'categoria',category:budget[1],scope};
  if (Object.hasOwn(queries,phrasing)) return {type:'finance-local',query:queries[phrasing],scope};
  const received = /^recebi\s+(?:r\$\s*)?(\d+(?:\.\d{3})*(?:,\d{1,2})?)\s*(?:reais?\s+)?(?:de|por)\s+(.+)$/iu.exec(text);
  if (received) return {type:'finance-local',verb:'receita efetiva',parts:[received[2],received[1]]};
  const edit = /^(registrar pagamento da fatura|registrar estorno da fatura|corrigir valor de movimento|registrar compra no cart[ãa]o|registrar receita|conciliar obriga[çc][ãa]o|definir or[çc]amento de categoria|renegociar d[ií]vida|registrar transfer[êe]ncia|pausar conta recorrente|retomar conta recorrente|reajustar conta recorrente|conciliar linha do extrato|desvincular linha do extrato|estornar compra|registrar encargo|registrar devolu[çc][ãa]o a receber|consultar estornos da compra|consultar encargos da fatura|registrar encargo banc[áa]rio)\s*:\s*(.+)$/iu.exec(text);
  return edit ? {type:'finance-local',verb:normalize(edit[1]),parts:edit[2].split('|').map(value => value.trim())} : null;
}

export async function prepareFinance(ctx, action, plan) {
  if (!ctx.enabledModules.includes('financeiro')) throw new UserError('Ative Finanças para consultar seus registros.');
  const [movements,bills,obligations,invoices,cards,banks,budgets,transfers,billAdjustments] = await Promise.all(
    ['movimentacoes','contas','obrigacoes','faturas','cartoes','saldos','orcamentos','transferencias','ajustescontas'].map(async kind => {
      const rows = new Map((await ctx.planner.list(kind)).map(row => [row.id,row]));
      for (const patch of plan.changes.filter(item => item.kind === kind && item.id)) {
        rows.set(patch.id,{...rows.get(patch.id),...patch.fields,id:patch.id});
      }
      return [...rows.values()];
    }));
  const data = {movements,bills,obligations,invoices,cards,banks,transfers,billAdjustments};
  const scope = action.scope;
  const month = ctx.today.slice(0,7);
  const money = financeCurrency;
  const reply = text => (plan.reads ??= []).push(text);
  if (action.query === 'extrato' || ['conciliar linha do extrato','desvincular linha do extrato'].includes(action.verb)) {
    const entries = await ctx.planner.list('extratos');
    if (action.query) {
      const scoped = entries.filter(row => banks.some(bank => 'saldos:' + bank.id === row.bank && financeScope(bank) === scope));
      reply(scoped.length ? scoped.map(row => row.externalId + ' · ' + row.name + ' · ' + statementStatus(row,movements,entries)).join('\n') : 'Sem linhas de extrato nesta esfera.');
      return;
    }
    const [reference,title] = action.parts;
    const found = entries.filter(row => row.externalId === reference);
    if (found.length !== 1) throw new UserError('Informe um identificador inequívoco do extrato.');
    const [row] = found;
    const exact = statementCandidates(row,movements).exact.filter(item => normalize(item.name) === normalize(title ?? ''));
    if (action.verb === 'conciliar linha do extrato' && exact.length !== 1) throw new UserError('Informe um lançamento existente com data, valor e conta compatíveis.');
    plan.requiresConfirmation = true;
    plan.changes.push(...statementLink(row,exact[0]?.id ?? '',ctx.today));
    plan.steps.push(action.verb + ' · ' + reference + ' · ' + row.name);
    return;
  }
  if (action.query === 'receber' || action.query === 'vencimentos') {
    const due = action.query === 'receber'
      ? financeOccurrences({...data,movements:data.movements.filter(row => row.obligation),bills:[],invoices:[],cards:[]},month + '-01',financeDay(month,31),scope)
          .filter(item => item.amount > 0 && item.status !== 'realizado')
      : financeOccurrences(data,ctx.today,weekEnd(ctx.today),scope).filter(item => item.amount < 0 && item.status !== 'realizado');
    reply(due.length ? due.map(item => item.date + ' · ' + item.row.name + ' · ' + money(Math.abs(item.amount))).join('\n') +
      '\nTotal pendente · ' + money(due.reduce((sum,item) => sum + Math.abs(item.amount),0)) :
      'Nenhum valor pendente registrado para esse período na esfera ' + scope + '.');
    return;
  }
  if (action.verb === 'registrar encargo bancario') {
    const [title,account,nature,raw,date] = action.parts;
    const found = banks.filter(row => !row.archived && normalize(row.name) === normalize(account ?? ''));
    const chargeType = normalize(nature ?? '');
    if (found.length !== 1 || !date || date > ctx.today || !['juros','multa','tarifa','outro'].includes(chargeType)) {
      throw new UserError('Informe título, conta, natureza do encargo, valor e data efetiva.');
    }
    const [bank] = found;
    const fields = await lifeFields('movimentacoes',{name:title,type:'despesa',value:parseMoney(raw),date,chargeType,
      bank:'saldos:' + bank.id,scope:financeScope(bank),status:'realizado',recurring:'nenhuma'});
    plan.requiresConfirmation = true;
    plan.changes.push({kind:'movimentacoes',id:crypto.randomUUID(),before:null,fields,
      validate:(row,list) => validateLifeRecord('movimentacoes',row,list)});
    plan.steps.push('Registrar ' + chargeType + ' bancário · ' + title + ' · ' + money(cents(fields.value)));
    return;
  }
  if (['estornar compra','registrar encargo','registrar devolucao a receber','consultar estornos da compra','consultar encargos da fatura'].includes(action.verb)) {
    const [title,detail,raw,date,extra] = action.parts;
    const find = (rows,name) => {
      const matches = rows.filter(row => row.status !== 'cancelado' && normalize(row.name) === normalize(name ?? ''));
      if (matches.length !== 1) throw new UserError('Informe o título de um único registro ativo.');
      return matches[0];
    };
    const charge = ['registrar encargo','consultar encargos da fatura'].includes(action.verb);
    const source = charge ? find(invoices,title) : find(movements,title);
    const purchase = 'movimentacoes:' + source.id;
    if (action.verb.startsWith('consultar')) {
      const matches = movements.filter(row => row.status !== 'cancelado' && (charge
        ? row.invoiceRole === 'encargo' && row.invoice === 'faturas:' + source.id
        : row.originalPurchase === purchase));
      reply(matches.length ? matches.map(row => row.name + ' · ' + row.date + ' · ' + financeCurrency(cents(row.value))).join('\n') : 'Sem registros vinculados.');
      return;
    }
    const refund = action.verb === 'estornar compra';
    const receiving = action.verb === 'registrar devolucao a receber';
    if (!date || (!receiving && date > ctx.today)) throw new UserError('Informe data efetiva até hoje, ou o vencimento da devolução.');
    const kind = receiving ? 'obrigacoes' : 'movimentacoes';
    const invoice = refund ? find(invoices,detail) : source;
    const common = {value:parseMoney(raw),scope:financeScope(source),status:receiving ? 'previsto' : 'realizado'};
    const fields = await lifeFields(kind,receiving ? {...common,name:detail,type:'receber',due:date,purchase} : {
      ...common,name:(refund ? 'Estorno · ' + source.name : detail + ' · ' + source.name),date,
      type:refund ? 'receita' : 'despesa',invoice:'faturas:' + invoice.id,invoiceRole:refund ? 'estorno' : 'encargo',
      originalPurchase:refund ? purchase : '',refundPart:refund ? extra : '',chargeType:refund ? 'principal' : normalize(detail ?? ''),
      recurring:'nenhuma',category:source.category ?? '',
    });
    plan.requiresConfirmation = true;
    plan.changes.push({kind,id:crypto.randomUUID(),before:null,fields,validate:(row,list) => validateLifeRecord(kind,row,list)});
    plan.steps.push(action.verb + ' · ' + fields.name + ' · ' + financeCurrency(cents(fields.value)));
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
  const describeBudget = row => {
    const result = categoryBudget(data,row);
    if (!result) return 'Orçamento incompleto. Preencha categoria, competência e limite.';
    return row.category + ' · limite ' + money(result.limit) + ' · projetado ' + money(result.projected) +
      ' · ' + (result.remaining < 0 ? 'acima do limite ' : 'margem ') + money(Math.abs(result.remaining));
  };
  if (action.query === 'categoria') {
    const row = budgets.find(item => item.month === month && financeScope(item) === scope && normalize(item.category ?? '') === action.category);
    reply(row ? describeBudget(row) : 'Sem orçamento registrado para essa categoria no mês.');
    return;
  }
  if (action.query === 'previsao') {
    for (let offset = 0; offset < 3; offset++) {
      const target = advanceMonth(month + '-01',offset).slice(0,7);
      const flow = cashProjection(data,target,scope);
      reply(target + ' · realizado ' + money(flow.actual) + ' · previsto ' + money(flow.expected) +
        ' · fluxo projetado ' + money(flow.total));
      for (const budget of budgets.filter(row => financeScope(row) === scope && row.month === target)) reply(describeBudget(budget));
    }
    return;
  }
  if (action.verb === 'definir orcamento de categoria') {
    const [category,value,competency = month,scope = 'pessoal'] = action.parts;
    const fields = await lifeFields('orcamentos',{name:category,category,value:parseMoney(value),month:competency,scope});
    const before = budgets.find(row => row.month === fields.month && financeScope(row) === fields.scope &&
      normalize(row.category ?? '') === normalize(fields.category));
    plan.requiresConfirmation = true;
    plan.changes.push({kind:'orcamentos',id:before?.id ?? crypto.randomUUID(),before:before ?? null,fields,
      validate:(row,list) => validateLifeRecord('orcamentos',row,list)});
    plan.steps.push(fields.category + ' · ' + fields.month + ' · ' + fields.scope + ' · ' +
      (before ? money(cents(before.value)) + ' → ' : '') + money(cents(fields.value)));
    return;
  }
  if (['pausar conta recorrente','retomar conta recorrente','reajustar conta recorrente'].includes(action.verb)) {
    const [title,date,raw] = action.parts;
    const found = bills.filter(row => normalize(row.name) === normalize(title ?? '') && row.status !== 'cancelado');
    if (found.length !== 1 || !date || date < ctx.today) throw new UserError('Informe uma conta única e data de hoje em diante.');
    const [bill] = found;
    const operation = action.verb.split(' ')[0];
    const fields = await lifeFields('ajustescontas',{name:operation + ' · ' + bill.name,bill:'contas:' + bill.id,date,
      action:operation,value:operation === 'reajustar' ? parseMoney(raw) : ''});
    plan.requiresConfirmation = true;
    plan.changes.push({kind:'ajustescontas',id:crypto.randomUUID(),before:null,fields,
      validate:(row,list) => validateLifeRecord('ajustescontas',row,list)});
    plan.steps.push(operation + ' · ' + bill.name + ' · a partir de ' + date +
      (operation === 'reajustar' ? ' · ' + money(cents(fields.value)) : ''));
    return;
  }
  if (action.verb === 'registrar transferencia') {
    const [origin,destination,value,date] = action.parts;
    const find = name => banks.filter(row => !row.archived && normalize(row.name) === normalize(name ?? ''));
    const from = find(origin);
    const to = find(destination);
    if (from.length !== 1 || to.length !== 1 || !date || date > ctx.today) {
      throw new UserError('Informe contas inequívocas, valor e data efetiva até hoje.');
    }
    const fields = await lifeFields('transferencias',{name:origin + ' → ' + destination,scope:financeScope(from[0]),
      fromBank:'saldos:' + from[0].id,toBank:'saldos:' + to[0].id,value:parseMoney(value),date,status:'realizado'});
    plan.requiresConfirmation = true;
    plan.changes.push({kind:'transferencias',id:crypto.randomUUID(),before:null,fields,
      validate:(row,list) => validateLifeRecord('transferencias',row,list)});
    plan.steps.push('Registrar transferência interna · ' + fields.name + ' · ' + money(cents(fields.value)) + ' · ' + date);
    return;
  }
  if (action.verb === 'renegociar divida') {
    const [title,raw,due,parts,reason] = action.parts;
    const found = obligations.filter(row => row.type === 'divida' && row.status === 'previsto' && !row.renegotiatedTo &&
      normalize(row.name) === normalize(title ?? ''));
    if (found.length !== 1 || !due || due < ctx.today || !reason) {
      throw new UserError('Informe uma dívida pendente, valor acordado, data futura ou de hoje, parcelas e motivo.');
    }
    const [before] = found;
    const oldAmount = expensePlan(cents(before.value),before.parts || 1).reduce((sum,amount,index) =>
      sum + (before.settled?.includes(index) ? 0 : Math.max(0,amount - obligationSettled(before,index,movements))),0);
    if (!oldAmount) throw new UserError('A dívida já está liquidada.');
    const fields = await lifeFields('obrigacoes',{name:'Acordo · ' + before.name,type:'divida',scope:financeScope(before),
      category:before.category,value:parseMoney(raw),due,parts,status:'previsto',note:reason});
    if (!cents(fields.value)) throw new UserError('Informe um valor acordado positivo.');
    const newId = crypto.randomUUID();
    (plan.checks ??= []).push({kind:'movimentacoes',filter:{obligation:'obrigacoes:' + before.id,status:'realizado'},
      rows:movements.filter(row => row.obligation === 'obrigacoes:' + before.id && row.status === 'realizado')});
    plan.changes.push({kind:'obrigacoes',id:before.id,before,fields:{renegotiatedTo:newId}},
      {kind:'obrigacoes',id:newId,before:null,fields:{...fields,renegotiatedFrom:before.id}},
      {kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{action:'finance_refinance',
        target:before.id,effective:ctx.today,previousValue:oldAmount / 100,value:fields.value,reason:reason.slice(0,500)}});
    plan.requiresConfirmation = true;
    plan.steps.push('Renegociar ' + before.name + ' · saldo pendente ' + money(oldAmount) + ' → ' +
      money(cents(fields.value)) + ' · ' + (fields.parts || 1) + ' parcela(s) a partir de ' + due);
    return;
  }
  if (action.verb === 'conciliar obrigacao') {
    const [title,parcel,value,date,account] = action.parts;
    const found = obligations.filter(row => normalize(row.name) === normalize(title ?? '') && row.status === 'previsto' && !row.renegotiatedTo);
    if (found.length !== 1) throw new UserError('Informe uma única obrigação pendente.');
    if (!date || date > ctx.today) throw new UserError('Informe a data efetiva, até hoje.');
    const [debt] = found;
    const bank = banks.filter(row => normalize(row.name) === normalize(account ?? '') && financeScope(row) === financeScope(debt));
    if (bank.length !== 1) throw new UserError('Informe a conta bancária da liquidação.');
    const fields = await lifeFields('movimentacoes',{ name:'Liquidação · ' + debt.name,type:debt.type === 'receber' ? 'receita' : 'despesa',
      date,value:parseMoney(value),scope:financeScope(debt),bank:'saldos:' + bank[0].id,obligation:'obrigacoes:' + debt.id,
      obligationPart:parcel,status:'realizado',recurring:'nenhuma' });
    plan.requiresConfirmation = true;
    plan.changes.push({kind:'movimentacoes',id:crypto.randomUUID(),before:null,fields,
      validate:(row,list) => validateLifeRecord('movimentacoes',row,list)});
    plan.steps.push(fields.name + ' · parcela ' + (fields.obligationPart || 1) + ' · ' + money(cents(fields.value)) + ' · ' + date);
    return;
  }
  if (['receita efetiva','registrar receita'].includes(action.verb)) {
    const [name,raw,day = ctx.today,account] = action.parts;
    if (day > ctx.today) throw new UserError('Receita efetiva deve ter data até hoje.');
    const bank = account ? banks.filter(item => normalize(item.name) === normalize(account)) : [];
    if (account && bank.length !== 1) throw new UserError('Informe uma única conta bancária.');
    const fields = await lifeFields('movimentacoes',{
      name,type:'receita',value:parseMoney(raw),date:day,scope:bank[0] ? financeScope(bank[0]) : 'pessoal',
      bank:bank[0] ? 'saldos:' + bank[0].id : '',status:'realizado',recurring:'nenhuma',
    });
    plan.requiresConfirmation = true;
    plan.changes.push({kind:'movimentacoes',id:crypto.randomUUID(),before:null,fields,
      validate:(row,list) => validateLifeRecord('movimentacoes',row,list)});
    plan.steps.push('Registrar receita efetiva · ' + fields.name + ' · ' + money(cents(fields.value)) + ' · ' + fields.scope);
    return;
  }
  if (action.verb === 'registrar compra no cartao') {
    const [name,cardName,raw,day,parts,category] = action.parts;
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0,10) !== day || day > ctx.today) throw new UserError('Informe a data efetiva da compra, até hoje.');
    const found = cards.filter(row => normalize(row.name) === normalize(cardName ?? ''));
    if (found.length !== 1) throw new UserError('Informe o título de um único cartão.');
    const [card] = found;
    const cycle = cardCycle(card,day);
    if (!cycle) throw new UserError('Informe fechamento e vencimento no cadastro do cartão.');
    const cardRef = 'cartoes:' + card.id;
    const existing = invoices.find(row => row.card === cardRef && row.month === cycle.month);
    if (existing?.status === 'cancelado') throw new UserError('A fatura desta competência está cancelada.');
    const id = existing?.id ?? crypto.randomUUID();
    if (!existing) plan.changes.push({kind:'faturas',id,before:null,fields:{
      name:card.name + ' · ' + cycle.month,card:cardRef,scope:financeScope(card),month:cycle.month,due:cycle.due,status:'previsto',
    },validate:(row,list) => validateLifeRecord('faturas',row,list)});
    const fields = await lifeFields('movimentacoes',{
      name,type:'despesa',value:parseMoney(raw),date:day,scope:financeScope(card),invoice:'faturas:' + id,
      invoiceRole:'compra',installments:parts,category,status:'realizado',recurring:'nenhuma',
    });
    plan.requiresConfirmation = true;
    plan.changes.push({kind:'movimentacoes',id:crypto.randomUUID(),before:null,fields,
      validate:(row,list) => validateLifeRecord('movimentacoes',row,list)});
    plan.steps.push('Compra · ' + name + ' · ' + money(cents(fields.value)) + ' · ' + (fields.installments || 1) +
      ' parcela(s) · fatura de ' + cycle.month + ' · vence em ' + (existing?.due || cycle.due));
    return;
  }
  const [name, numeric, day, detail] = action.parts;
  const value = parseMoney(numeric);
  plan.requiresConfirmation = true;
  if (action.verb === 'corrigir valor de movimento') {
    const matches = movements.filter(row => normalize(row.name) === normalize(name ?? '') && row.date === day && row.status !== 'cancelado');
    if (matches.length !== 1 || !detail) throw new UserError('Informe um movimento único no formato título | valor | data original | motivo.');
    const [before] = matches;
    const fields = await lifeFields('movimentacoes',{...before,value});
    plan.changes.push({kind:'movimentacoes',id:before.id,before,fields:{value:fields.value},validate:(row,list) => validateLifeRecord('movimentacoes',row,list)});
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
