import { cents } from './operations.js';

export function tripSummary(trip, entries, movements) {
  const costs = new Map(movements.map(row => ['movimentacoes:' + row.id,row]));
  const seen = new Set();
  let actual = 0, planned = 0, missing = 0;
  const itinerary = entries.filter(row => row.trip === 'destinos:' + trip.id && !['cancelado','arquivado'].includes(row.status));
  for (const row of itinerary) {
    if (row.finance) {
      if (seen.has(row.finance)) continue;
      seen.add(row.finance);
      const cost = costs.get(row.finance);
      if (cost?.status === 'cancelado') continue;
      if (!cost || cost.type !== 'despesa' || !Number.isFinite(cost.value)) { missing++; continue; }
      if (cost.status === 'realizado') actual += cents(cost.value);
      else if (cost.status === 'previsto') planned += cents(cost.value);
      else missing++;
    } else if (Number.isFinite(row.value)) {
      planned += cents(row.value);
    } else missing++;
  }
  return { actual, planned, missing, entries:itinerary.length, budget:Number.isFinite(trip.budget) ? cents(trip.budget) : null };
}

export function tripSummaryLines(summary) {
  const money = value => (value / 100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  return [
    'Despesas registradas · ' + money(summary.actual),
    'Previsões e estimativas · ' + money(summary.planned),
    summary.budget === null ? 'Sem orçamento informado' : 'Orçamento · ' + money(summary.budget),
    summary.missing + ' vínculo(s) ou item(ns) sem valor apurado',
  ];
}
