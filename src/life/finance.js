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

function invoiceAmounts(invoice, movements, cards, invoices) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(invoice.month ?? '')) {
    return {purchases:0,credits:0,paid:0,plannedPayments:0,remaining:0,credit:0,due:invoice.due || ''};
  }
  const applies = row => row.invoice === 'faturas:' + invoice.id && row.status !== 'cancelado';
  const index = Number(invoice.month.slice(0,4)) * 12 + Number(invoice.month.slice(5));
  let purchases = 0;
  let fees = 0;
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
    if (!start?.month || start.status === 'cancelado' || start.card !== invoice.card) continue;
    const offset = index - Number(start.month.slice(0,4)) * 12 - Number(start.month.slice(5));
    if (row.invoiceRole === 'encargo') {
      if (offset === 0) fees += cents(row.value);
    } else if (row.invoiceRole === 'estorno') {
      if (offset === 0 && row.status === 'realizado') credits += cents(row.value);
    } else if (row.type === 'despesa') {
      purchases += expensePlan(cents(row.value),row.installments || 1)[offset] ?? 0;
    }
  }
  const card = cards.find(item => invoice.card === 'cartoes:' + item.id);
  return { purchases, credits, paid, plannedPayments, ...(fees && {fees}), remaining:Math.max(0,purchases + fees - credits - paid),
    credit:Math.max(0,credits + paid - purchases - fees),
    due:invoice.due || (card?.dueDay && invoice.month ? financeDay(invoice.month,card.dueDay) : '') };
}

function statementMonths(invoices, movements, through) {
  const statements = new Map(invoices.map(row => [row.card + '|' + row.month,row]));
  const origins = new Map(invoices.map(row => ['faturas:' + row.id,row]));
  for (const row of movements) {
    const first = origins.get(row.invoice);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(first?.month ?? '') || first.status === 'cancelado' ||
        row.status === 'cancelado' || row.type !== 'despesa' || row.invoiceRole === 'pagamento') continue;
    for (let index = 1; index < (row.installments || 1); index++) {
      const month = advanceMonth(first.month + '-01',index).slice(0,7);
      if (month > through) break;
      const key = first.card + '|' + month;
      if (!statements.has(key)) statements.set(key,{id:'prevista:' + key,card:first.card,month,scope:financeScope(first),name:'Fatura prevista'});
    }
  }
  return [...statements.values()].filter(row => row.status !== 'cancelado' && row.month && row.month <= through)
    .sort((a,b) => a.month.localeCompare(b.month));
}

function invoiceLedger(invoices,movements,cards,through) {
  const credits = new Map();
  return statementMonths(invoices,movements,through).map(row => {
    const key = financeScope(row) + ':' + row.card;
    const inherited = credits.get(key) ?? 0;
    const totals = invoiceAmounts(row,movements,cards,invoices);
    const applied = Math.min(totals.remaining,inherited);
    totals.credit += inherited - applied;
    totals.remaining -= applied;
    if (applied) totals.appliedCredit = applied;
    credits.set(key,totals.credit);
    return {row,...totals};
  });
}

export function invoiceBreakdown(invoice,movements,cards = [],invoices = [invoice]) {
  const entry = invoiceLedger(invoices,movements,cards,invoice.month).find(item => item.row.id === invoice.id);
  if (!entry) return invoiceAmounts(invoice,movements,cards,invoices);
  const {row,...totals} = entry;
  return totals;
}

export function financeOccurrences(data, start, end, scope = 'pessoal') {
  const allInvoices = data.invoices ?? [];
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
  for (const {row,remaining,due} of invoiceLedger(allInvoices.filter(item => financeScope(item) === scope),
      moves,data.cards ?? [],end.slice(0,7))) {
    if (remaining) add(row,due,-remaining,'previsto');
  }
  for (const row of data.bills) {
    if (financeScope(row) !== scope || !row.due || row.status === 'cancelado') continue;
    let due = row.due;
    const adjustments = (data.billAdjustments ?? []).filter(item => item.bill === 'contas:' + row.id)
      .sort((a,b) => a.date.localeCompare(b.date) || a.action.localeCompare(b.action));
    let paused = false;
    let value = row.value;
    let cursor = 0;
    for (let index = 0; due <= end && index < 3660; index++) {
      while (cursor < adjustments.length && adjustments[cursor].date <= due) {
        const adjustment = adjustments[cursor++];
        if (adjustment.action === 'reajustar') value = adjustment.value;
        if (adjustment.action === 'pausar' || adjustment.action === 'retomar') paused = adjustment.action === 'pausar';
      }
      const actual = index === 0 && row.status === 'realizado';
      if (actual || !paused) add(row,due,-cents(actual ? row.value : value),index ? 'previsto' : row.status);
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
