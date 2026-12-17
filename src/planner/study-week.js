import { UserError } from '../errors.js';
import { dayInZone, localDateTime, normalize, toInstant } from '../domain.js';
import { projectedAgenda } from './agenda-rules.js';
import { periodStart } from './evolution.js';
import { eventOnDay, number } from './rules.js';
import { card, editor, el, line, list, entry, options, select } from './fields.js';

const availabilityId = 'bcb31811-2565-4c08-8ebb-5fc73952840b';
const dayMs = 86400000;
const next = (day, count = 1) => new Date(Date.parse(day) + count * dayMs).toISOString().slice(0, 10);
const timeValid = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '');
const dayValid = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && Number.isFinite(Date.parse(value)) && next(value, 0) === value;
const dateTime = value => value.replace('T', ' às ');
const weekdays = ['dom','seg','ter','qua','qui','sex','sab'];
const windowsFor = value => Array.isArray(value) ? value : value ? [value] : [];

export function studyWeekCommand(text) {
  const input = normalize(text);
  const window = /^disponibilidade de estudo\s*:\s*([a-z, ]+)\|\s*(\d{2}:\d{2})\s*\|\s*(\d{2}:\d{2})$/.exec(input);
  if (window) return { verb: 'window', days: window[1].trim().split(/\s*,\s*/), start: window[2], end: window[3] };
  const remove = /^remover disponibilidade de estudo\s*:\s*([a-z]{3})(?:\s*\|\s*(\d{2}:\d{2}))?$/.exec(input);
  if (remove) return { verb:'remove-window', day:remove[1], start:remove[2] };
  const limit = /^(?:hoje tenho apenas|tenho)\s+(\d+|uma|duas|tres|quatro)\s+(horas?|minutos?)\s+(livres por dia para estudar|disponiveis)$/.exec(input);
  if (limit) return { verb: 'limit', minutes: ({ uma: 1, duas: 2, tres: 3, quatro: 4 }[limit[1]] ?? Number(limit[1])) *
    (limit[2].startsWith('hora') ? 60 : 1), todayOnly: limit[3] === 'disponiveis' };
  const detail = /^detalhar estudo\s*:\s*(.+)$/iu.exec(text);
  if (detail) {
    const [name, duration, deadline, priority] = detail[1].split('|').map(part => part.trim());
    return { verb: 'detail', name, duration, deadline, priority };
  }
  if (input === 'organize minhas aulas e revisoes desta semana') return { verb: 'plan' };
  if (input === 'nao consegui estudar ontem. redistribua o conteudo') return { verb: 'plan', redistribute: true };
  const focus = /^tenho uma prova na proxima semana\. priorize\s+(.+)$/.exec(input);
  if (focus) return { verb: 'plan', focus: focus[1] };
  if (/^quais atividades (?:da faculdade )?ainda estao pendentes$/.test(input)) return { verb: 'pending' };
  return null;
}

const matches = (a, b) => normalize(a ?? '') === normalize(b ?? '');

function candidates(topics, subjects, courses, reviews, marks) {
  const subjectMap = new Map(subjects.map(row => [row.id, row]));
  const courseMap = new Map(courses.map(row => [row.id, row]));
  const topicMap = new Map(topics.map(row => [row.id, row]));
  function source(row, topic, kind) {
    const subject = subjectMap.get(topic?.subject);
    const course = courseMap.get(subject?.course);
    if (!topic || topic.archived || subject?.archived || course?.archived) return null;
    return { row, topic, kind, label: [course?.name, subject?.name, row.name].filter(Boolean).join(' / ') };
  }
  return [
    ...topics.filter(row => !row.done && row.studyState !== 'concluido').map(row => source(row, row, 'topics')),
    ...reviews.filter(row => row.studyTopic && !row.archived &&
      !marks.some(mark => mark.reminder === row.id && mark.date === row.date && (mark.done || mark.skipped)))
      .map(row => source(row, topicMap.get(row.studyTopic), 'reminders')),
  ].filter(Boolean);
}

function patch(plan, kind, before, fields, id = before?.id ?? crypto.randomUUID()) {
  plan.changes.push({ kind, before: before ?? null, id, fields });
}

function eventSnapshot(rows) {
  const instant = value => value ? new Date(value).toISOString() : null;
  return rows.filter(row => !row.arquivado && row.status === 'agendado')
    .map(row => [row.id,instant(row.inicio),instant(row.fim),Boolean(row.dia_inteiro)]).sort(([a],[b]) => a.localeCompare(b));
}

export async function prepareStudyWeek(ctx, action, plan) {
  const names = ['studyPlanning','topics','subjects','courses','reminders','reminderMarks','studyAssessments','agendaRules','sessions','auroraHistory'];
  const [settings, topics, subjects, courses, reminders, marks, exams, rules, sessions, history] =
    await Promise.all(names.map(name => ctx.planner.list(name)));
  const config = settings.find(row => row.id === availabilityId);
  const active = candidates(topics, subjects, courses, reminders, marks);
  if (['window','remove-window','limit'].includes(action.verb)) {
    let fields;
    let label;
    if (action.verb === 'window') {
      const dayKeys = [...new Set(action.days)];
      if (!dayKeys.length || dayKeys.some(day => !weekdays.includes(day)) ||
          !timeValid(action.start) || !timeValid(action.end) || action.end <= action.start) {
        throw new UserError('Informe dias (seg,ter,qua,qui,sex,sab,dom), início e fim válidos.');
      }
      const windows = { ...config?.windows };
      for (const day of dayKeys) {
        const others = windowsFor(windows[day]).filter(row => row.start !== action.start);
        if (others.length >= 24) throw new UserError('Use até 24 janelas por dia.');
        if (others.some(row => action.start < row.end && action.end > row.start)) {
          throw new UserError('A disponibilidade se sobrepõe a outro horário de ' + day + '.');
        }
        windows[day] = [...others,{start:action.start,end:action.end}].sort((a,b) => a.start.localeCompare(b.start));
      }
      fields = { windows };
      label = dayKeys.join(', ') + ' · ' + action.start + '–' + action.end;
    } else if (action.verb === 'remove-window') {
      const windows = { ...config?.windows };
      const existing = windowsFor(windows[action.day]);
      if (!existing.length || action.start && !existing.some(item => item.start === action.start)) {
        throw new UserError('Horário de disponibilidade indisponível.');
      }
      const remaining = action.start ? existing.filter(item => item.start !== action.start) : [];
      if (remaining.length) windows[action.day] = remaining;
      else delete windows[action.day];
      fields = { windows };
      label = 'Remover disponibilidade · ' + action.day + (action.start ? ' às ' + action.start : '');
    } else {
      const minutes = number(action.minutes,{min:1,max:1440,integer:true});
      fields = action.todayOnly ? {limitDay:ctx.today,todayMinutes:minutes} : {dailyMinutes:minutes};
      label = minutes + (action.todayOnly ? ' min somente hoje' : ' min por dia');
    }
    plan.requiresConfirmation = true;
    patch(plan, 'studyPlanning', config, fields, availabilityId);
    plan.steps.push(label);
    return;
  }
  if (action.verb === 'detail') {
    const selected = active.filter(item => action.source ? item.row.id === action.source : matches(item.row.name, action.name));
    if (selected.length !== 1) throw new UserError('Informe o título exato de um único conteúdo ou revisão pendente.');
    const { row, kind } = selected[0];
    if (!['alta','normal','baixa'].includes(action.priority ?? 'normal') || action.deadline && !dayValid(action.deadline)) {
      throw new UserError('Confira o prazo e a prioridade (alta, normal ou baixa).');
    }
    patch(plan, kind, row, { studyMinutes: number(action.duration ?? '', { min:1,max:1440,integer:true }),
      ...(action.deadline !== undefined && { studyDeadline: action.deadline }), studyPriority: action.priority ?? 'normal' });
    plan.requiresConfirmation = true;
    plan.steps.push('Detalhar · ' + row.name + ' · ' + action.duration + ' min');
    return;
  }
  if (action.verb === 'pending') {
    (plan.reads ??= []).push(...(active.length ? active.map(item =>
      item.label + ' · ' + (item.row.studyDeadline || item.row.deadline || 'prazo não informado') + ' · ' +
      (item.row.studyMinutes ? item.row.studyMinutes + ' min' : 'duração não informada')) : ['Nenhuma atividade pendente.']));
    return;
  }
  if (!ctx.enabledModules.includes('agenda')) throw new UserError('Ative a Agenda para considerar trabalho e compromissos.');
  if (!config?.windows || !Object.keys(config.windows).length) {
    throw new UserError('Informe em quais dias e horários pode estudar. Um limite de minutos sozinho não indica horários livres.');
  }
  const followingMonday = next(periodStart(ctx.today,'semana'),7);
  const nextExams = exams.filter(row => row.state === 'prevista' && row.day >= followingMonday && row.day <= next(followingMonday,6));
  const referential = ['essa materia','esta materia','essa disciplina','esta disciplina'].includes(action.focus);
  const examTopics = new Set(nextExams.map(row => row.topic));
  const focus = action.focus && topics.find(row => examTopics.has(row.id) &&
    (referential ? examTopics.size === 1 : matches(row.name, action.focus)));
  if (action.focus && !focus) {
    throw new UserError(nextExams.length ? 'Identifique o assunto da prova pelo título exato.' :
      'Registre a avaliação da próxima semana e sua data em Estudos.');
  }
  const through = next(periodStart(ctx.today, 'semana'), 6);
  const events = await ctx.store.list('agenda');
  const agenda = await projectedAgenda(rules, events, ctx.today, through);
  const scheduled = agenda.filter(row => !row.arquivado && row.status === 'agendado');
  const missed = next(ctx.today, -1);
  if (action.redistribute && sessions.some(row => row.day === missed)) throw new UserError('Há uma sessão registrada ontem. Revise esse registro antes de declarar o dia sem estudo.');
  const now = ctx.now?.() ?? new Date();
  const days = [];
  for (let day = ctx.today; day <= through; day = next(day)) {
    for (const window of windowsFor(config.windows[weekdays[new Date(day).getUTCDay()]])) {
      try {
        days.push({ day, start: Math.max(Date.parse(toInstant(day + 'T' + window.start, ctx.zone)), +now),
          end: Date.parse(toInstant(day + 'T' + window.end, ctx.zone)) });
      } catch (error) {
        if (!(error instanceof UserError)) throw error;
      }
    }
  }
  const minutesByDay = new Map();

  const past = new Set(active.filter(({row}) => row.studyBlock && Date.parse(row.studyBlock.start) < +now &&
    !(action.redistribute && row.studyBlock.day === missed)).map(({row}) => row.id));
  const queue = active.filter(({row}) => !past.has(row.id)).map(item => {
    const { row, topic, kind } = item;
    const exam = exams.filter(a => a.state === 'prevista' && a.day >= ctx.today &&
      [topic.id, topic.parentTopic].includes(a.topic)).sort((a,b) => a.day.localeCompare(b.day))[0];
    const deadline = [row.studyDeadline || row.deadline, exam && next(exam.day,-1)].filter(Boolean).sort()[0] ?? '';
    const difficulty = topic.studyState === 'dificuldade' || exams.some(a => a.topic === topic.id && a.maximum > 0 && a.score != null && a.score < a.maximum / 2);
    const priority = [focus && [topic.id, topic.parentTopic].includes(focus.id) ? 0 : 1,
      { alta:0, normal:1, baixa:2 }[row.studyPriority] ?? 1, difficulty ? 0 : 1];
    const originalReviewDay = row.studyReviewDay || row.date;
    const earliest = kind === 'reminders' && originalReviewDay > ctx.today ? originalReviewDay : ctx.today;
    return { ...item, deadline, priority, earliest };
  }).sort((a,b) => (a.deadline || '9999').localeCompare(b.deadline || '9999') ||
    a.priority[0]-b.priority[0] || a.priority[1]-b.priority[1] || a.priority[2]-b.priority[2] || a.label.localeCompare(b.label));

  const retained = new Map(active.filter(({row}) => row.studyBlock).map(({row}) => [row.id,row.studyBlock]));
  const booked = [];
  const pending = [];
  let overflow = 0;
  for (const item of queue) {
    const { row, deadline, label, earliest } = item;
    if (!Number.isInteger(row.studyMinutes) || row.studyMinutes <= 0) {
      pending.push(label + ' · informe a duração' + (deadline ? ' · prazo ' + deadline : ''));
      continue;
    }
    let slot;
    const length = row.studyMinutes * 60000;
    for (const day of days) {
      const cap = config.limitDay === day.day ? config.todayMinutes : config.dailyMinutes ?? Infinity;
      const used = minutesByDay.get(day.day) ?? 0;
      if (day.day < earliest || deadline && day.day > deadline || used + row.studyMinutes > cap ||
          scheduled.some(event => event.dia_inteiro && eventOnDay(event, day.day, value => dayInZone(new Date(value),ctx.zone)))) continue;
      let start = Math.ceil(day.start / 60000) * 60000;
      const occupied = [...scheduled.filter(event => !event.dia_inteiro).map(event =>
        [Date.parse(event.inicio), Date.parse(event.fim || event.inicio)]), ...booked,
        ...[...retained].filter(([id]) => id !== row.id).map(([,block]) => [Date.parse(block.start),Date.parse(block.end)])]
        .sort(([a],[b]) => a-b);
      for (const [from,to] of occupied) {
        if (start + length <= from) break;
        if (start <= from || start < to) start = Math.max(start, from === to ? to + 60000 : to);
      }
      if (start + length > day.end) continue;
      minutesByDay.set(day.day,used + row.studyMinutes);
      booked.push([start, start + length]);
      slot = { day:day.day, start:new Date(start).toISOString(), end:new Date(start + length).toISOString() };
      break;
    }
    if (!slot) {
      overflow++;
      pending.push(label + (deadline && deadline < ctx.today ? ' · prazo vencido ' + deadline :
        ' · sem horário compatível' + (deadline ? ' até ' + deadline : '')));
      continue;
    }
    retained.delete(row.id);
    const previous = row.studyBlock;
    plan.steps.push(label + ' · ' + row.studyMinutes + ' min · ' + (deadline ? 'prazo ' + deadline : 'prazo não informado') +
      ' · ' + (previous ? dateTime(localDateTime(new Date(previous.start),ctx.zone)) + ' → ' : '') +
      dateTime(localDateTime(new Date(slot.start),ctx.zone)) + '–' + localDateTime(new Date(slot.end),ctx.zone).slice(-5));
    if (JSON.stringify(previous) !== JSON.stringify(slot)) {
      const review = item.kind === 'reminders' ? { studyReviewDay:row.studyReviewDay || row.date, date:slot.day,
        time:localDateTime(new Date(slot.start),ctx.zone).slice(-5) } : {};
      patch(plan, item.kind, row, { studyBlock:slot,...review });
    }
  }
  if (action.redistribute && !history.some(row => row.action === 'study_day_missed' && row.effective === missed)) {
    patch(plan,'auroraHistory',null,{ action:'study_day_missed', effective:missed, date:now.toISOString() });
    plan.steps.push('Registrar ausência informada · ' + missed);
  }
  if (pending.length) (plan.reads ??= []).push(...pending);
  if (overflow) plan.reads.push('Disponibilidade insuficiente para ' + overflow + ' item(ns). Informe outra janela realmente livre ou divida conteúdos longos. Para prazos vencidos, confirme uma nova data antes de replanejar.');
  if (!plan.changes.length && !plan.steps.length && !pending.length) (plan.reads ??= []).push('Nenhuma atividade pendente para planejar.');
  if (!plan.changes.length) return;
  plan.requiresConfirmation = true;
  const snapshots = [settings, topics, subjects, courses, reminders, marks, exams, rules, sessions, history];
  (plan.checks ??= []).push(...names.map((kind,i) => ({kind,filter:{},rows:snapshots[i]})));
  plan.agendaVersion = eventSnapshot(events);
  const calendarVersion = JSON.stringify(plan.agendaVersion);
  (plan.guards ??= []).push(async () => {
    if (plan.legacy.some(row => row.table === 'agenda')) {
      throw new UserError('Aplique primeiro as alterações da Agenda e gere novamente a proposta de Estudos.');
    }
    if (plan.changes.some(({fields}) => fields.studyBlock && Date.parse(fields.studyBlock.start) < +(ctx.now?.() ?? new Date()))) {
      throw new UserError('Um horário da proposta já passou. Gere um novo planejamento.');
    }
    if (JSON.stringify(eventSnapshot(await ctx.store.list('agenda'))) !== calendarVersion) {
      throw new UserError('A Agenda mudou desde a proposta. Gere um novo planejamento.');
    }
  });
}

export async function studyWeekView(ctx, topics, reminders) {
  const blocks = [...topics,...reminders].filter(row => row.studyBlock && row.studyBlock.day >= ctx.today && !row.done && !row.archived);
  const review = el('div');
  review.setAttribute('aria-live','polite');
  const run = async action => {
    const plan = { id:crypto.randomUUID(), changes:[], steps:[], legacy:[] };
    await prepareStudyWeek(ctx,action,plan);
    return plan;
  };
  const propose = editor('', 'Planejar esta semana', {}, async () => {
    const plan = await run({verb:'plan'});
    review.replaceChildren(...[...plan.steps,...(plan.reads ?? [])].map(note => el('p',note)));
    if (plan.changes.length) review.append(editor('', 'Aprovar horários de estudo', {}, async () => {
      for (const guard of plan.guards ?? []) await guard();
      await ctx.planner.commitAurora(plan.id,plan.changes,plan.legacy,plan.checks,plan.agendaVersion);
      await ctx.saved('Planejamento de Estudos aprovado.');
    }));
  });
  const dayLabels = {seg:'Segunda',ter:'Terça',qua:'Quarta',qui:'Quinta',sex:'Sexta',sab:'Sábado',dom:'Domingo'};
  const dayPicker = '<fieldset class="study-day-picker"><legend>Dias disponíveis</legend>' +
    Object.entries(dayLabels).map(([key,label]) => '<label><input name="day_' + key + '" type="checkbox">' + label + '</label>').join('') + '</fieldset>';
  const availability = editor(dayPicker +
    line('Início da disponibilidade','start','time','required') + line('Fim da disponibilidade','end','time','required'),
  'Salvar disponibilidade', {}, async data => {
    const selected = Object.keys(dayLabels).filter(day => data['day_' + day]);
    const action = studyWeekCommand('disponibilidade de estudo: ' + selected.join(',') + ' | ' + data.start + ' | ' + data.end);
    if (!action) throw new UserError('Confira os dias e horários.');
    const plan = await run(action);
    await ctx.planner.commitAurora(plan.id,plan.changes);
    await ctx.saved('Disponibilidade salva.');
  });
  const [current] = (await ctx.planner.list('studyPlanning')).filter(row => row.id === availabilityId);
  const existing = Object.entries(current?.windows ?? {}).flatMap(([day,windows]) =>
    windowsFor(windows).map(item => ({day,...item})));
  const windows = list(existing, 'Nenhum horário informado.', row => {
    const item = entry(row.day + ' · ' + row.start + '–' + row.end);
    item.append(editor('', 'Remover ' + row.day + ' às ' + row.start, {}, async () => {
      const plan = await run({verb:'remove-window',day:row.day,start:row.start});
      await ctx.planner.commitAurora(plan.id,plan.changes);
      await ctx.saved('Horário removido.');
    }));
    return item;
  });
  const limit = editor(line('Limite de estudo (min)','minutes','number','required min="1" max="1440"') +
    select('Limite para','when',{daily:'Todos os dias',today:'Somente hoje'}), 'Salvar limite de estudo',
    {minutes:current?.dailyMinutes},async data => {
      const plan = await run({verb:'limit',minutes:data.minutes,todayOnly:data.when === 'today'});
      await ctx.planner.commitAurora(plan.id,plan.changes);
      await ctx.saved('Limite de Estudos salvo.');
    });
  const choices = options([...topics.filter(row => !row.done), ...reminders.filter(row => row.studyTopic && !row.archived)]);
  const details = editor(select('Conteúdo ou revisão','source',choices) + line('Duração estimada (min)','duration','number','required min="1" max="1440"') +
    line('Prazo informado','deadline','date') + select('Prioridade acadêmica','priority',{normal:'Normal',alta:'Alta',baixa:'Baixa'}),
  'Salvar dados de planejamento', {}, async data => {
    const plan = await run({verb:'detail',name:choices.get(data.source),...data});
    await ctx.planner.commitAurora(plan.id,plan.changes);
    await ctx.saved('Dados do conteúdo salvos.');
  });
  return card('Plano semanal de estudos', availability, windows, limit, ...(choices.size ? [details] : []), propose, review,
    list(blocks.sort((a,b) => a.studyBlock.start.localeCompare(b.studyBlock.start)), 'Nenhum horário aprovado.', row => {
      const li = entry(row.name);
      li.append(el('p',dateTime(localDateTime(new Date(row.studyBlock.start),ctx.zone)) + ' · ' + row.studyMinutes + ' min'));
      return li;
    }));
}
