import { nextDay, normalize } from '../domain.js';
import { advanceMonth, cents, expensePlan, obligationSettled, periodDate } from './operations.js';

export const financeScope = row => row.scope || 'pessoal';
export const financeCurrency = amount => (amount / 100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const financeDay = (month, day) => {
  const first = month + '-01';
  const end = new Date(Date.parse(advanceMonth(first,1)) - 86400000).toISOString().slice(8,10);
  return month + '-' + String(Math.min(day,Number(end))).padStart(2,'0');
};

export function cardCycle(card, purchaseDate) {
  if (!card.closing || !card.dueDay) return null;
  const month = purchaseDate.slice(0,7);
  const closure = financeDay(month,card.closing);
  const closeMonth = purchaseDate <= closure ? month : advanceMonth(month + '-01',1).slice(0,7);
  const closeDate = financeDay(closeMonth,card.closing);
  const sameMonthDue = financeDay(closeMonth,card.dueDay);
  const dueMonth = sameMonthDue > closeDate ? closeMonth : advanceMonth(closeMonth + '-01',1).slice(0,7);
  return {month:dueMonth,due:financeDay(dueMonth,card.dueDay),closed:closeDate};
}

export function invoiceBreakdown(invoice, movements, cards = [], invoices = [invoice]) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(invoice.month ?? '')) {
    return {purchases:0,credits:0,paid:0,plannedPayments:0,remaining:0,credit:0,due:invoice.due || ''};
  }
  const applies = row => row.invoice === 'faturas:' + invoice.id && row.status !== 'cancelado';
  const index = Number(invoice.month.slice(0,4)) * 12 + Number(invoice.month.slice(5));
  let purchases = 0;
  let credits = 0;
  let paid = 0;
  let plannedPayments = 0;
  for (const row of movements) {
    if (row.status === 'cancelado' || financeScope(row) !== financeScope(invoice)) continue;
    if (row.invoiceRole === 'pagamento') {
      if (!applies(row)) continue;
      if (row.status === 'realizado') paid += cents(row.value);
      else plannedPayments += cents(row.value);
      continue;
    }
    const start = invoices.find(item => row.invoice === 'faturas:' + item.id);
    if (!start?.month || start.card !== invoice.card) continue;
    const offset = index - Number(start.month.slice(0,4)) * 12 - Number(start.month.slice(5));
    if (row.invoiceRole === 'estorno') {
      if (offset === 0 && row.status === 'realizado') credits += cents(row.value);
    } else if (row.type === 'despesa') {
      purchases += expensePlan(cents(row.value),row.installments || 1)[offset] ?? 0;
    }
  }
  const card = cards.find(item => invoice.card === 'cartoes:' + item.id);
  return { purchases, credits, paid, plannedPayments, remaining:Math.max(0,purchases - credits - paid),
    credit:Math.max(0,credits + paid - purchases),
    due:invoice.due || (card?.dueDay && invoice.month ? financeDay(invoice.month,card.dueDay) : '') };
}

export function financeOccurrences(data, start, end, scope = 'pessoal') {
  const allInvoices = data.invoices ?? [];
  const invoices = allInvoices.filter(row => financeScope(row) === scope && row.status !== 'cancelado');
  const invoiceIds = new Set(allInvoices.map(row => 'faturas:' + row.id));
  const moves = data.movements.filter(row => financeScope(row) === scope && row.status !== 'cancelado');
  const out = [];
  const add = (row,date,amount,status) => {
    if (date && date >= start && date <= end && status !== 'cancelado') out.push({row,date,amount,status});
  };
  for (const row of moves) {
    if (invoiceIds.has(row.invoice) && row.invoiceRole !== 'pagamento') continue;
    if (invoiceIds.has(row.invoice) && row.invoiceRole === 'pagamento' && row.status !== 'realizado') continue;
    add(row,row.date,cents(row.value) * (row.type === 'receita' ? 1 : -1),row.status);
  }
  const virtual = [];
  for (let month = start.slice(0,7); month <= end.slice(0,7); month = advanceMonth(month + '-01',1).slice(0,7)) {
    for (const card of data.cards ?? []) {
      const ref = 'cartoes:' + card.id;
      if (financeScope(card) !== scope || !card.dueDay || allInvoices.some(row => row.card === ref && row.month === month)) continue;
      virtual.push({id:'prevista:' + ref + ':' + month,card:ref,month,scope,name:'Fatura prevista · ' + card.name});
    }
  }
  for (const row of [...invoices,...virtual]) {
    const { remaining,due } = invoiceBreakdown(row,moves,data.cards,invoices);
    if (remaining) add(row,due,-remaining,'previsto');
  }
  for (const row of data.bills) {
    if (financeScope(row) !== scope || !row.due || row.status === 'cancelado') continue;
    let due = row.due;
    for (let index = 0; due <= end && index < 3660; index++) {
      add(row,due,-cents(row.value),index ? 'previsto' : row.status);
      if (!row.recurring || row.recurring === 'nenhuma') break;
      due = row.recurring === 'mensal' ? advanceMonth(row.due,index + 1) : periodDate(due,row.recurring);
    }
  }
  for (const row of data.obligations) {
    if (financeScope(row) !== scope || !row.due || row.status === 'cancelado') continue;
    expensePlan(cents(row.value),row.parts || 1).forEach((amount,index) => {
      const legacySettled = row.status === 'realizado' || row.settled?.includes(index);
      if (row.renegotiatedTo && !legacySettled) return;
      const paid = obligationSettled(row,index,moves);
      const remaining = Math.max(0,amount - paid);
      if (remaining) add(row,advanceMonth(row.due,index),remaining * (row.type === 'receber' ? 1 : -1),
        legacySettled ? 'realizado' : 'previsto');
    });
  }
  return out;
}

export function cashProjection(data, month, scope = 'pessoal') {
  const start = month + '-01';
  const end = financeDay(month,31);
  let actual = 0;
  let expected = 0;
  for (const row of financeOccurrences(data,start,end,scope)) {
    if (row.status === 'realizado') actual += row.amount;
    else expected += row.amount;
  }
  return { actual,expected,total:actual + expected };
}

export function categoryBudget(data, budget) {
  if (!budget.category || !/^\d{4}-(0[1-9]|1[0-2])$/.test(budget.month ?? '') || !Number.isFinite(budget.value)) return null;
  const scope = financeScope(budget);
  const category = normalize(budget.category);
  const month = budget.month;
  const categoryOf = row => row.category || data.obligations.find(debt => row.obligation === 'obrigacoes:' + debt.id)?.category || '';
  let actual = 0;
  let expected = 0;
  let committed = 0;
  let credits = 0;
  const events = financeOccurrences(data,month + '-01',financeDay(month,31),scope);
  for (const item of events) {
    if (item.amount >= 0 || item.row.invoiceRole === 'pagamento' || normalize(categoryOf(item.row)) !== category) continue;
    if (item.status === 'realizado') actual -= item.amount;
    else expected -= item.amount;
  }
  const index = Number(month.slice(0,4)) * 12 + Number(month.slice(5));
  for (const row of data.movements) {
    if (!row.invoice || row.invoiceRole === 'pagamento' || row.status === 'cancelado' ||
        financeScope(row) !== scope || normalize(categoryOf(row)) !== category) continue;
    const invoice = data.invoices.find(item => row.invoice === 'faturas:' + item.id);
    if (!invoice?.month || invoice.status === 'cancelado') continue;
    const offset = index - Number(invoice.month.slice(0,4)) * 12 - Number(invoice.month.slice(5));
    if (row.invoiceRole === 'estorno' && offset === 0 && row.status === 'realizado') credits += cents(row.value);
    else if (row.type === 'despesa') committed += expensePlan(cents(row.value),row.installments || 1)[offset] ?? 0;
  }
  const limit = cents(budget.value);
  const projected = actual + expected + committed - credits;
  return {limit,actual,expected,committed,credits,projected,remaining:limit - projected};
}

export function availableCash(data, today, scope, includeBalances = false) {
  const scoped = data.banks.filter(row => financeScope(row) === scope && !row.archived && row.date <= today && Number.isFinite(row.value));
  const accounts = new Map(scoped.map(row => ['saldos:' + row.id,row]));
  const linked = new Set(data.invoices.map(row => 'faturas:' + row.id));
  const realized = data.movements.filter(row => financeScope(row) === scope && row.status === 'realizado' &&
    row.date <= today && (!linked.has(row.invoice) || row.invoiceRole === 'pagamento'));
  const balances = scoped.map(account => {
    const ref = 'saldos:' + account.id;
    const movements = realized.filter(row => row.bank === ref && row.date > account.date)
      .reduce((sum,row) => sum + cents(row.value) * (row.type === 'receita' ? 1 : -1),0);
    const transfers = (data.transfers ?? []).filter(row => financeScope(row) === scope && row.status === 'realizado' &&
      row.date > account.date && row.date <= today)
      .reduce((sum,row) => sum + cents(row.value) * (Number(row.toBank === ref) - Number(row.fromBank === ref)),0);
    return {id:account.id,name:account.name,amount:cents(account.value) * (account.balanceType === 'devedor' ? -1 : 1) + movements + transfers};
  });
  return {amount:balances.reduce((sum,row) => sum + row.amount,0),accounts:scoped.length,
    unlinked:realized.filter(row => !accounts.has(row.bank)).length, ...(includeBalances && {balances})};
}

export function weekEnd(today) {
  let day = today;
  while (new Date(day + 'T00:00Z').getUTCDay() !== 0) day = nextDay(day);
  return day;
}
