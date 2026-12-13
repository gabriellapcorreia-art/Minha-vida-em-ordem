import { UserError } from '../errors.js';
import { localDateTime, nextDay, normalize, toInstant } from '../domain.js';

function shift(day, offset) {
  return new Date(Date.parse(day + 'T00:00Z') + offset * 86400000).toISOString().slice(0, 10);
}

export function seriesOccurrences(event, zone, frequency, count, series = crypto.randomUUID()) {
  const gap = { diaria: 1, semanal: 7 }[frequency];
  if (!gap || !Number.isInteger(count) || count < 2 || count > 16) throw new UserError('Informe de 2 a 16 ocorrências diárias ou semanais.');
  const [day, time] = localDateTime(event.inicio, zone).split('T');
  const [last, finishTime] = event.fim ? localDateTime(event.fim, zone).split('T') : [];
  const durationDays = last ? (Date.parse(last) - Date.parse(day)) / 86400000 : 0;
  const actions = [];
  for (let index = 0; index < count; index++) {
    const occurrence = shift(day, gap * index);
    const fields = { ...event, inicio: toInstant(occurrence + 'T' + time, zone),
      fim: last ? toInstant(shift(occurrence, durationDays) + 'T' + finishTime, zone) : null,
      serie_id: series, serie_ocorrencia: occurrence, serie_excecao: false };
    actions.push({ table: 'agenda', id: crypto.randomUUID(), before: null, fields });
  }
  return actions;
}

export function seriesTitleUpdates(agenda, series, title, from) {
  if (!title || title.length > 150) throw new UserError('Informe um título de até 150 caracteres.');
  const events = agenda.filter(row => row.serie_id === series && row.serie_ocorrencia >= from &&
    row.status === 'agendado' && !row.arquivado && !row.serie_excecao);
  return events.map(row => ({ table: 'agenda', id: row.id, before: row, fields: { titulo: title } }));
}

export function agendaSeriesCommand(text) {
  const create = /^marcar serie:\s*([^|]+)\|\s*(hoje|amanha|\d{4}-\d{2}-\d{2})\s+as\s+([0-2]\d:[0-5]\d)\s*\|\s*(diaria|semanal)\s*\|\s*(\d+)$/i;
  const edit = /^renomear serie:\s*([^|]+)\|\s*(.+)$/i;
  const key = normalize(text);
  const match = create.exec(key) ?? edit.exec(key);
  if (!match) return null;
  const [title, editedTitle] = text.split('|').map(value => value.trim());
  const name = title.slice(title.indexOf(':') + 1).trim();
  return match.length === 6
    ? { type: 'agenda-series', name, day: match[2], time: match[3], frequency: match[4], count: Number(match[5]) }
    : { type: 'agenda-series', name, newTitle: editedTitle };
}

export async function prepareAgendaSeries(ctx, action, plan) {
  if (!ctx.planner.canCommitMixed || !ctx.enabledModules.includes('agenda')) throw new UserError('Use a Agenda na prévia autenticada.');
  if (!action.name || action.name.length > 150) throw new UserError('Informe o título da série.');
  if (action.newTitle) {
    const agenda = await ctx.store.list('agenda');
    const ids = new Set(agenda.filter(row => row.serie_id && normalize(row.titulo) === normalize(action.name)).map(row => row.serie_id));
    if (ids.size !== 1) throw new UserError('Identifique uma única série pelo título.');
    plan.legacy.push(...seriesTitleUpdates(agenda, [...ids][0], action.newTitle, ctx.today));
  } else {
    const day = action.day === 'hoje' ? ctx.today : action.day === 'amanha' ? nextDay(ctx.today) : action.day;
    const parsed = new Date(day + 'T00:00Z');
    if (isNaN(parsed) || parsed.toISOString().slice(0, 10) !== day) throw new UserError('Informe uma data válida.');
    const inicio = toInstant(day + 'T' + action.time, ctx.zone);
    plan.legacy.push(...seriesOccurrences({ titulo: action.name, inicio }, ctx.zone, action.frequency, action.count));
  }
  plan.steps.push('Atualizar série · ' + action.name);
}
