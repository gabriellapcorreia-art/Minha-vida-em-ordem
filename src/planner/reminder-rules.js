import { localDateTime } from '../domain.js';
import { UserError } from '../errors.js';

const compact = value => value.replaceAll('-', '');
const constants = { diaria: 'DAILY', semanal: 'WEEKLY', mensal: 'MONTHLY', anual: 'YEARLY' };
const labels = { nenhuma: 'Uma vez', diaria: 'Diário', semanal: 'Semanal', mensal: 'Mensal', anual: 'Anual' };
export const reminderFrequencies = labels;

export function reminderOccurs(row, day) {
  if (row.archived || !row.date || day < row.date || row.end && day > row.end) return false;
  if (day === row.date) return true;
  const distance = (Date.parse(day + 'T00:00Z') - Date.parse(row.date + 'T00:00Z')) / 86400000;
  if (row.frequency === 'diaria') return true;
  if (row.frequency === 'semanal') return distance % 7 === 0;
  // O calendário usa o dia informado e pula meses ou anos em que ele não existe.
  if (row.frequency === 'mensal') return day.slice(8) === row.date.slice(8);
  return row.frequency === 'anual' && day.slice(5) === row.date.slice(5);
}

export function makeCalendar(row, stamp = new Date()) {
  const date = /^\d{4}-\d{2}-\d{2}$/;
  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!/^[0-9a-f-]{36}$/i.test(row.id) || !date.test(row.date) || row.end && !date.test(row.end) ||
      row.time && !validTime.test(row.time) || !Object.hasOwn(labels, row.frequency)) {
    throw new UserError('Confira os dados do lembrete antes de exportar.');
  }
  const timestamp = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const day = compact(row.date);
  const time = row.time?.replace(':', '');
  const start = time ? 'DTSTART:' + day + 'T' + time + '00' : 'DTSTART;VALUE=DATE:' + day;
  const rule = constants[row.frequency];
  const until = row.end ? ';UNTIL=' + compact(row.end) + (time ? 'T235959' : '') : '';
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Minha Vida em Ordem//Lembretes//PT-BR','BEGIN:VEVENT',
    'UID:' + row.id + '@minha-vida-em-ordem.invalid', 'DTSTAMP:' + timestamp, start,
    ...(rule ? ['RRULE:FREQ=' + rule + until] : []),
    'SUMMARY:Lembrete pessoal', 'CLASS:PRIVATE',
    ...(time ? ['BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:PT0S','DESCRIPTION:Lembrete pessoal','END:VALARM'] : []),
    'END:VEVENT','END:VCALENDAR','',
  ].join('\r\n');
}

export function agendaReminder(row, events, zone) {
  if (!row.source?.startsWith('agenda:')) return row;
  const origin = events.find(event => 'agenda:' + event.id === row.source);
  if (!origin || origin.arquivado || origin.status === 'cancelado' || origin.status === 'concluido') return { ...row, archived: true };
  const [date, time] = localDateTime(origin.inicio, zone).split('T');
  return { ...row, date, time: origin.dia_inteiro ? '' : time, end: '', frequency: 'nenhuma' };
}

export const reminderPending = (row, day, marks) => reminderOccurs(row, day) &&
  !marks.some(mark => mark.reminder === row.id && mark.date === day && (mark.done || mark.skipped));

export function seriesReminderOccurrences(row, events, day, zone) {
  if (row.archived || !row.source?.startsWith('serie:')) return [];
  const series = row.source.slice('serie:'.length);
  return events.filter(event => event.serie_id === series && !event.arquivado && event.status === 'agendado')
    .flatMap(event => {
      const [date, time] = localDateTime(event.inicio, zone).split('T');
      if (date !== day) return [];
      return [{ ...row, date, time: event.dia_inteiro ? row.time : time, end: '', frequency: 'nenhuma', occurrenceId: event.id }];
    });
}
