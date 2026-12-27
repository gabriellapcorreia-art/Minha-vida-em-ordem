import { icon } from '../icons.js';
import { nextDay } from '../domain.js';
import { localDay } from '../life/highlights.js';
import { chooseRoutine, routineState } from './routine-versions.js';
import { datedSourceReminder, dueSource } from './source-reminder.js';
import { materializeAgenda, recentAgendaRules } from './agenda-rules.js';
import { habitReminderOccurs } from './habit-reminders.js';
import { edit, run } from '../ui.js';
import { UserError } from '../errors.js';
import { card, list, el, required, checkbox, line, select, editor, entry } from './fields.js';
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
  const { planner, today, saved } = ctx;
  const collections = {
    atendimentos: 'saude', tratamentos: 'saude', social: 'social', espiritual: 'espiritualidade', roteiros: 'viagens',
  };
  const enabled = route => ctx.enabledModules.includes(route);
  const kinds = Object.entries(collections).filter(([, route]) => enabled(route));
  const [{items:agenda,rules}, reminders, marks, entries, documents, areas, customEntries, habits, rituals] = await Promise.all([
    (ctx.planner.canCommitMixed || !enabled('agenda') ? materializeAgenda(ctx,{snapshot:true}) :
      Promise.all([ctx.store.list('agenda'),planner.list('agendaRules')]).then(([items,rules]) => ({items,rules}))),
    planner.list('reminders'), planner.list('reminderMarks'),
    Promise.all(kinds.map(async ([kind]) => [kind, await planner.list(kind)])),
    enabled('documentos') ? planner.list('documentos') : [],
    planner.list('customAreas'), planner.list('customEntries'),
    enabled('habitos') ? ctx.store.list('habitos') : [],
    planner.list('rituais'),
  ]);
  const origins = new Map(agenda.map(row => ['agenda:' + row.id, { name: row.titulo }]));
  for (const rule of recentAgendaRules(rules)) {
    if (!rule.archived && !rule.cancelled) origins.set('serie:' + (rule.root ?? rule.id), { name: 'Série · ' + rule.name, date: rule.start, time: rule.time });
  }
  for (const [kind, rows] of entries) {
    for (const row of rows) origins.set(kind + ':' + row.id, row);
  }
  for (const row of documents) {
    if (!row.archived && row.expires) origins.set('documentos:' + row.id,row);
  }
  const activeAreas = new Set(areas.filter(row => row.enabled !== false).map(row => row.id));
  for (const row of customEntries) {
    if (row.kind === 'lembrete' && row.day && !row.done && !row.archived && activeAreas.has(row.area)) {
      origins.set('customEntries:' + row.id,row);
    }
  }
  const choices = new Map([...origins].map(([key, row]) => [key, row.name]));
  const fields = line('Título do lembrete', 'name', 'text', 'required maxlength="150"') +
    select('Registro de origem', 'source', choices, 'Lembrete independente') +
    line('Data inicial', 'date', 'date') + line('Hora', 'time', 'time') + line('Até', 'end', 'date') +
    select('Repetição', 'frequency', reminderFrequencies);
  const editFields = fields +
    '<label class="check"><input type="checkbox" name="archived"> Arquivado</label>';
  function reminderEditor(button, initial, old) {
    const form = editor(old ? editFields : fields,button,initial,data => save(data,old));
    const {source,date,time,end,frequency} = form.elements;
    const update = () => {
      const automatic = /^(agenda|atendimentos|tratamentos):/.test(source.value);
      const dated = dueSource(source.value);
      date.closest('label').hidden = automatic || dated;
      time.closest('label').hidden = automatic;
      frequency.closest('label').hidden = automatic || dated;
      end.closest('label').hidden = automatic || dated;
    };
    source.addEventListener('change', update);
    update();
    return form;
  }
  function currentRule(row, day = today) {
    if (dueSource(row.source)) return datedSourceReminder(row,origins.get(row.source),day);
    if (row.source?.startsWith('habito:')) {
      const habit = habits.find(item => 'habito:' + item.id === row.source);
      return { ...row, archived: !habit || !habitReminderOccurs(row,habit,day,ctx.zone,date => routineState(chooseRoutine(rituals,date,today),'habit:' + habit.id) === 'dispensado') };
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
  const daily = day => reminders.flatMap(row => row.source?.startsWith('serie:')
    ? seriesReminderOccurrences(row,agenda,day,ctx.zone) : [currentRule(row,day)])
    .filter(row => reminderOccurs(row,day) && !marks.some(mark => mark.reminder === row.id && mark.date === day && mark.skipped))
    .sort((a,b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const upcoming = [];
  for (let offset = 0, date = nextDay(today); offset < 7; offset++, date = nextDay(date)) {
    upcoming.push(...daily(date).map(row => ({ row, date })));
  }
  const next = card('Próximos sete dias',list(upcoming,'Nenhum lembrete previsto nos próximos sete dias.',({row,date}) => {
    const node = entry(row.name);
    node.append(el('small',[localDay(date),row.time].filter(Boolean).join(' · ')));
    return node;
  }));
  const add = card('Novo lembrete',edit('Adicionar lembrete', reminderEditor('Criar lembrete',{date:today})));
  add.querySelector('summary').prepend(icon('adicionar'));
  add.classList.add('action-card');
  return [card('Lembretes de hoje', list(daily(today), 'Nenhum lembrete hoje.', row => {
    const node = entry();
    node.append(checkbox([row.name, row.time].filter(Boolean).join(' · '), marks.some(mark => mark.reminder === row.id && mark.date === today && mark.done), async done => {
      await planner.markReminder(row.id, today, done);
      await saved('Lembrete atualizado.');
    }));
    return node;
  })), add, next,
  edit('Gerenciar lembretes e recorrências',card('Lembretes cadastrados', el('p',ctx.pushKey
    ? 'Confira os avisos deste dispositivo em Minha Aurora. A exportação de calendário é opcional.'
    : 'Os lembretes aparecem no aplicativo. Avisos com o aplicativo fechado não estão disponíveis nesta versão.'),
    list(reminders, 'Nenhum lembrete cadastrado.', persisted => {
      const row = currentRule(persisted);
      const node = entry(row.name);
      node.append(el('p', [localDay(row.date), row.time, reminderFrequencies[row.frequency], row.archived ? 'Arquivado' : null].filter(Boolean).join(' · ')),
        ...(row.source?.startsWith('habito:') ? [] :
          [edit('Editar lembrete', reminderEditor('Salvar lembrete',persisted,persisted))]));
      if (!row.archived && !/^(habito|serie):/.test(row.source ?? '')) {
        const button = el('button', 'Exportar para calendário', 'quiet');
        button.onclick = () => run(button, async () => downloadFile('lembrete.ics', makeCalendar(row), 'text/calendar'));
        node.append(button);
      }
      return node;
    })))];
}
