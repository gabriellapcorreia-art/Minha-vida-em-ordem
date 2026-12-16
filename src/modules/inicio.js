import { habitSummary } from '../planner/evolution.js';
import { materializeAgenda } from '../planner/agenda-rules.js';
import { habitReminderOccurs } from '../planner/habit-reminders.js';
import { aurora, executeCommand } from './aurora.js';
import { run } from '../ui.js';
import { area, editor, entry, line } from '../planner/fields.js';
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
    const details = el('div',null,'grid daily-grid');
    const running = ctx.enabledModules.includes.bind(ctx.enabledModules);
    if (running('agenda')) details.append(card('Agenda de hoje',textualList(todayEvents.slice(0,5),
      'Sem compromisso registrado para hoje.',row => (row.dia_inteiro ? 'Dia inteiro' : localDateTime(row.inicio,zone).slice(11)) + ' · ' + row.titulo),
      shortcut('Ver agenda','agenda')));
    if (running('projetos')) details.append(card('Prioridades',textualList(priorities,
      'Nenhuma tarefa com prazo até hoje.',row => row.name + ' · ' + row.deadline),shortcut('Ver projetos','projetos')));
    if (running('habitos')) {
      const habitsToday = habitSummary(habits,records,today,today,zone);
      const scheduled = habitsToday.concluido + habitsToday.nao_concluido + habitsToday.nao_registrado;
      const gauge = el('div',null,'habit-ring');
      gauge.setAttribute('role','progressbar');
      gauge.setAttribute('aria-label','Hábitos concluídos hoje');
      gauge.setAttribute('aria-valuemax',String(scheduled || 1));
      gauge.setAttribute('aria-valuenow',String(habitsToday.concluido));
      gauge.style.setProperty('--progress',Math.round(habitsToday.concluido / (scheduled || 1) * 100) + '%');
      gauge.append(el('span',String(habitsToday.concluido)));

      details.append(card('Hábitos',el('p',scheduled ? habitsToday.concluido + ' de ' + scheduled + ' concluídos' : 'Sem hábitos programados hoje'),
        ...(scheduled ? [gauge,el('p',habitsToday.nao_registrado + ' sem registro · ' + habitsToday.nao_concluido + ' não realizados','muted')] : []),
        shortcut('Ver hábitos','habitos')));
    }
    if (running('fitness')) {
      const todayWater = hydration.filter(row => row.date === today && !row.archived);
      const amount = todayWater.reduce((sum,row) => sum + row.volume,0);
      const glass = el('div',null,'water-glass');
      glass.setAttribute('aria-hidden','true');
      const band = el('span');
      band.style.setProperty('--water-level',Math.min(todayWater.length,8) * 12.5 + '%');
      glass.append(band);
      const addWater = editor(line('Quantidade de água (ml)','volume','number','required min="1" max="10000" step="1"'),
        'Registrar água',{volume:250},async data => {
          const notice = await executeCommand(ctx,'registrar hidratação ' + data.volume + ' ml');
          await ctx.saved(notice);
        });
      addWater.classList.add('water-entry');
      const presets = el('div',null,'water-shortcuts');
      for (const value of (ctx.personal?.waterShortcuts ?? []).slice(0,3)) {
        if (!Number.isInteger(value) || value < 1 || value > 10000) continue;
        const button = el('button','+' + value + ' ml','quiet');
        button.type = 'button';
        button.onclick = () => {
          if (addWater.querySelector('button').disabled) return;
          addWater.elements.volume.value = value;
          addWater.requestSubmit();
        };
        presets.append(button);
      }
      details.append(card('Hidratação',glass,el('p',amount ? amount + ' ml registrados hoje' : 'Sem registro hoje'),
        ...(presets.childElementCount ? [presets] : []),addWater,shortcut('Ver hidratação','fitness')));

    }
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
      item.append(el('p', row.kind === 'ideia' ? 'Ideia' : 'Tarefa'), button);
      return item;
    });
    const thought = el('blockquote',phrase,'day-thought');
    thought.prepend(el('span','Intenção do dia','day-kicker'));
    thought.setAttribute('aria-label','Frase do dia');
    const more = el('details',null,'home-more');
    more.append(el('summary','Ideias e reflexões'),card('Ideias e tarefas capturadas',captured),
      card('Ritual matinal',editRitual('morning','Intenção da manhã')),card('Reflexão noturna',editRitual('night','Reflexão da noite')));
    return [thought,aurora(ctx,{quick:true}),details,grid,more];
  }
  return grid.childElementCount ? grid : el('p', 'Nenhum módulo adicional disponível.', 'muted');
}
