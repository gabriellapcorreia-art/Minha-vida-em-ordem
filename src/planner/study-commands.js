import { nextDay, normalize } from '../domain.js';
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
  const study = /^estudei\s+(\d+|uma|duas|tres|quatro|cinco)\s+(horas?|minutos?)\s+de\s+(.+?)\s+(hoje|ontem)$/u.exec(fixed);
  if (study) return { type: 'study', verb: 'record', minutes: quantity(study[1]) * (study[2].startsWith('hora') ? 60 : 1), title: study[3], day: study[4] };
  const questions = /^fiz\s+(\d+)\s+questoes\s+e\s+acertei\s+(\d+)(?:\s+em\s+(.+))?$/u.exec(fixed);
  if (questions) return { type: 'study', verb: 'questions', count: Number(questions[1]), correct: Number(questions[2]), title: questions[3] };
  if (fixed === 'nao consegui estudar ontem. reorganize meu planejamento') return { type: 'study', verb: 'replan' };
  if (fixed === 'quais materias preciso revisar esta semana') return { type: 'study', verb: 'reviews' };
  if (fixed === 'quanto evolui nos estudos neste mes') return { type: 'study', verb: 'summary' };
  const schedule = /^programar revisoes?:\s*(.+?)\s*\|\s*([\d,\s]+)$/u.exec(fixed);
  if (schedule) return { type: 'study', verb: 'schedule', title: schedule[1], intervals: schedule[2].split(',').map(value => Number(value.trim())) };
  const hierarchy = /^criar\s+(curso|disciplina|assunto)\s*:\s*(.+)$/iu.exec(input);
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
  if (['curso','disciplina','assunto'].includes(action.verb)) {
    const [kind, parentKind, key, parents] = {
      curso: ['courses'], disciplina: ['subjects','courses','course',courses], assunto: ['topics','subjects','subject',subjects],
    }[action.verb];
    const parent = key ? find(parents, action.parts[0]) : null;
    const name = action.parts[key ? 1 : 0];
    if (action.parts.length !== (key ? 2 : 1) || !name || name.length > 150) throw new UserError('Informe título e origem no formato “Origem | Título”.');
    create(kind, { name, ...(parent && { [key]: parent.id }), ...(kind === 'topics' && { done: false, deadline: '' }) }, (row, list) => {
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
  if (action.verb === 'summary') {
    const current = sessions.filter(row => row.day >= periodStart(ctx.today, 'mes') && row.day <= ctx.today);
    if (!current.length) result('Sem sessões de estudo registradas neste mês.');
    else result(current.length + ' sessão(ões) · ' + current.reduce((sum, row) => sum + (row.minutes ?? 0), 0) +
      ' minutos registrados · ' + current.reduce((sum, row) => sum + (row.correct ?? 0), 0) + ' acertos registrados.');
    return;
  }
  if (action.verb === 'replan') {
    if (!ctx.enabledModules.includes('lembretes')) throw new UserError('Ative Lembretes para reorganizar revisões.');
    const previous = yesterday(ctx.today);
    const pending = reminders.filter(row => row.studyTopic && row.date === previous && !row.archived &&
      !marks.some(mark => mark.reminder === row.id && mark.date === previous && (mark.done || mark.skipped)));
    if (!pending.length) { result('Nenhuma revisão pendente foi registrada para ontem.'); return; }
    plan.requiresConfirmation = true;
    for (const [index, row] of pending.entries()) {
      const day = future(ctx.today, index + 1);
      update('reminders', row, { date: day });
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
