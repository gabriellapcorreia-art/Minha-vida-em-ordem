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

export function seriesUpdates(agenda, series, changes, from, zone) {
  if (changes.title !== undefined && (!changes.title || changes.title.length > 150)) throw new UserError('Informe um título de até 150 caracteres.');
  if (changes.time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(changes.time)) throw new UserError('Informe hora=HH:MM.');
  const events = agenda.filter(row => row.serie_id === series && row.serie_ocorrencia >= from &&
    row.status === 'agendado' && !row.serie_excecao && (changes.archived === false ? row.arquivado : !row.arquivado));
  return events.map(row => {
    const fields = {};
    if (changes.title !== undefined) fields.titulo = changes.title;
    if (changes.archived !== undefined) fields.arquivado = changes.archived;
    if (changes.time) {
      const [day] = localDateTime(row.inicio, zone).split('T');
      fields.inicio = toInstant(day + 'T' + changes.time, zone);
      fields.fim = row.fim ? new Date(Date.parse(fields.inicio) + Date.parse(row.fim) - Date.parse(row.inicio)).toISOString() : null;
      fields.dia_inteiro = false;
    }
    return { table: 'agenda', id: row.id, before: row, fields };
  });
}

export const seriesTitleUpdates = (agenda, series, title, from) => seriesUpdates(agenda, series, { title }, from);

export function agendaSeriesCommand(text) {
  const create = /^marcar serie:\s*([^|]+)\|\s*(hoje|amanha|\d{4}-\d{2}-\d{2})\s+as\s+([0-2]\d:[0-5]\d)\s*\|\s*(diaria|semanal)\s*\|\s*(\d+)$/i;
  const edit = /^renomear serie:\s*([^|]+)\|\s*(.+)$/i;
  const key = normalize(text);
  const match = create.exec(key) ?? edit.exec(key);
  if (!match) {
    const shift = /^(reagendar|arquivar|reativar) serie:\s*([^|]+?)(?:\s*\|\s*(\d{2}:\d{2}))?$/.exec(key);
    if (!shift || (shift[1] === 'reagendar') !== Boolean(shift[3])) return null;
    return { type: 'agenda-series', name: shift[2].trim(), changes: shift[3] ? { time: shift[3] } : { archived: shift[1] === 'arquivar' } };
  }
  const [title, editedTitle] = text.split('|').map(value => value.trim());
  const name = title.slice(title.indexOf(':') + 1).trim();
  return match.length === 6
    ? { type: 'agenda-series', name, day: match[2], time: match[3], frequency: match[4], count: Number(match[5]) }
    : { type: 'agenda-series', name, newTitle: editedTitle };
}

export async function prepareAgendaSeries(ctx, action, plan) {
  if (!ctx.planner.canCommitMixed || !ctx.enabledModules.includes('agenda')) throw new UserError('Use a Agenda na prévia autenticada.');
  if (!action.name || action.name.length > 150) throw new UserError('Informe o título da série.');
  if (action.newTitle || action.changes) {
    const agenda = await ctx.store.list('agenda');
    const ids = new Set(agenda.filter(row => row.serie_id && normalize(row.titulo) === normalize(action.name)).map(row => row.serie_id));
    if (ids.size !== 1) throw new UserError('Identifique uma única série pelo título.');
    const changes = action.changes ?? { title: action.newTitle };
    const updates = seriesUpdates(agenda, [...ids][0], changes, ctx.today, ctx.zone);
    if (!updates.length) throw new UserError('Nenhuma ocorrência elegível.');
    plan.legacy.push(...updates);
    plan.requiresConfirmation ||= changes.archived === true;
  } else {
    const day = action.day === 'hoje' ? ctx.today : action.day === 'amanha' ? nextDay(ctx.today) : action.day;
    const parsed = new Date(day + 'T00:00Z');
    if (isNaN(parsed) || parsed.toISOString().slice(0, 10) !== day) throw new UserError('Informe uma data válida.');
    const inicio = toInstant(day + 'T' + action.time, ctx.zone);
    plan.legacy.push(...seriesOccurrences({ titulo: action.name, inicio }, ctx.zone, action.frequency, action.count));
  }
  plan.steps.push('Atualizar série · ' + action.name);
}
