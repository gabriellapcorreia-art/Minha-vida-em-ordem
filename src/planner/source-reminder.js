import { socialAgendaDate } from '../life/operations.js';

export const dueSource = source => /^(documentos|customEntries|social|espiritual|roteiros):/.test(source ?? '');

export function datedSourceReminder(reminder,source,today) {
  const kind = reminder.source.split(':')[0];
  const date = kind === 'documentos' ? source?.expires : kind === 'customEntries' ? source?.day :
    source?.type === 'aniversario' && today ? socialAgendaDate(source,today) : source?.date;
  const available = date && !source.archived &&
    (kind === 'customEntries' ? source.kind === 'lembrete' && !source.done : !['cancelado','realizado','arquivado'].includes(source.status));
  return {...reminder,date:date ?? '',frequency:kind === 'espiritual' ? source?.recurring ?? 'nenhuma' : 'nenhuma',
    end:'',archived:reminder.archived || !available};
}
