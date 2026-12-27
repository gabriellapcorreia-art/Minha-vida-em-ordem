import { ritualDay } from './ritual-day.js';
import { projectedAgenda } from './agenda-rules.js';
import { evaluationsView } from './evaluation-results-view.js';
import { externalEventsView } from './external-events-view.js';
import { reviewActionsView } from './review-actions-view.js';
import { conditionalDeadline } from './deadline-options.js';
import { chooseRoutine, routineState } from './routine-versions.js';
import { edit, periodSwitch } from '../ui.js';
import { icon } from '../icons.js';
import { jarIllustration } from '../modules/conquistas.js';
import { habitScheduled } from './habit-schedule.js';
import { countText, dayInZone, nextDay } from '../domain.js';
import { localDay, statTiles } from '../life/highlights.js';
import { goalProgress } from './rules.js';
import { area, card, editForm, list, el, entry, fromStore } from './fields.js';

export function periodStart(today, period) {
  if (period === 'dia') return today;
  if (period === 'trimestre') {
    const month = Math.floor((Number(today.slice(5,7)) - 1) / 3) * 3 + 1;
    return today.slice(0, 4) + '-' + String(month).padStart(2, '0') + '-01';
  }
  if (period === 'ano') return today.slice(0, 4) + '-01-01';
  if (period === 'mes') return today.slice(0, 7) + '-01';
  const date = new Date(today + 'T00:00Z');
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

export function weeklyReviewWindow(today) {
  const start = periodStart(today,'semana');
  const after = days => new Date(Date.parse(start) + days * 86400000).toISOString().slice(0,10);
  return {start,end:today,complete:today === after(6),nextStart:after(7),nextEnd:after(13)};
}

export function previousComparable(today, period) {
  const start = periodStart(today, period);
  const step = 86400000;
  const end = new Date(Date.parse(start) - step).toISOString().slice(0, 10);
  const previous = periodStart(end, period);
  const adjusted = new Date(Math.min(Date.parse(end), Date.parse(previous) + Date.parse(today) - Date.parse(start))).toISOString().slice(0, 10);
  return { start: previous, end: adjusted };
}

export function habitSummary(habits, records, start, end, zone, routine) {
  const counts = { concluido: 0, nao_concluido: 0, nao_programado: 0, nao_registrado: 0 };
  if (routine) counts.dispensado = 0;
  const days = new Map();
  const dates = [];
  for (let day = start; day <= end; day = nextDay(day)) dates.push(day);
  const statuses = new Map(records.map(row => [row.habito_id + ':' + row.data, row.status]));
  for (const habit of habits) {
    const inception = habit.created_at ? dayInZone(new Date(habit.created_at), zone) : start;
    for (const day of dates) {
      const state = statuses.get(habit.id + ':' + day);
      if (Object.hasOwn(counts, state)) counts[state]++;
      else if (day >= inception && habit.ativo !== false) {
        if (habitScheduled(habit, day, zone, inception)) {
          if (routine && !days.has(day)) days.set(day,chooseRoutine(routine.rows,day,routine.today));
          if (routine && routineState(days.get(day),'habit:' + habit.id,state) === 'dispensado') counts.dispensado++;
          else counts.nao_registrado++;
        }
        else counts.nao_programado++;
      }
    }
  }
  return counts;
}

export function productivitySummary({ goals, logs, projects, tasks, history }, start, end) {
  const within = day => Boolean(day && day >= start && day <= end);
  const completed = (rows, entity) => {
    const markers = history.filter(row => row.action === 'productivity_state' && row.entity === entity && row.transition === 'concluir');
    const tracked = new Set(markers.map(row => row.target));
    return new Set([
      ...markers.filter(row => within(row.effective)).map(row => row.target),
      ...rows.filter(row => !tracked.has(row.id) && within(row.completedDay)).map(row => row.id),
    ]).size;
  };
  const superseded = new Set(logs.map(row => row.correctionOf).filter(Boolean));
  return {
    achieved: completed(goals, 'meta'),
    progress: logs.filter(row => within(row.date) && !superseded.has(row.id)).length,
    projects: completed(projects, 'projeto'),
    tasks: completed(tasks, 'tarefa'),
    overdue: tasks.filter(row => row.deadline && row.deadline < end && ['aberta','em_andamento'].includes(row.state)).length,
  };
}

export function evolutionComparison(data, today, period) {
  const range = { start: periodStart(today, period), end: today };
  const prior = previousComparable(today, period);
  const collect = ({ start, end }) => {
    const within = day => Boolean(day && day >= start && day <= end);
    const productivity = productivitySummary(data, start, end);
    const sessions = data.sessions.filter(row => within(row.day));
    const studied = new Set(sessions.map(row => row.day));
    const missed = new Set(data.history.filter(row => row.action === 'study_day_missed' &&
      within(row.effective) && !studied.has(row.effective)).map(row => row.effective));
    const books = data.books.filter(row => row.kind === 'livro' && row.state === 'concluido' && within(row.finished));
    const wins = data.wins.filter(row => !row.arquivado && within(row.data_conquista));
    const career = data.career.filter(row => within(row.date));
    const training = (data.workouts ?? []).filter(row => within(row.date));
    return { ...productivity, training:training.length, trainingDays:new Set(training.filter(row => row.status === 'realizado').map(row => row.date)).size, minutes:sessions.reduce((sum,row) => sum + row.minutes,0), sessions:sessions.length,
      missed:missed.size, books:books.length, wins:wins.length, career:career.length };
  };
  return { range, prior, current:collect(range), previous:collect(prior) };
}

export function comparisonLines(report, enabled) {
  const { previous } = report;
  const count = (number,singular,plural) => number + ' ' + (number === 1 ? singular : plural);
  const observed = [
    ['metas','Metas',count(previous.achieved,'concluída','concluídas') + ', ' + count(previous.progress,'registro de progresso','registros de progresso'),previous.achieved + previous.progress],
    ['projetos','Projetos',count(previous.projects,'concluído','concluídos') + ', ' + count(previous.tasks,'tarefa concluída','tarefas concluídas'),previous.projects + previous.tasks],
    ['estudos','Estudos',previous.minutes + ' min, ' + count(previous.missed,'dia sem estudo informado','dias sem estudo informados'),previous.sessions + previous.missed],
    ['estudos','Carreira',count(previous.career,'registro','registros'),previous.career],
    ['biblioteca','Biblioteca',count(previous.books,'livro concluído','livros concluídos'),previous.books],
    ['fitness','Atividade Física',count(previous.trainingDays,'dia com treino realizado','dias com treino realizado'),previous.training],
    ['conquistas','Conquistas',count(previous.wins,'conquista','conquistas'),previous.wins],
  ].filter(([route]) => enabled.includes(route));
  return observed.map(([,label,summary,evidence]) => label + ' no período anterior: ' +
    (evidence ? summary : 'sem registros para comparação'));
}

export function weeklyStudyTotals(sessions, start, end) {
  const minutes = new Map();
  for (const row of sessions) {
    if (!row.day || row.day < start || row.day > end) continue;
    const week = periodStart(row.day, 'semana');
    minutes.set(week, (minutes.get(week) ?? 0) + row.minutes);
  }
  return [...minutes].sort(([a], [b]) => a.localeCompare(b));
}

export async function evolution(ctx) {
  const { planner, today, zone } = ctx;
  const areas = [
    ['Saúde', 'saude', ['atendimentos', 'tratamentos', 'sintomas']],
    ['Espiritualidade', 'espiritualidade', ['espiritual']],
    ['Vida social', 'social', ['social']],
    ['Viagens e experiências', 'viagens', ['roteiros']],
    ['Lista de desejos', 'desejos', ['desejos']],
    ['Filhos', 'filhos', ['familia']],
    ['Central financeira', 'financeiro', ['movimentacoes']],
  ].filter(([, route]) => ctx.enabledModules.includes(route));
  const [habits, records, wins, goals, tasks, logs, sessions, workouts, hydration, diary, care, home, books, projects, history, career, agenda, rituals, bundles, agendaRules] = await Promise.all([
    fromStore(ctx, 'habitos', 'habitos'), fromStore(ctx, 'habitos_registros', 'habitos'), fromStore(ctx, 'conquistas', 'conquistas'),
    planner.list('goals'), planner.list('tasks'), planner.list('progress'), planner.list('sessions'), ctx.enabledModules.includes('fitness') ? planner.list('treinos') : undefined,
    planner.list('hidratacao'), planner.list('diario'), planner.list('cuidados'), planner.list('tarefasdomesticas'), ctx.enabledModules.includes('biblioteca') ? planner.list('books') : [],
    planner.list('projects'), planner.list('auroraHistory'), ctx.enabledModules.includes('estudos') ? planner.list('careerRecords') : [], fromStore(ctx,'agenda','agenda'), planner.list('rituais'),
    Promise.all(areas.map(async ([name, , kinds]) => [name,(await Promise.all(kinds.map(kind => planner.list(kind)))).flat()])),
    ctx.enabledModules.includes('agenda') ? planner.list('agendaRules') : [],
  ]);
  const summaries = el('div', null, 'grid');
  const activeAgenda = agenda.filter(row => row.inicio && !row.arquivado && row.status !== 'cancelado');
  const week = weeklyReviewWindow(today);
  let agendaProjection;
  let selectedPeriod = 'semana';
  const reviewActions = reviewActionsView(ctx,projects,tasks,() => selectedPeriod + ' · ' + periodStart(today,selectedPeriod));
  const externalEvents = externalEventsView(ctx,rituals,[...goals,...projects]);
  const planning = el('div',null,'evolution-planning');
  planning.append(reviewActions,externalEvents);
  const evaluationCard = evaluationsView(ctx,rituals,goals,projects);
  if (evaluationCard) planning.append(evaluationCard);
  function draw(period) {
    selectedPeriod = period;
    const start = periodStart(today, period);
    const within = day => day && day >= start && day <= today;
    const report = evolutionComparison({ goals,logs,projects,tasks,history,sessions,books,wins,career,workouts },today,period);
    const prior = report.prior;
    const comparison = (name, current, previous, unit, plural = unit) => {
      const max = Math.max(1, current, previous);
      const metrics = [['Período atual', current], ['Período anterior comparável', previous]].map(([label, value]) => {
        const node = el('div');
        const bar = el('meter');
        bar.max = max;
        bar.value = value;
        bar.setAttribute('aria-label', name + ' · ' + label);
        node.append(el('p', label + ' · ' + countText(value,unit,plural)), bar);
        return node;
      });
      return card(name, ...metrics);
    };
    const habit = habitSummary(habits, records, start, today, zone,{rows:rituals,today});
    const study = sessions.filter(row => within(row.day));
    const weekly = weeklyStudyTotals(study, start, today);
    const weeklyMax = weekly.reduce((max, [, minutes]) => Math.max(max, minutes), 1);
    const studySeries = list(weekly, 'Sem sessões registradas no período.', ([week, minutes]) => {
      const li = entry('Semana de ' + localDay(week));
      const bar = el('meter');
      bar.max = weeklyMax;
      bar.value = minutes;
      bar.setAttribute('aria-label', 'Minutos registrados na semana de ' + localDay(week));
      li.append(el('p', minutes + ' min'), bar);
      return li;
    });
    const productivity = report.current;
    const grat = wins.filter(row => !row.arquivado && within(row.data_conquista));
    const goalList = list(goals.filter(row => row.state !== 'arquivada'), 'Sem metas cadastradas.', row => {
      const li = entry(row.name);
      const { value, target, unit } = goalProgress(row, { logs, tasks, records, habits, workouts, today });
      li.append(el('p', value === null ? 'Ative Fitness para acompanhar' : target ? value + ' de ' + target + ' ' + unit : 'Sem indicador registrado.'));
      return li;
    });
    const emptyAreas = [];
    const metric = (name, rows, count) => {
      if (!rows.length) {
        emptyAreas.push(name);
        return [];
      }
      const node = card(name,el('p',count(rows)));
      node.classList.add('evolution-metric');
      return [node];
    };
    const trajectory = [];
    const featured = [];
    if (ctx.enabledModules.includes('habitos')) {
      const recorded = habit.concluido + habit.nao_concluido + habit.nao_registrado;
      const progress = el('progress');
      progress.max = recorded || 1;
      progress.value = habit.concluido;
      progress.setAttribute('aria-label','Hábitos realizados no período');
      if (recorded) trajectory.push(el('p',Math.round(100 * habit.concluido / recorded) + '%','journey-value'));
      trajectory.push(el('p',recorded ? habit.concluido + ' de ' + recorded + ' ocorrências acompanhadas marcadas como realizadas' :
        'Ainda não há ocorrências de hábitos neste período.'),...(recorded ? [progress] : []));
      if (recorded && period !== 'dia') {
        const graph = el('ol',null,'constancy-chart');
        const grouping = period === 'mes' ? 'semanas' : period === 'semana' ? 'dias' : 'meses';
        graph.setAttribute('aria-label','Constância por ' + grouping);
        const monthLabel = new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'});
        const shortLabel = value => value.slice(-2);
        for (let first = start; first <= today;) {
          const date = new Date(first + 'T12:00Z');
          if (grouping === 'semanas') date.setUTCDate(date.getUTCDate() + 6 - (date.getUTCDay() + 6) % 7);
          if (grouping === 'meses') date.setUTCMonth(date.getUTCMonth() + 1,0);
          const last = [date.toISOString().slice(0,10),today].sort()[0];
          const bucket = habitSummary(habits,records,first,last,zone,{rows:rituals,today});
          const scheduled = bucket.concluido + bucket.nao_concluido + bucket.nao_registrado;
          const item = el('li',null,'constancy-column');
          const rail = el('span',null,'constancy-rail');
          const bar = el('span');
          bar.style.setProperty('--bar-height',(scheduled ? 100 * bucket.concluido / scheduled : 0) + '%');
          rail.append(bar);
          const range = first === last ? localDay(first) : localDay(first) + ' a ' + localDay(last);
          const label = grouping === 'meses' ? monthLabel.format(date).replace('.','') :
            grouping === 'semanas' && first !== last ? shortLabel(first) + '–' + shortLabel(last) : shortLabel(first);
          item.setAttribute('aria-label',range + ': ' + (scheduled ? bucket.concluido + ' de ' + scheduled + ' realizados' : 'sem hábitos programados'));
          item.append(rail,el('span',label));
          graph.append(item);
          first = nextDay(last);
        }
        trajectory.push(graph);
      }
    }
    if (ctx.enabledModules.includes('conquistas')) {
      const link = el('a','Abrir meu Pote das Conquistas','home-shortcut');
      link.href = '#conquistas';
      const add = el('a','Nova conquista','button-link');
      add.href = '#conquistas/nova';
      const actions = el('div',null,'evolution-pot-actions');
      actions.append(link,add);
      const pot = card('Pote das Conquistas',jarIllustration(grat),
        el('p',grat.length === 1 ? '1 conquista no período' : grat.length ? grat.length + ' conquistas no período' : 'Um espaço para guardar o que merece ser lembrado.'),
        actions);
      pot.classList.add('achievement-feature','evolution-pot');
      link.prepend(icon('conquista'));
      featured.push(pot);
    }
    const highlights = card('Minha constância',...trajectory);
    highlights.classList.add('goal-journey','goal-journey-editorial');
    const weekReview = [];
    if (period === 'semana') {
      const {nextStart:upcomingStart,nextEnd:upcomingEnd} = week;
      const dateOf = row => dayInZone(new Date(row.inicio),zone);
      const inNextWeek = date => date >= upcomingStart && date <= upcomingEnd;
      const currentEvents = activeAgenda.filter(row => within(dateOf(row)));
      const wallet = bundles.find(([name]) => name === 'Central financeira')?.[1] ?? [];
      const movements = wallet.filter(row => !row.archived && row.status === 'realizado' && within(row.date));
      const tabs = [
        ...(ctx.enabledModules.includes('conquistas') ? [['Conquistas',grat.length]] : []),
        ...(ctx.enabledModules.includes('habitos') ? [['Hábitos realizados',habit.concluido]] : []),
        ...(ctx.enabledModules.includes('agenda') ? [
          ['Compromissos concluídos',currentEvents.filter(row => row.status === 'concluido').length],
          ['Compromissos sem conclusão',currentEvents.filter(row => row.status === 'agendado').length],
        ] : []),
        ...(ctx.enabledModules.includes('estudos') ? [['Estudo registrado',productivity.minutes + ' min']] : []),
        ...(ctx.enabledModules.includes('biblioteca') ? [['Livros concluídos',productivity.books]] : []),
        ...(ctx.enabledModules.includes('metas') ? [['Metas concluídas',productivity.achieved]] : []),
        ...(ctx.enabledModules.includes('projetos') ? [['Tarefas concluídas',productivity.tasks]] : []),
        ...(ctx.enabledModules.includes('financeiro') ? [['Movimentações realizadas',movements.length]] : []),
        ...(ctx.enabledModules.includes('beleza') ? [['Cuidados realizados',care.filter(row => !row.archived && within(row.date) && row.status === 'realizado').length]] : []),
        ...(workouts ? [['Dias com treino',productivity.trainingDays]] : []),
      ];
      const overview = card('Minha revisão semanal',el('p',(week.complete ? 'Semana completa · ' : 'Semana em andamento · ') +
        localDay(week.start) + ' a ' + localDay(week.end),'weekly-period-caption'),
        ...(tabs.length ? [edit('Ver indicadores por área',statTiles(tabs))] : []),
        ...(ctx.enabledModules.includes('habitos') ? [el('p',habit.nao_concluido + ' não realizados · ' +
          habit.nao_programado + ' não programados · ' + habit.nao_registrado + ' sem registro' +
          (habit.dispensado ? ' · ' + habit.dispensado + ' dispensados pela rotina' : ''),'muted')] : []));
      const highlights = el('ul',null,'weekly-highlights');
      const highlight = (symbol,label,detail) => {
        const item = el('li');
        item.append(icon(symbol),el('div'));
        item.lastElementChild.append(el('strong',label),el('small',detail));
        highlights.append(item);
      };
      if (ctx.enabledModules.includes('conquistas')) {
        const recordedWins = [...grat].sort((a,b) => b.data_conquista.localeCompare(a.data_conquista));
        const recent = recordedWins[0];
        highlight('conquista',recent?.titulo ?? 'Conquistas',recent ? localDay(recent.data_conquista) + ' · No seu pote' : 'Sem conquista registrada na semana');
      }
      if (ctx.enabledModules.includes('habitos')) highlight('habitos','Hábitos realizados',
        countText(habit.concluido,'realizado','realizados') + ' na semana');
      if (ctx.enabledModules.includes('estudos') && productivity.sessions) highlight('estudos','Tempo dedicado aos estudos',productivity.minutes + ' min registrados');
      if (highlights.childElementCount) overview.insertBefore(highlights,overview.querySelector('details') ?? null);
      const reflection = ritualDay(rituals,start)?.weeklyReflection;
      overview.append(editForm('Minha reflexão da semana',area('O que quero lembrar?','reflection') +
        area('O que quero priorizar na próxima semana?','next'),'Guardar reflexão',reflection ?? {},async data => {
          await planner.saveDay(start,{weeklyReflection:{reflection:data.reflection.trim().slice(0,2000),
            next:data.next.trim().slice(0,2000)}});
          await ctx.saved('Reflexão guardada.');
        }));
      overview.classList.add('weekly-review');
      const nextStatus = el('p', null, 'muted');
      nextStatus.setAttribute('role','status');
      const next = card('Na próxima semana',el('p',localDay(upcomingStart) + ' a ' + localDay(upcomingEnd),'muted'));
      const nextContent = el('div');
      const detail = edit('Ver compromissos e prazos',nextContent);
      nextContent.append(nextStatus);
      let loaded = false;
      detail.addEventListener('toggle', async () => {
        if (!detail.open || loaded) return;
        nextStatus.textContent = 'Buscando a programação…';
        try {
          agendaProjection ??= ctx.enabledModules.includes('agenda')
            ? projectedAgenda(agendaRules,agenda,upcomingStart,upcomingEnd)
            : Promise.resolve([]);
          const upcomingAgenda = (await agendaProjection)
            .filter(row => row.inicio && !row.arquivado && row.status !== 'cancelado');
          const priorities = [
            ...upcomingAgenda.filter(row => row.status !== 'concluido' && inNextWeek(dateOf(row)))
              .map(row => ({title:row.titulo,day:dateOf(row),type:'Agenda',route:'agenda',id:row.id})),
            ...(ctx.enabledModules.includes('projetos') ? tasks.filter(row => ['aberta','em_andamento'].includes(row.state) && inNextWeek(row.deadline))
              .filter(row => !upcomingAgenda.some(event => event.id === row.id && inNextWeek(dateOf(event))))
              .map(row => ({title:row.name,day:row.deadline,type:'Tarefa',route:'projetos'})) : []),
            ...(ctx.enabledModules.includes('metas') ? goals.filter(row => row.state === 'ativa')
              .map(row => ({title:row.name,day:conditionalDeadline(row,tasks,rituals).date,type:'Meta',route:'metas'})).filter(row => inNextWeek(row.day)) : []),
            ...(ctx.enabledModules.includes('projetos') ? projects.filter(row => row.state === 'em_andamento' && row.deadlineKind === 'condicional')
              .map(row => ({title:row.name,day:conditionalDeadline(row,tasks,rituals).date,type:'Projeto',route:'projetos'})).filter(row => inNextWeek(row.day)) : []),
          ].sort((a,b) => a.day.localeCompare(b.day));
          nextContent.replaceChildren(
            list(priorities.slice(0,5),'Ainda não há compromissos ou prazos registrados para a próxima semana.',row => {
              const item = entry();
              const link = el('a',row.title);
              link.href = '#' + row.route;
              item.append(link,el('small',localDay(row.day) + ' · ' + row.type));
              return item;
            },'entries life-compact-timeline'),
            ...(priorities.length > 5 ? [el('small','Mais ' + (priorities.length - 5) + ' na Agenda, em Metas ou Projetos.')] : []));
          loaded = true;
        } catch {
          agendaProjection = undefined;
          nextStatus.textContent = 'Não foi possível carregar. Feche e abra esta seção para tentar novamente.';
        }
      });
      next.append(detail);
      next.classList.add('weekly-review');
      weekReview.push(overview,next);
    }
    const details = el('div',null,'evolution-detail-rows');
    details.append(
      card('Período anterior comparável', el('p', localDay(prior.start) + ' a ' + localDay(prior.end)),
        ...comparisonLines(report,ctx.enabledModules).map(line => el('p',line))),
      ...(ctx.enabledModules.includes('estudos') ? [card('Carreira e estudos no período',
        el('p', countText(productivity.career,'registro de carreira','registros de carreira') + ' · ' + countText(productivity.missed,'dia informado sem estudo','dias informados sem estudo')))] : []),
      ...metric('Estudos', study, rows => rows.reduce((n, row) => n + row.minutes, 0) + ' min em ' + countText(rows.length,'sessão','sessões')),
      ...(ctx.enabledModules.includes('estudos') ? [comparison('Comparação de estudos',
        report.current.minutes, report.previous.minutes, 'min'),
        ...(period === 'mes' ? [card('Estudos por semana', studySeries)] : [])] : []),
      ...(ctx.enabledModules.includes('biblioteca') ? [comparison('Comparação de leitura',
        report.current.books, report.previous.books, 'livro concluído','livros concluídos')] : []),
      ...metric('Conquistas', grat, rows => countText(rows.length,'conquista registrada','conquistas registradas')),
      ...(ctx.enabledModules.includes('conquistas') ? [comparison('Comparação de conquistas', grat.length,
        report.previous.wins, 'conquista','conquistas')] : []),
      card('Metas · posição atual', goalList),
      ...(ctx.enabledModules.includes('metas') ? [card('Metas no período',
        el('p', countText(productivity.achieved,'meta concluída','metas concluídas') + ' · ' + countText(productivity.progress,'lançamento de progresso','lançamentos de progresso')))] : []),
      ...(ctx.enabledModules.includes('projetos') ? [card('Projetos no período',
        el('p', countText(productivity.projects,'projeto concluído','projetos concluídos') + ' · ' + countText(productivity.tasks,'tarefa concluída','tarefas concluídas')),
        ...(productivity.overdue ? [el('p', countText(productivity.overdue,'tarefa em atraso','tarefas em atraso') + '. Revise prioridades e dependências antes de reagendar.')] : []))] : []),
      ...(workouts ? metric('Atividade Física', workouts.filter(row => within(row.date)), rows =>
        countText(report.current.trainingDays,'dia com treino realizado','dias com treino realizado') + ' · ' +
        countText(rows.filter(row => row.status === 'previsto').length,'planejado','planejados') + ' · ' +
        countText(rows.filter(row => row.status === 'cancelado').length,'cancelado','cancelados')) : []),
      ...metric('Hidratação', hydration.filter(row => !row.archived && within(row.date)), rows => rows.reduce((n, row) => n + row.volume, 0) + ' ml registrados'),
      ...metric('Desenvolvimento pessoal', diary.filter(row => !row.archived && within(row.date)), rows => countText(rows.length,'registro','registros')),
      ...metric('Autocuidado', care.filter(row => within(row.date)), rows => countText(rows.filter(row => row.status === 'realizado').length,'realizado','realizados') + ' de ' + countText(rows.length,'registro','registros')),
      ...metric('Casa', home.filter(row => within(row.date)), rows => countText(rows.filter(row => row.status === 'realizado').length,'realizado','realizados') + ' de ' + countText(rows.length,'registro','registros')),
      ...bundles.flatMap(([name, rows]) => metric(name, rows.filter(row => within(row.date || row.due)), values => countText(values.length,'registro','registros'))),
    );
    if (ctx.enabledModules.includes('habitos')) {
      details.prepend(el('p',habit.nao_concluido + ' não realizados · ' + habit.nao_registrado + ' sem registro · ' +
        habit.nao_programado + ' fora da programação' +
        (habit.dispensado ? ' · ' + habit.dispensado + ' dispensados pela rotina' : ''),'muted'));
    }
    const snapshots = [
      ...(ctx.enabledModules.includes('estudos') && productivity.sessions ? [['Estudos',productivity.minutes + ' min']] : []),
      ...(ctx.enabledModules.includes('biblioteca') && productivity.books ? [['Livros concluídos',productivity.books]] : []),
      ...(ctx.enabledModules.includes('metas') && productivity.achieved ? [['Metas concluídas',productivity.achieved]] : []),
      ...(ctx.enabledModules.includes('projetos') && productivity.tasks ? [['Tarefas concluídas',productivity.tasks]] : []),
    ];
    const review = el('div',null,'evolution-detail-rows');
    review.append(...weekReview);
    summaries.replaceChildren(
      ...(trajectory.length ? [highlights] : []),
      ...(snapshots.length ? [card('Meu período em números',statTiles(snapshots))] : []),
      ...featured,
      ...(weekReview.length ? [edit('Revisão e reflexão da semana',review)] : []),
      edit('Comparar períodos e ver indicadores',details),edit('Planejamento e próximos passos',planning),
    );
    if (emptyAreas.length) {
      const empty = el('details',null,'evolution-empty-areas');
      const names = el('ul');
      names.append(...emptyAreas.map(name=>el('li',name)));
      empty.append(el('summary','Áreas sem registros neste período (' + emptyAreas.length + ')'),names);
      details.append(empty);
    }
  }
  draw('semana');
  const {group} = periodSwitch([['dia','Dia'],['semana','Semana'],['mes','Mês'],['trimestre','Trimestre'],['ano','Ano']],
    'Período do balanço','semana',draw);
  const controls = card('Período do balanço',group);
  controls.classList.add('evolution-period');
  return [controls, summaries];
}
