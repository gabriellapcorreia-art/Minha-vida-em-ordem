import { nextDay, normalize } from '../domain.js';
import { periodStart, previousComparable } from '../planner/evolution.js';

export function fitnessSummary(rows,today,period) {
  const start = periodStart(today,period);
  const previous = previousComparable(today,period);
  const summarize = (from,to) => {
    const events = rows.filter(row => row.date >= from && row.date <= to);
    const days = new Set(events.map(row => row.date));
    let missing = 0;
    for (let day = from; day <= to; day = nextDay(day)) if (!days.has(day)) missing++;
    return {
      planned:events.filter(row => row.status === 'previsto').length,
      done:events.filter(row => row.status === 'realizado').length,
      cancelled:events.filter(row => row.status === 'cancelado').length,
      missing,
      count:events.length,
    };
  };
  return {current:summarize(start,today),previous:summarize(previous.start,previous.end)};
}

export function fitnessReport(summary) {
  const describe = value => value.planned + ' planejado(s) · ' + value.done + ' realizado(s) · ' +
    value.cancelled + ' cancelado(s) · ' + value.missing + ' dia(s) sem registro';
  return ['Período atual · ' + describe(summary.current),
    'Período anterior comparável · ' + (summary.previous.count ? describe(summary.previous) : 'sem registros para comparação')];
}

export function fitnessQuery(text) {
  const match = /^como foram meus treinos (nesta semana|neste mes)$/.exec(normalize(text).replace(/[.!?]$/,''));
  return match ? {type:'fitness-report',period:match[1] === 'nesta semana' ? 'semana' : 'mes'} : null;
}
