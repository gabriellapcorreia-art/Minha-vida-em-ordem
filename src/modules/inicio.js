import { ritualDay } from '../planner/ritual-day.js';
import { chooseRoutine, routineState } from '../planner/routine-versions.js';
import { habitSummary } from '../planner/evolution.js';
import { materializeAgenda } from '../planner/agenda-rules.js';
import { habitReminderOccurs } from '../planner/habit-reminders.js';
import { aurora } from './aurora.js';
import { dailyProgress, dailyTile, waterProgress } from './daily-widgets.js';
import { icon } from '../icons.js';
import { run } from '../ui.js';
import { area, editForm, editor, entry, options, select } from '../planner/fields.js';
import { agendaReminder, reminderPending, seriesReminderOccurrences } from '../planner/reminder-rules.js';
import { countText, dayInZone, localDateTime } from '../domain.js';
import { el, card, list } from '../ui.js';

export async function home(ctx) {
  await materializeAgenda(ctx);
  const { store: db, today, zone } = ctx;
  const read = (module, table) => ctx.enabledModules.includes(module) ? db.list(table) : [];
  const [events, habits, purchases, records] = await Promise.all([
    read('agenda', 'agenda'), read('habitos', 'habitos'), read('compras', 'compras'), read('habitos', 'habitos_registros'),
  ]);
  const todayEvents = events.filter(row => dayInZone(new Date(row.inicio), zone) === today && row.status !== 'cancelado' && !row.arquivado).sort((left,right) => Date.parse(left.inicio) - Date.parse(right.inicio));
  const completed = new Set(records.filter(row => row.data === today && row.status === 'concluido').map(row => row.habito_id));
  const summaries = [
    ['Agenda', countText(todayEvents.length,'compromisso com início hoje','compromissos com início hoje'), 'agenda'],
    ['Hábitos', countText(habits.filter(row => row.ativo !== false && completed.has(row.id)).length,'hábito concluído hoje','hábitos concluídos hoje'), 'habitos'],
    ['Compras', countText(purchases.filter(row => !row.comprado).length,'item pendente','itens pendentes'), 'compras'],
  ];
  const grid = el('div',null,'home-shortcuts');
  grid.setAttribute('aria-label','Atalhos das áreas ativas');
  const shortcut = (label,route) => {
    const link = el('a',label,'home-shortcut');
    link.href = '#' + route;
    return link;
  };
  const order = ctx.enabledModules;
  summaries.sort((a,b) => order.indexOf(a[2]) - order.indexOf(b[2])); 
  const favorites = ctx.personal?.favorites ?? [];
  if (favorites.length) {
    for (const route of order.filter(key => favorites.includes(key)).slice(0,6)) {
      const label = ctx.moduleLabels[route] || ctx.moduleCatalog.get(route);
      if (label) grid.append(shortcut(label,route));
    }
  }
  for (const [label, detail, route] of summaries) {
    if (favorites.length || !ctx.enabledModules.includes(route)) continue;
    const link = shortcut(label,route);
    link.append(el('small',detail));
    grid.append(link);
  }
  let personalShortcut;
  if (ctx.planner && ctx.enabledModules.includes('saude') &&
      (ctx.profile?.preferencias?.bowelShortcut ?? (await ctx.planner.list('experience'))[0]?.bowelShortcut)) {
    const link = el('a','Abrir registro pessoal');
    link.href = '#saude';
    personalShortcut = card('Registro pessoal',link);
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
      'Torne-se a mulher que você prometeu ser.',
    ];
    const phrase = lines[Math.floor(Date.parse(today + 'T00:00Z') / 86400000) % lines.length];
    const now = ritualDay(rituals,today);
    const editRitual = (key, title) => editor(area(title, key), 'Salvar ' + title.toLowerCase(), { [key]: now?.[key] }, async data => {
      await ctx.planner.saveDay(today, { [key]: data[key].trim() });
      await ctx.saved('Registro do dia salvo.');
    });
    const openTasks = tasks.filter(row => !['concluida','cancelada','arquivada'].includes(row.state));
    const choices = options(openTasks);
    const dailyPicks = (now?.priorityTasks ?? []).map(id => openTasks.find(row => row.id === id)).filter(Boolean);
    const suggested = tasks.filter(row => row.deadline && row.deadline <= today &&
      !['concluida','cancelada','arquivada'].includes(row.state))
      .sort((a, b) => Number(b.priority === 'alta') - Number(a.priority === 'alta') || a.deadline.localeCompare(b.deadline)).slice(0,3);
    const priorities = now?.priorityTasks ? dailyPicks : suggested;
    const pickPriority = choices.size ? editForm('Escolher prioridades de hoje',
      [1,2,3].map(index => select('Prioridade ' + index,'priority' + index,choices,'Sem prioridade')).join(''),
      'Guardar prioridades',Object.fromEntries([1,2,3].map((index,offset) => ['priority' + index,now?.priorityTasks?.[offset]])),
      async data => {
        const selected = [...new Set([data.priority1,data.priority2,data.priority3].filter(id => choices.has(id)))];
        await ctx.planner.saveDay(today,{priorityTasks:selected});
        await ctx.saved('Prioridades guardadas.');
      }) : null;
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
        if (!habit || !habitReminderOccurs(row,habit,today,zone,date => routineState(chooseRoutine(rituals,date,today),'habit:' + habit.id) === 'dispensado')) return false;
      }
      if (!/^(tratamentos|atendimentos):/.test(row.source)) return reminderPending(agendaReminder(row, events, zone), today, reminderMarks);
      const source = medical.get(row.source);
      return source?.time && source.status !== 'cancelado' && reminderPending({ ...row, date: source.date, end: source.end,
        frequency: source.recurring ?? 'nenhuma' }, today, reminderMarks);
    });
    const details = el('div',null,'grid daily-grid');
    const metrics = el('div',null,'manual-home-metrics');
    const metric = (name,route,symbol,value,graphic) => {
      const link = shortcut(name,route);
      const title = el('strong',name);
      title.prepend(icon(symbol));
      link.replaceChildren(title,el('span',value),graphic);
      metrics.append(link);
    };
    const running = ctx.enabledModules.includes.bind(ctx.enabledModules);
    if (running('agenda')) {
      const todayAgenda = list(todayEvents.slice(0,5),'Sem compromisso registrado para hoje.',row => {
        const li = el('li',null,'agenda-preview-row');
        const time = el('time',row.dia_inteiro ? 'Dia inteiro' : localDateTime(row.inicio,zone).slice(11));
        const event = el('div');
        event.append(el('strong',row.titulo));
        if (row.categoria) event.append(el('small',row.categoria));
        li.append(time,event);
        return li;
      });
      const agenda = card('Meu dia',todayAgenda);
      agenda.classList.add('manual-home-agenda');
      agenda.querySelector('h2').replaceChildren(shortcut('Meu dia','agenda'));
      details.append(agenda);
    }
    if (running('habitos')) {
      const habitsToday = habitSummary(habits,records,today,today,zone);
      const scheduled = habitsToday.concluido + habitsToday.nao_concluido + habitsToday.nao_registrado;
      metric('Hábitos','habitos','habitos',scheduled ? habitsToday.concluido + '/' + scheduled + ' concluídos' : 'Sem programação',
        dailyProgress(habitsToday.concluido,scheduled,'Hábitos concluídos hoje'));
    }
    if (running('fitness')) {
      const water = waterProgress(ctx,hydration);
      const fill = el('progress');
      fill.max = water.goal || 1000;
      fill.value = Math.min(water.amount,fill.max);
      fill.setAttribute('aria-label',water.goal ? 'Progresso da meta de água' : 'Volume de água em escala de 1 litro');
      metric('Água',running('habitos') ? 'habitos' : 'fitness','agua',water.label,fill);
    }
    if (running('projetos')) details.append(dailyTile('Prioridades','metas',textualList(priorities,
      'Nenhuma tarefa escolhida para hoje.',row => [row.name,row.deadline].filter(Boolean).join(' · ')),
      ...(pickPriority ? [pickPriority] : []),shortcut('Ver projetos','projetos')));
    if (running('checklists')) details.append(card('Checklists',el('p',checklist ? checklist + ' itens avulsos marcados' : 'Sem itens avulsos marcados hoje'),
      shortcut('Abrir checklists','checklists')));
    if (running('metas')) details.append(card('Progresso',el('p',goals.filter(row => row.state === 'ativa').length + ' metas ativas · ' +
      goals.filter(row => row.state === 'concluida').length + ' concluídas'),shortcut('Ver metas','metas')));
    if (running('lembretes')) details.append(card('Lembretes do dia',el('p',activeReminders.length ? activeReminders.length + ' lembretes para hoje' : 'Sem lembretes pendentes'),shortcut('Abrir lembretes','lembretes')));
    const celebrations = wins.filter(row => !row.arquivado && row.data_conquista === today);
    if (celebrations.length) details.append(card('Conquistas de hoje', textualList(celebrations, '', row => '✦ ' + row.titulo)));
    const captured = list(inbox, 'Nenhuma ideia ou tarefa avulsa capturada.', row => {
      const item = entry(row.name);
      const button = el('button', row.done ? 'Reabrir' : 'Concluir', 'quiet');
      button.onclick = () => run(button, async () => {
        await ctx.planner.save('personalInbox', { done: !row.done }, row.id);
        await ctx.saved('Captura atualizada.');
      });
      const areas = new Map([...ctx.moduleCatalog].filter(([key]) => ctx.enabledModules.includes(key)));
      item.append(el('p',[row.kind === 'ideia' ? 'Ideia' : 'Tarefa',areas.get(row.area)].filter(Boolean).join(' · ')),button);
      if (areas.size) item.append(editForm('Organizar captura',
        select('Área da vida','area',areas,'Sem área') + select('Urgência','urgency',{baixa:'Pode esperar',alta:'Urgente'},'Sem avaliação') +
        select('Importância','importance',{baixa:'Secundária',alta:'Importante'},'Sem avaliação'),
        'Salvar organização',row,async data => {
          await ctx.planner.save('personalInbox',{area:areas.has(data.area) ? data.area : '',
            urgency:data.urgency,importance:data.importance},row.id);
          await ctx.saved('Captura organizada.');
        }));
      return item;
    });
    const thought = el('blockquote',null,'day-thought');
    thought.append(el('p',phrase,'day-phrase'));
    thought.prepend(el('span','Intenção do dia','day-kicker'));
    thought.setAttribute('aria-label','Frase do dia');
    const more = el('details',null,'home-more');
    more.append(el('summary','Ideias e reflexões'),card('Ideias e tarefas capturadas',captured),
      card('Ritual matinal',editRitual('morning','Intenção da manhã')),card('Reflexão noturna',editRitual('night','Reflexão da noite')));
    const assist = shortcut('Conversar com ' + (ctx.personal?.assistant || 'Aurora'),'aurora');
    assist.classList.add('bento-assist');
    assist.prepend(icon('aurora'));
    assist.append(el('small','Organize seu dia por texto ou ditado.'));
    const quickEntry = el('details',null,'dashboard-action');
    quickEntry.append(el('summary','Captura rápida'),aurora(ctx,{quick:true}));
    const dashboard = el('section',null,'bento-dashboard');
    dashboard.setAttribute('aria-label','Visão do dia');
    const agenda = details.querySelector('.manual-home-agenda');
    const extras = el('details',null,'home-more');
    extras.append(el('summary','Prioridades, lembretes e atalhos'),details);
    if (!favorites.length) extras.append(grid);
    dashboard.append(thought,assist);
    if (agenda) dashboard.append(agenda);
    if (metrics.childElementCount) dashboard.append(metrics);
    if (details.childElementCount || grid.childElementCount) dashboard.append(extras);
    if (favorites.length && grid.childElementCount) dashboard.append(grid);
    if (personalShortcut) dashboard.append(personalShortcut);
    dashboard.append(quickEntry,more);
    return dashboard;
  }
  return grid.childElementCount ? grid : el('p', 'Nenhum módulo adicional disponível.', 'muted');
}
