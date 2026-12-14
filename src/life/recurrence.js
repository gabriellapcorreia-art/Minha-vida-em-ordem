import { advanceMonth } from './operations.js';

const distance = (from,to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
export const hairCare = new Set(['hidratacao','nutricao','reconstrucao','acidificacao','lamelar','lavagem']);

export function routineOccurs(row, day) {
  if (!row.date || row.until && day >= row.until || day < row.date || row.status === 'cancelado' || row.status === 'arquivado') return false;
  if (day === row.date) return true;
  if (row.origin) return false;
  const elapsed = distance(row.date,day);
  if (row.intervalDays > 0) return elapsed % row.intervalDays === 0;
  if (row.recurring === 'diaria') return true;
  if (row.recurring === 'semanal') return elapsed % 7 === 0;
  if (!['mensal','anual'].includes(row.recurring)) return false;
  const months = (Number(day.slice(0,4)) - Number(row.date.slice(0,4))) * 12 + Number(day.slice(5,7)) - Number(row.date.slice(5,7));
  return (row.recurring === 'mensal' || months % 12 === 0) && advanceMonth(row.date,months) === day;
}

export function nextRoutine(row, day) {
  const date = forecast(row,day);
  return row.until && date >= row.until ? '' : date;
}

function forecast(row, day) {
  if (!row.date || row.status === 'cancelado' || row.status === 'arquivado') return '';
  if (row.date > day) return row.date;
  const elapsed = distance(row.date,day);
  if (row.intervalDays > 0 || ['semanal','diaria'].includes(row.recurring)) {
    const interval = row.intervalDays || (row.recurring === 'semanal' ? 7 : 1);
    return new Date(Date.parse(row.date) + (Math.floor(elapsed / interval) + 1) * interval * 86400000).toISOString().slice(0,10);
  }
  if (!['mensal','anual'].includes(row.recurring)) return '';
  const months = (Number(day.slice(0,4)) - Number(row.date.slice(0,4))) * 12 +
    Number(day.slice(5,7)) - Number(row.date.slice(5,7));
  const step = row.recurring === 'anual' ? 12 : 1;
  const offset = Math.floor(months / step) * step;
  const candidate = advanceMonth(row.date,offset);
  return candidate > day ? candidate : advanceMonth(row.date,offset + step);
}

export function routineToday(rows,day) {
  const children = rows.filter(row => row.origin && row.date === day);
  const replaced = new Set(children.map(row => row.origin));
  return [...rows.filter(row => !row.origin && !replaced.has(row.seriesRoot ?? row.id) && routineOccurs(row,day)),
    ...children.filter(row => !['cancelado','arquivado'].includes(row.status))];
}
