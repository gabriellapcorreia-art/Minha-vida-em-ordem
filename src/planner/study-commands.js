import { studyWeekCommand, prepareStudyWeek } from './study-week.js';
import { assessmentCommand, prepareAssessment } from './study-assessments.js';
import { dayInZone } from '../domain.js';
import { eventOnDay } from './rules.js';
import { prepareCareer } from './career.js';
import { normalize, toInstant } from '../domain.js';
import { UserError } from '../errors.js';
import { number } from './rules.js';
import { periodStart } from './evolution.js';

const quantity = value => ({ uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, dez: 10,
  vinte: 20, quatorze: 14, catorze: 14 }[value] ?? Number(value));
const yesterday = value => new Date(Date.parse(value) - 86400000).toISOString().slice(0, 10);
const dateFor = (word, today) => word === 'ontem' ? yesterday(today) : today;

export function studyCommand(text) {
  const input = text.trim().replace(/[.!?]$/, '');
  const fixed = normalize(input);
  const week = studyWeekCommand(input);
  if (week) return { type:'study', verb:'week', week };
  const assessment = assessmentCommand(input);
  if (assessment) return { type: 'study', verb: 'assessment', assessment };
  const study = /^estudei\s+(\d+|uma|duas|tres|quatro|cinco)\s+(horas?|minutos?)\s+de\s+(.+?)\s+(hoje|ontem)$/u.exec(fixed);
  if (study) return { type: 'study', verb: 'record', minutes: quantity(study[1]) * (study[2].startsWith('hora') ? 60 : 1), title: study[3], day: study[4] };
  const questions = /^fiz\s+(\d+)\s+questoes\s+e\s+acertei\s+(\d+)(?:\s+em\s+(.+))?$/u.exec(fixed);
  if (questions) return { type: 'study', verb: 'questions', count: Number(questions[1]), correct: Number(questions[2]), title: questions[3] };
  if (fixed === 'nao consegui estudar ontem. reorganize meu planejamento') return { type: 'study', verb: 'replan' };
  const missed = /^nao consegui estudar (hoje|ontem)$/.exec(fixed);
  if (missed) return { type: 'study', verb: 'missed', day: missed[1] };
  if (fixed === 'quais materias preciso revisar esta semana') return { type: 'study', verb: 'reviews' };
  if (fixed === 'quanto evolui nos estudos neste mes') return { type: 'study', verb: 'summary' };
  const schedule = /^programar revisoes?:\s*(.+?)\s*\|\s*([\d,\s]+)$/u.exec(fixed);
  if (schedule) return { type: 'study', verb: 'schedule', title: schedule[1], intervals: schedule[2].split(',').map(value => Number(value.trim())) };
  const appointment = /^agendar\s+(prova|trabalho|aula|atividade)\s*:\s*(.+)$/iu.exec(input);
  if (appointment) return { type: 'study', verb: 'appointment', category: normalize(appointment[1]), parts: appointment[2].split('|').map(value => value.trim()) };
  const update = /^(classificar assunto|vincular assunto a meta)\s*:\s*(.+)$/iu.exec(input);
  if (update) return { type: 'study', verb: normalize(update[1]), parts: update[2].split('|').map(value => value.trim()) };
  const career = /^(cadastrar|consultar|corrigir|arquivar|vincular|atualizar|agendar|cancelar compromisso de|definir prazo de|lembrar prazo de)\s+carreira\s*:\s*(.+)$/iu.exec(input);
  if (career) return { type: 'study', verb: 'career', operation: normalize(career[1]), parts: career[2].split('|').map(value => value.trim()) };
  const hierarchy = /^criar\s+(curso|disciplina|assunto|aula|atividade|conte[úu]do)\s*:\s*(.+)$/iu.exec(input);
  if (hierarchy) return { type: 'study', verb: normalize(hierarchy[1]), parts: hierarchy[2].split('|').map(value => value.trim()) };
  return null;
}

function find(rows, name) {
  const matched = rows.filter(row => normalize(row.name ?? '') === normalize(name ?? ''));
  if (matched.length !== 1) throw new UserError('Identifique um único assunto, disciplina ou curso pelo título exato.');
  return matched[0];
}

function future(day, duration) {
  return new Date(Date.parse(day) + duration * 86400000).toISOString().slice(0, 10);
}

export async function prepareStudy(ctx, action, plan) {
  if (!ctx.enabledModules.includes('estudos')) throw new UserError('Ative Estudos para usar este comando.');
  if (action.verb === 'week') return prepareStudyWeek(ctx, action.week, plan);
  if (action.verb === 'assessment') return prepareAssessment(ctx, action.assessment, plan);
  if (action.verb === 'career') return prepareCareer(ctx, action, plan);
  const [courses, subjects, topics, sessions, reminders, marks] = await Promise.all(
    ['courses','subjects','topics','sessions','reminders','reminderMarks'].map(async kind => {
      const rows = new Map((await ctx.planner.list(kind)).map(row => [row.id, row]));
      for (const patch of plan.changes.filter(row => row.kind === kind && !row.identity)) {
        rows.set(patch.id, { ...rows.get(patch.id), ...patch.fields, id: patch.id });
      }
      return [...rows.values()];
    }));
  function create(kind, fields, validate) {
    plan.changes.push({ kind, id: crypto.randomUUID(), before: null, fields, validate });
  }
  function update(kind, before, fields, validate) {
    plan.changes.push({ kind, id: before.id, before, fields, validate });
  }
  const result = text => (plan.reads ??= []).push(text);
  if (action.verb === 'appointment') {
    if (!ctx.enabledModules.includes('agenda') || !ctx.planner.canCommitMixed) throw new UserError('Ative a Agenda autenticada.');
    const [title, day, hour] = action.parts;
    const topic = find(topics, title);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '') || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day || day < ctx.today || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hour ?? '')) {
      throw new UserError('Informe assunto, data futura ou de hoje e hora: Assunto | AAAA-MM-DD | HH:MM.');
    }
    const id = crypto.randomUUID();
    const category = { prova: 'Prova', trabalho: 'Trabalho', aula: 'Aula', atividade: 'Atividade' }[action.category];
    const inicio = toInstant(day + 'T' + hour, ctx.zone);
    plan.legacy.push({ table: 'agenda', id, before: null, fields: { titulo: category + ' · ' + topic.name, inicio, categoria: 'Estudos' } });
    (plan.checks ??= []).push({ kind: 'topics', before: topic });
    plan.changes.push({ kind: 'auroraHistory', id: crypto.randomUUID(), before: null, silent: true, fields: {
      action: 'study_agenda', target: id, studyTopic: topic.id, effective: day, date: new Date().toISOString(),
    } });
    plan.steps.push('Agendar ' + category.toLowerCase() + ' · ' + topic.name + ' · ' + day + ' às ' + hour);
    return;
  }
  if (['classificar assunto','vincular assunto a meta'].includes(action.verb)) {
    const [title, detail] = action.parts;
    const topic = find(topics, title);
    if (action.verb === 'classificar assunto') {
      const state = normalize(detail ?? '');
      if (!['novo','revisado','pendente','dificuldade','concluido'].includes(state)) throw new UserError('Use novo, revisado, pendente, dificuldade ou concluído.');
      update('topics', topic, { studyState: state, done: state === 'concluido' });
    } else {
      if (!ctx.enabledModules.includes('metas')) throw new UserError('Ative Metas para vincular.');
      const goal = find(await ctx.planner.list('goals'), detail);
      (plan.checks ??= []).push({ kind: 'goals', before: goal });
      update('topics', topic, { goal: goal.id });
    }
    plan.steps.push('Atualizar assunto · ' + topic.name);
    return;
  }
  if (['curso','disciplina','assunto','aula','atividade','conteudo'].includes(action.verb)) {
    const [kind, parentKind, key, parents] = {
      curso: ['courses'], disciplina: ['subjects','courses','course',courses], assunto: ['topics','subjects','subject',subjects],
      aula: ['topics','topics','parentTopic',topics], atividade: ['topics','topics','parentTopic',topics], conteudo: ['topics','topics','parentTopic',topics],
    }[action.verb];
    const parent = key ? find(parents, action.parts[0]) : null;
    const name = action.parts[key ? 1 : 0];
    if (action.parts.length !== (key ? 2 : 1) || !name || name.length > 150) throw new UserError('Informe título e origem no formato “Origem | Título”.');
    create(kind, { name, ...(parent && { [key]: parent.id }), ...(kind === 'topics' && { done: false, deadline: '' }),
      ...(key === 'parentTopic' && { subject: parent.subject, studyItem: action.verb }) }, (row, list) => {
      if (key === 'parentTopic' && parent.parentTopic) throw new UserError('Escolha o assunto principal.');
      if (parent && !list(parentKind).some(item => item.id === parent.id)) throw new UserError('A origem mudou.');
      if (list(kind).some(item => normalize(item.name) === normalize(row.name) && (!key || item[key] === row[key]))) {
        throw new UserError('Já existe um registro igual nessa origem.');
      }
    });
    plan.steps.push('Criar ' + action.verb + ' · ' + name);
    return;
  }
  if (action.verb === 'reviews') {
    const end = future(periodStart(ctx.today, 'semana'), 6);
    const upcoming = reminders.filter(row => row.studyTopic && !row.archived && row.date >= ctx.today && row.date <= end &&
      !marks.some(mark => mark.reminder === row.id && mark.date === row.date && (mark.done || mark.skipped)));
    result(upcoming.length ? upcoming.map(row => row.name + ' · ' + row.date).join(' · ') : 'Nenhuma revisão registrada para o restante da semana.');
    return;
  }
  if (['replan','missed'].includes(action.verb)) {
    const day = dateFor(action.day ?? 'ontem', ctx.today);
    const declared = (await ctx.planner.list('auroraHistory')).some(row =>
      row.action === 'study_day_missed' && row.effective === day) ||
      plan.changes.some(row => row.fields.action === 'study_day_missed' && row.fields.effective === day);
    if (sessions.some(row => row.day === day)) throw new UserError('Há uma sessão no dia indicado. Confira antes de registrar que não estudou.');
    if (!declared) {
      create('auroraHistory', { action: 'study_day_missed', effective: day, date: new Date().toISOString() }, (_, list) => {
        if (list('sessions').some(row => row.day === day) || list('auroraHistory').some(row =>
          row.action === 'study_day_missed' && row.effective === day)) throw new UserError('Os registros de estudo deste dia mudaram.');
      });
      plan.steps.push('Registrar dia sem estudo informado · ' + day);
    } else if (action.verb === 'missed') result('O dia sem estudo já foi registrado.');
    if (action.verb === 'missed') return;
  }
  if (action.verb === 'summary') {
    const current = sessions.filter(row => row.day >= periodStart(ctx.today, 'mes') && row.day <= ctx.today);
    const studiedDays = new Set(current.map(row => row.day));
    const history = await ctx.planner.list('auroraHistory');
    const missed = new Set(history.filter(row => row.action === 'study_day_missed' &&
      row.effective >= periodStart(ctx.today, 'mes') && row.effective <= ctx.today &&
      !studiedDays.has(row.effective)).map(row => row.effective));
    const summary = current.length ? current.length + ' sessão(ões) · ' + current.reduce((sum, row) => sum + (row.minutes ?? 0), 0) +
      ' minutos registrados · ' + current.reduce((sum, row) => sum + (row.correct ?? 0), 0) + ' acertos registrados.' :
      'Sem sessões de estudo registradas neste mês.';
    result(summary + (missed.size ? ' ' + missed.size + ' dia(s) sem estudo informado(s).' : ''));
    return;
  }
  if (action.verb === 'replan') {
    if (!ctx.enabledModules.includes('lembretes')) throw new UserError('Ative Lembretes para reorganizar revisões.');
    const previous = yesterday(ctx.today);
    const pending = reminders.filter(row => row.studyTopic && row.date === previous && !row.archived &&
      !marks.some(mark => mark.reminder === row.id && mark.date === previous && (mark.done || mark.skipped)));
    if (!pending.length) { result('Nenhuma revisão pendente foi registrada para ontem.'); return; }
    plan.requiresConfirmation = true;
    const calendar = ctx.enabledModules.includes('agenda') ? (await ctx.store.list('agenda')).filter(row => row.status === 'agendado' && !row.arquivado) : [];
    const busy = day => calendar.some(event => eventOnDay(event, day, value => dayInZone(new Date(value), ctx.zone)));
    const occupied = new Set(reminders.filter(row => row.studyTopic && !row.archived && row.date >= ctx.today)
      .map(row => row.studyTopic + ':' + row.date));
    for (const row of pending) {
      let index = 1;
      while (index <= 30 && (occupied.has(row.studyTopic + ':' + future(ctx.today, index)) || busy(future(ctx.today, index)))) index++;
      if (index > 30) throw new UserError('Nenhum dia livre para revisão nos próximos 30 dias.');
      const day = future(ctx.today, index);
      occupied.add(row.studyTopic + ':' + day);
      update('reminders', row, { date: day }, (_, list) => {
        if (list('reminderMarks').some(mark => mark.reminder === row.id && mark.date === previous && (mark.done || mark.skipped)) ||
          list('reminders').some(item => item.id !== row.id && item.studyTopic === row.studyTopic && item.date === day && !item.archived)) {
          throw new UserError('A programação de revisão mudou. Revise a proposta.');
        }
      });
      plan.steps.push(row.name + ' · ' + previous + ' → ' + day);
    }
    return;
  }
  if (action.verb === 'record') {
    const topic = find(topics, action.title);
    const day = dateFor(action.day, ctx.today);
    const minutes = number(action.minutes, { min: 1, max: 1440, integer: true });
    create('sessions', { topic: topic.id, day, minutes, questions: 0, correct: 0, wrong: 0, kind: 'novo',
      score: null, maximum: null, deadline: '', note: '' }, (row, list) => {
      if (!list('topics').some(item => item.id === topic.id)) throw new UserError('Assunto indisponível.');
      if (list('sessions').some(item => item.topic === row.topic && item.day === row.day &&
          item.kind === row.kind && item.minutes === row.minutes)) throw new UserError('Já existe uma sessão igual neste dia.');
    });
    plan.steps.push('Registrar ' + minutes + ' min de ' + topic.name);
    return;
  }
  if (action.verb === 'questions') {
    const topic = action.title && find(topics, action.title);
    const candidates = sessions.filter(row => row.day === ctx.today && (!topic || row.topic === topic.id));
    if (candidates.length !== 1) throw new UserError('Identifique uma única sessão de hoje pelo assunto.');
    const questions = number(action.count, { min: 1, integer: true });
    const correct = number(action.correct, { max: questions, integer: true });
    const [session] = candidates;
    if (session.questions) throw new UserError('A sessão já tem questões. Confira e corrija os valores na tela.');
    update('sessions', session, { questions, correct, wrong: questions - correct });
    plan.steps.push('Registrar questões e acertos na sessão já existente');
    return;
  }
  if (action.verb === 'schedule') {
    if (!ctx.enabledModules.includes('lembretes')) throw new UserError('Ative Lembretes para programar revisões.');
    const topic = find(topics, action.title);
    const intervals = [...new Set(action.intervals)].sort((a,b) => a-b);
    if (!intervals.length || intervals.length > 8 || intervals.some(days => !Number.isInteger(days) || days < 1 || days > 365)) {
      throw new UserError('Informe até oito intervalos distintos entre 1 e 365 dias.');
    }
    const last = sessions.filter(row => row.topic === topic.id && row.day <= ctx.today).sort((a,b) => b.day.localeCompare(a.day))[0];
    if (!last) throw new UserError('Registre a primeira sessão antes de programar revisões.');
    plan.requiresConfirmation = true;
    for (const interval of intervals) {
      const day = future(last.day, interval);
      const source = 'revisao:' + last.id + ':' + interval;
      if (day < ctx.today || reminders.some(row => row.source === source)) continue;
      create('reminders', { name: 'Revisar ' + topic.name, studyTopic: topic.id, source, date: day, time: '', frequency: 'nenhuma' },
        (_, list) => { if (list('reminders').some(row => row.source === source)) throw new UserError('A revisão já foi programada.'); });
      plan.steps.push('Revisar ' + topic.name + ' · ' + day);
    }
    if (!plan.steps.length) result('Nenhuma nova revisão para programar.');
  }
}
