import { localDay } from '../life/highlights.js';
import { chooseRoutine, routineState } from './routine-versions.js';
import { datedSourceReminder, dueSource } from './source-reminder.js';
import { materializeAgenda, recentAgendaRules } from './agenda-rules.js';
import { habitReminderOccurs } from './habit-reminders.js';
import { run } from '../ui.js';
import { UserError } from '../errors.js';
import { card, list, el, required, checkbox, line, select, editor, editForm, entry } from './fields.js';
import { agendaReminder, reminderOccurs, makeCalendar, seriesReminderOccurrences, reminderFrequencies } from './reminder-rules.js';

export function downloadFile(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = el('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function reminders(ctx) {
  await materializeAgenda(ctx);
  const { planner, today, saved } = ctx;
  const [reminders, marks] = await Promise.all([planner.list('reminders'), planner.list('reminderMarks')]);
  const collections = {
    atendimentos: 'saude', tratamentos: 'saude', social: 'social', espiritual: 'espiritualidade', roteiros: 'viagens',
  };
  const agenda = ctx.enabledModules.includes('agenda') ? await ctx.store.list('agenda') : [];
  const origins = new Map(agenda.map(row => ['agenda:' + row.id, { name: row.titulo }]));
  if (ctx.enabledModules.includes('agenda')) for (const rule of recentAgendaRules(await planner.list('agendaRules'))) {
    if (!rule.archived && !rule.cancelled) origins.set('serie:' + (rule.root ?? rule.id), { name: 'Série · ' + rule.name, date: rule.start, time: rule.time });
  }
  for (const [kind, route] of Object.entries(collections)) {
    if (!ctx.enabledModules.includes(route)) continue;
    for (const row of await planner.list(kind)) origins.set(kind + ':' + row.id, row);
  }
  if (ctx.enabledModules.includes('documentos')) for (const row of await planner.list('documentos')) {
    if (!row.archived && row.expires) origins.set('documentos:' + row.id,row);
  }
  const areas = (await planner.list('customAreas')).filter(row => row.enabled !== false);
  for (const row of await planner.list('customEntries')) {
    if (row.kind === 'lembrete' && row.day && !row.done && !row.archived && areas.some(area => area.id === row.area)) {
      origins.set('customEntries:' + row.id,row);
    }
  }
  const habits = ctx.enabledModules.includes('habitos') ? await ctx.store.list('habitos') : [];
  const rituals = await planner.list('rituais');
  const choices = new Map([...origins].map(([key, row]) => [key, row.name]));
  const fields = line('Título do lembrete', 'name', 'text', 'required maxlength="150"') +
    select('Registro de origem', 'source', choices, 'Lembrete independente') +
    line('Data inicial', 'date', 'date') + line('Hora', 'time', 'time') + line('Até', 'end', 'date') +
    select('Repetição', 'frequency', reminderFrequencies) +
    '<label class="check"><input type="checkbox" name="archived"> Arquivado</label>';
  function currentRule(row) {
    if (dueSource(row.source)) return datedSourceReminder(row,origins.get(row.source),today);
    if (row.source?.startsWith('habito:')) {
      const habit = habits.find(item => 'habito:' + item.id === row.source);
      return { ...row, archived: !habit || !habitReminderOccurs(row,habit,today,ctx.zone,date => routineState(chooseRoutine(rituals,date,today),'habit:' + habit.id) === 'dispensado') };
    }
    if (row.source?.startsWith('agenda:')) return agendaReminder(row, agenda, ctx.zone);
    if (!/^(atendimentos|tratamentos):/.test(row.source)) return row;
    const source = origins.get(row.source);
    if (!source?.time || ['cancelado','realizado'].includes(source.status)) return { ...row, archived: true };
    return { ...row, date: source.date, time: source.time, end: source.end, frequency: source.recurring ?? 'nenhuma' };
  }
  async function save(data, old) {
    if (data.source && !origins.has(data.source)) throw new UserError('Origem indisponível.');
    const medical = /^(atendimentos|tratamentos):/.test(data.source);
    const source = origins.get(data.source);
    if (medical && !source.time) throw new UserError('Registre primeiro o horário informado no módulo de Saúde.');
    const linked = data.source?.startsWith('agenda:') ? agendaReminder({ source: data.source }, agenda, ctx.zone) : null;
    if (linked?.archived) throw new UserError('Vincule um compromisso agendado.');
    const dated = dueSource(data.source) ? datedSourceReminder(data,source,today) : null;
    const date = dated?.date ?? linked?.date ?? (medical ? source.date : data.date || source?.date);
    const time = linked?.time ?? (medical ? source.time : data.time || source?.time);
    const end = linked || dated ? '' : medical ? source.end : data.end;
    if (!date || end && end < date) throw new UserError('Confira o intervalo do lembrete.');
    await planner.save('reminders', {
      name: required(data.name), source: data.source, date, time, end,
      frequency: dated ? dated.frequency : linked ? 'nenhuma' : medical ? source.recurring ?? 'nenhuma' : source?.type === 'aniversario' ? 'anual' : data.frequency,
      archived: Boolean(data.archived),
    }, old?.id, (record, rows) => {
      if (record.source && rows('reminders').some(other => other.id !== record.id && other.source === record.source)) {
        throw new UserError('Já existe lembrete para este registro. Edite o lembrete existente.');
      }
    });
    await saved('Lembrete salvo.');
  }
  return [card('Lembretes de hoje', list(reminders.flatMap(row => row.source?.startsWith('serie:') ? seriesReminderOccurrences(row, agenda, today, ctx.zone) : [currentRule(row)]).filter(row => reminderOccurs(row, today) && !marks.some(mark => mark.reminder === row.id && mark.date === today && mark.skipped)), 'Nenhum lembrete hoje.', row => {
    const node = entry();
    node.append(checkbox([row.name, row.time].filter(Boolean).join(' · '), marks.some(mark => mark.reminder === row.id && mark.date === today && mark.done), async done => {
      await planner.markReminder(row.id, today, done);
      await saved('Lembrete atualizado.');
    }));
    return node;
  })), card('Novo lembrete', el('p', 'Para orientações de Saúde, o lembrete usa os horários e a frequência do registro original.'),
    editor(fields, 'Criar lembrete', { date: today }, data => save(data))),
  card('Calendário e lembretes cadastrados', el('p', 'O arquivo de calendário usa um título genérico. Importe pelo app Calendário e confirme o alerta no iPhone.'),
    list(reminders, 'Nenhum lembrete cadastrado.', persisted => {
      const row = currentRule(persisted);
      const node = entry(row.name);
      node.append(el('p', [localDay(row.date), row.time, reminderFrequencies[row.frequency], row.archived ? 'Arquivado' : null].filter(Boolean).join(' · ')),
        ...(row.source?.startsWith('habito:') ? [] :
          [editForm('Editar lembrete', fields, 'Salvar lembrete', persisted, data => save(data, persisted))]));
      if (!row.archived && !/^(habito|serie):/.test(row.source ?? '')) {
        const button = el('button', 'Exportar para calendário', 'quiet');
        button.onclick = () => run(button, async () => downloadFile('lembrete.ics', makeCalendar(row), 'text/calendar'));
        node.append(button);
      }
      return node;
    }))];
}
