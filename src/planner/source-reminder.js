export const dueSource = source => /^(documentos|customEntries):/.test(source ?? '');

export function datedSourceReminder(reminder,source) {
  const document = reminder.source.startsWith('documentos:');
  const date = document ? source?.expires : source?.day;
  const available = date && !source.archived && (document || source.kind === 'lembrete' && !source.done);
  return {...reminder,date:date ?? '',frequency:'nenhuma',end:'',archived:reminder.archived || !available};
}
