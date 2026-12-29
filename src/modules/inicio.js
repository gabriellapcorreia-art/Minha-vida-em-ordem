import { januaryTasks } from '../planner/january-integration.js';
import { plannedFitness } from '../planner/agenda-fitness.js';
import { agendaPresentation } from '../planner/agenda-presentation.js';
import { habitScheduled } from '../planner/habit-schedule.js';
import { ritualDay } from '../planner/ritual-day.js';
import { chooseRoutine, routineState } from '../planner/routine-versions.js';
import { habitSummary } from '../planner/evolution.js';
import { categoryColor } from './agenda-overview.js';
import { materializeAgenda } from '../planner/agenda-rules.js';
import { habitReminderOccurs } from '../planner/habit-reminders.js';
import { aurora } from './aurora.js';
import { dailyProgress, waterGlass, waterProgress } from './daily-widgets.js';
import { icon } from '../icons.js';
import { run } from '../ui.js';
import { area, editForm, editor, entry, options, select } from '../planner/fields.js';
import { agendaReminder, reminderPending, seriesReminderOccurrences } from '../planner/reminder-rules.js';
import { countText, dayInZone, localDateTime } from '../domain.js';
import { el, card, list } from '../ui.js';

export async function home(ctx) {
  const { store:db, today:realDay, date:today = realDay, zone, planner } = ctx;
  const read = (module, table) => ctx.enabledModules.includes(module) ? db.list(table) : [];
  const collections = planner && Promise.all([
    planner.list('tasks'), planner.list('goals'), planner.list('hidratacao'), read('conquistas','conquistas'),
    planner.list('rituais'), planner.list('reminders'), planner.list('checklistItems'), planner.list('checklistMarks'),
    planner.list('tratamentos'), planner.list('atendimentos'), planner.list('personalInbox'),
    planner.list('reminderMarks'), planner.list('checklists'),
    ctx.enabledModules.includes('saude') && ctx.profile?.preferencias?.bowelShortcut == null
      ? planner.list('experience') : [],
  ]);
  const [{items:events},habits,purchases,records,planning,fitness] = await Promise.all([
    materializeAgenda(ctx,{from:today,snapshot:true,projectOnly:today > realDay}), read('habitos','habitos'), read('compras','compras'),
    read('habitos','habitos_registros'), collections,plannedFitness(ctx),
  ]);
  const todayEvents = [...events,...fitness].map(agendaPresentation).filter(row => dayInZone(new Date(row.inicio), zone) === today && row.status !== 'cancelado' && !row.arquivado).sort((left,right) => Date.parse(left.inicio) - Date.parse(right.inicio));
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
      if (label) {
        const link = shortcut(label,route);
        link.prepend(icon(route));
        grid.append(link);
      }
    }
  }
  for (const [label, detail, route] of summaries) {
    if (favorites.length || !ctx.enabledModules.includes(route)) continue;
    const link = shortcut(label,route);
    link.append(el('small',detail));
    grid.append(link);
  }
  if (planning) {
    const [tasks,goals,hydration,wins,rituals,reminders,lists,marks,treatments,encounters,inbox,
      reminderMarks,checklistLists,experience] = planning;
    let personalShortcut;
    if (ctx.enabledModules.includes('saude') &&
        (ctx.profile?.preferencias?.bowelShortcut ?? experience[0]?.bowelShortcut)) {
      personalShortcut = shortcut('Abrir registro pessoal','saude');
    }
    const lines = [
      'Comece pelo que importa para você hoje.',
      'Um passo de cada vez também é progresso.',
      'Organize o dia deixando espaço para descansar.',
      'Torne-se a mulher que você prometeu ser.',
    ];
    const now = ritualDay(rituals,today);
    const phrase = now?.morning || lines[Math.floor(Date.parse(today + 'T00:00Z') / 86400000) % lines.length];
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
    const priorities = now?.priorityTasks ? dailyPicks : [...new Set([...suggested,...januaryTasks(openTasks,null,today)])].slice(0,3);
    const pickPriority = choices.size ? editForm('Escolher prioridades de hoje',
      [1,2,3].map(index => select('Prioridade ' + index,'priority' + index,choices,'Sem prioridade')).join(''),
      'Guardar prioridades',Object.fromEntries([1,2,3].map((index,offset) => ['priority' + index,now?.priorityTasks?.[offset]])),
      async data => {
        const selected = [...new Set([data.priority1,data.priority2,data.priority3].filter(id => choices.has(id)))];
        await ctx.planner.saveDay(today,{priorityTasks:selected});
        await ctx.saved('Prioridades guardadas.');
      }) : null;
    const manual = new Set(lists.filter(row => row.kind === 'manual' && !row.archived && checklistLists.some(list => list.id === row.list && !list.archived)).map(row => row.id));
    const checklistDue = lists.filter(row => manual.has(row.id) && row.due === today);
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
    const day = el('section',null,'home-day');
    day.append(el('h2','Meu dia','home-section-title'));
    if (running('agenda')) {
      const todayAgenda = list(todayEvents.slice(0,3),'Sem compromisso registrado para hoje.',row => {
        const li = el('li',null,'agenda-preview-row');
        li.style.setProperty('--category-color',categoryColor(row.categoria,ctx.personal?.agendaColors));
        const time = el('time',row.dia_inteiro ? 'Dia inteiro' : localDateTime(row.inicio,zone).slice(11));
        time.dateTime = row.inicio;
        const event = el('div');
        event.append(el('strong',row.titulo));
        if (row.categoria) event.append(el('small',row.categoria));
        li.append(time,event);
        return li;
      });
      const agenda = el('div',null,'manual-home-agenda');
      const caption = el('header',null,'home-day-caption');
      caption.append(el('h3','Agenda'),shortcut('Ver agenda','agenda'));
      agenda.append(caption,todayAgenda);
      if (todayEvents.length > 3) agenda.append(shortcut('Ver mais ' + (todayEvents.length - 3) + ' na Agenda','agenda'));
      day.append(agenda);
    }
    if (running('habitos')) {
      const routine = chooseRoutine(rituals,today,today);
      const applicable = habits.filter(row => habitScheduled(row,today,zone) && routineState(routine,'habit:' + row.id) === 'previsto');
      const habitsToday = habitSummary(habits,records,today,today,zone,{rows:rituals,today});
      const scheduled = habitsToday.concluido + habitsToday.nao_concluido + habitsToday.nao_registrado;
      metric('Hábitos','habitos','habitos',scheduled ? habitsToday.concluido + '/' + scheduled + (scheduled === 1 ? ' concluído' : ' concluídos') : 'Sem programação',
        dailyProgress(habitsToday.concluido,scheduled,'Hábitos concluídos hoje'));
      const pending = applicable.filter(row => !completed.has(row.id)).slice(0,5);
      if (pending.length) {
        const caption = el('header',null,'home-day-caption');
        caption.append(el('h3','Hábitos de hoje'),shortcut('Ver rituais','habitos'));
        day.append(caption,list(pending,'',row => {
          const item = el('li',row.nome);
          if (today === realDay) {
            const complete = el('button','Concluir','quiet');
            complete.type = 'button';
            complete.setAttribute('aria-label','Concluir ' + row.nome);
            complete.onclick = () => run(complete,async () => {
              await db.record(row.id,realDay,'concluido');
              await ctx.saved('Hábito concluído.');
            });
            item.append(complete);
          }
          return item;
        },'home-priority-list'));
      }
    }
    if (running('fitness')) {
      const water = waterProgress(ctx,hydration,today);
      metric('Água',running('habitos') ? 'habitos' : 'fitness','agua',water.label,waterGlass(water.amount,water.goal));
    }
    if (running('projetos')) {
      const focus = el('div',null,'home-priorities');
      const caption = el('header',null,'home-day-caption');
      caption.append(el('h3','Prioridades'),shortcut('Ver projetos','projetos'));
      const prioritiesList = list(priorities,'Escolha o que merece sua atenção hoje.',row => {
        const node = el('li');
        node.append(icon('metas'),el('span',row.name));
        return node;
      },'home-priority-list');
      focus.append(caption,prioritiesList,...(pickPriority ? [pickPriority] : []));
      day.append(focus);
    }
    const checklistLink = running('checklists') ? shortcut('Checklists','checklists') : null;
    if (checklistLink) {
      checklistLink.prepend(icon('checklists'));
      checklistLink.append(el('small',checklist ? countText(checklist,'item marcado','itens marcados') : 'Veja seus próximos itens'));
    }
    if (checklistLink && checklistDue.length) {
      const caption = el('header',null,'home-day-caption');
      caption.append(el('h3','Checklist de hoje'),shortcut('Abrir checklists','checklists'));
      day.append(caption,list(checklistDue.slice(0,5),'',row => {
        const complete = marks.some(mark => mark.date === today && mark.item === row.id && mark.done);
        return el('li',row.name + (complete ? ' · Concluído' : ' · Pendente'));
      },'home-priority-list'));
    }
    if (running('metas')) details.append(card('Metas',el('p',goals.filter(row => row.state === 'ativa').length + ' metas ativas · ' +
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
    const assist = el('a',null,'home-shortcut bento-assist');
    assist.href = '#aurora';
    const assistantMark = el('span',null,'home-assistant-mark');
    assistantMark.append(icon('aurora'));
    const assistantLabel = el('span',null,'home-assistant-label');
    assistantLabel.append(el('strong','Conversar com ' + (ctx.personal?.assistant || 'Aurora')),
      el('small','Planeje o dia ou faça um registro.'));
    assist.append(assistantMark,assistantLabel,icon('proximo'));
    const quickEntry = el('details',null,'dashboard-action');
    const quickLabel = el('summary','Captura rápida');
    quickLabel.prepend(icon('adicionar'));
    quickEntry.append(quickLabel,aurora(ctx,{quick:true}));
    const dashboard = el('section',null,'bento-dashboard premium-home');
    dashboard.setAttribute('aria-label','Visão do dia');
    const extras = el('details',null,'home-more');
    extras.append(el('summary','Mais do meu dia'),details);
    if (!favorites.length && grid.childElementCount) extras.append(grid);
    const actions = el('div',null,'home-action-row');
    if (checklistLink) actions.append(checklistLink);
    if (personalShortcut) actions.append(personalShortcut);
    dashboard.append(thought,assist);
    if (today > realDay) dashboard.prepend(el('p','Planejamento de uma data futura','muted'));
    if (day.childElementCount > 1) dashboard.append(day);
    if (metrics.childElementCount) dashboard.append(metrics);
    dashboard.append(quickEntry);
    if (actions.childElementCount) dashboard.append(actions);
    if (favorites.length && grid.childElementCount) dashboard.append(grid);
    if (details.childElementCount || !favorites.length && grid.childElementCount) dashboard.append(extras);
    dashboard.append(more);
    return dashboard;
  }
  return grid.childElementCount ? grid : el('p', 'Nenhum módulo adicional disponível.', 'muted');
}
