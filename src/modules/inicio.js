import { materializeAgenda } from '../planner/agenda-rules.js';
import { habitReminderOccurs } from '../planner/habit-reminders.js';
import { aurora } from './aurora.js';
import { run } from '../ui.js';
import { area, editor, entry } from '../planner/fields.js';
import { agendaReminder, reminderPending, seriesReminderOccurrences } from '../planner/reminder-rules.js';
import { dayInZone, localDateTime } from '../domain.js';
import { el, card, list } from '../ui.js';

export async function home(ctx) {
  await materializeAgenda(ctx);
  const { store: db, today, zone } = ctx;
  const read = (module, table) => ctx.enabledModules.includes(module) ? db.list(table) : [];
  const [events, habits, purchases, records] = await Promise.all([
    read('agenda', 'agenda'), read('habitos', 'habitos'), read('compras', 'compras'), read('habitos', 'habitos_registros'),
  ]);
  const todayEvents = events.filter(row => dayInZone(new Date(row.inicio), zone) === today && row.status !== 'cancelado' && !row.arquivado);
  const completed = new Set(records.filter(row => row.data === today && row.status === 'concluido').map(row => row.habito_id));
  const summaries = [
    ['Agenda', todayEvents.length + ' compromisso(s) com início hoje', 'agenda'],
    ['Hábitos', habits.filter(row => row.ativo !== false && completed.has(row.id)).length + ' hábito(s) concluído(s) hoje', 'habitos'],
    ['Compras', purchases.filter(row => !row.comprado).length + ' item(ns) pendente(s)', 'compras'],
  ];
  const grid = el('div', null, 'grid');
  for (const [label, detail, route] of summaries) {
    if (!ctx.enabledModules.includes(route)) continue;
    const link = el('a', 'Abrir ' + label.toLowerCase());
    link.href = '#' + route;
    grid.append(card(label, el('p', detail), link));
  }
  if (ctx.planner && ctx.enabledModules.includes('saude') &&
      (ctx.profile?.preferencias?.bowelShortcut ?? (await ctx.planner.list('experience'))[0]?.bowelShortcut)) {
    const link = el('a','Abrir registro pessoal');
    link.href = '#saude';
    grid.append(card('Registro pessoal',link));
  }
  if (ctx.planner) {
    const [tasks, goals, hydration, wins, rituals, reminders, lists, marks, treatments, encounters, inbox, reminderMarks, checklistLists] = await Promise.all([
      ctx.planner.list('tasks'), ctx.planner.list('goals'), ctx.planner.list('hidratacao'), read('conquistas', 'conquistas'),
      ctx.planner.list('rituais'), ctx.planner.list('reminders'), ctx.planner.list('checklistItems'), ctx.planner.list('checklistMarks'),
      ctx.planner.list('tratamentos'), ctx.planner.list('atendimentos'), ctx.planner.list('personalInbox'), ctx.planner.list('reminderMarks'), ctx.planner.list('checklists'),
    ]);
    const lines = [
      'Comece pelo que importa para você hoje.',
      'Um passo de cada vez também é progresso.',
      'Organize o dia deixando espaço para descansar.',
      'Reserve um momento para reconhecer o que já fez.',
    ];
    const phrase = lines[Math.floor(Date.parse(today + 'T00:00Z') / 86400000) % lines.length];
    const now = rituals.find(row => row.date === today);
    const editRitual = (key, title) => editor(area(title, key), 'Salvar ' + title.toLowerCase(), { [key]: now?.[key] }, async data => {
      await ctx.planner.saveDay(today, { [key]: data[key].trim() });
      await ctx.saved('Registro do dia salvo.');
    });
    const priorities = tasks.filter(row => row.deadline && row.deadline <= today &&
      !['concluida','cancelada','arquivada'].includes(row.state))
      .sort((a, b) => Number(b.priority === 'alta') - Number(a.priority === 'alta') || a.deadline.localeCompare(b.deadline)).slice(0, 5);
    const manual = new Set(lists.filter(row => row.kind === 'manual' && !row.archived && checklistLists.some(list => list.id === row.list && !list.archived)).map(row => row.id));
    const checklist = marks.filter(row => row.date === today && row.done && manual.has(row.item)).length;
    const textualList = (rows, empty, text) => list(rows, empty, row => {
      const node = entry();
      node.append(el('p', text(row)));
      return node;
    });
    const medical = new Map([...treatments.map(row => ['tratamentos:' + row.id, row]),
      ...encounters.map(row => ['atendimentos:' + row.id, row])]);
    const activeReminders = reminders.flatMap(row => row.source?.startsWith('serie:')
      ? seriesReminderOccurrences(row, events, today, zone) : [row]).filter(row => {
      if (row.source?.startsWith('habito:')) {
        const habit = habits.find(item => 'habito:' + item.id === row.source);
        if (!habit || !habitReminderOccurs(row, habit, today, zone)) return false;
      }
      if (!/^(tratamentos|atendimentos):/.test(row.source)) return reminderPending(agendaReminder(row, events, zone), today, reminderMarks);
      const source = medical.get(row.source);
      return source?.time && source.status !== 'cancelado' && reminderPending({ ...row, date: source.date, end: source.end,
        frequency: source.recurring ?? 'nenhuma' }, today, reminderMarks);
    });
    const details = el('div', null, 'grid');
    details.append(
      card('Prioridades', textualList(priorities, 'Nenhuma tarefa com vencimento até hoje.', row => row.name + ' · ' + row.deadline)),
      card('Agenda de hoje', textualList(todayEvents, 'Sem compromisso registrado para hoje.',
        row => (row.dia_inteiro ? 'Dia inteiro' : localDateTime(row.inicio, zone).slice(11)) + ' · ' + row.titulo)),
      card('Hidratação e checklists', el('p', hydration.filter(row => row.date === today && !row.archived).reduce((sum, row) => sum + row.volume, 0) + ' ml registrados hoje'),
        el('p', checklist + ' item(ns) avulso(s) marcado(s) · ' + completed.size + ' hábito(s) concluído(s)')),
      card('Progresso', el('p', goals.filter(row => row.state === 'ativa').length + ' meta(s) ativa(s) · ' +
        goals.filter(row => row.state === 'concluida').length + ' concluída(s)')),
      card('Lembretes do dia', el('p', activeReminders.length + ' lembrete(s) para hoje')),
    );
    const celebrations = wins.filter(row => !row.arquivado && row.data_conquista === today);
    if (celebrations.length) details.append(card('Conquistas de hoje', textualList(celebrations, '', row => '✦ ' + row.titulo)));
    const captured = list(inbox, 'Nenhuma ideia ou tarefa avulsa capturada.', row => {
      const item = entry(row.name);
      const button = el('button', row.done ? 'Reabrir' : 'Concluir', 'quiet');
      button.onclick = () => run(button, async () => {
        await ctx.planner.save('personalInbox', { done: !row.done }, row.id);
        await ctx.saved('Captura atualizada.');
      });
      item.append(el('p', row.kind === 'ideia' ? 'Ideia' : 'Tarefa'), button);
      return item;
    });
    return [aurora(ctx, { quick: true }), card('Ideias e tarefas capturadas', captured), card('Frase do dia', el('p', phrase)), details, card('Ritual matinal', editRitual('morning', 'Intenção da manhã')),
      card('Reflexão noturna', editRitual('night', 'Reflexão da noite')), grid];
  }
  return grid.childElementCount ? grid : el('p', 'Nenhum módulo adicional disponível.', 'muted');
}
