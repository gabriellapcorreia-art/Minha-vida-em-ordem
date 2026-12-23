import { localDay } from '../life/highlights.js';
import { UserError } from '../errors.js';
import { dayInZone, normalize, toInstant } from '../domain.js';
import { number } from './rules.js';
import { card, editor, editForm, el, entry, line, list, options, select } from './fields.js';

const states = { prevista: 'Prevista', realizada: 'Realizada', revisada: 'Revisada', cancelada: 'Cancelada' };
const iso = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10) === value;

export function assessmentCommand(text) {
  const match = /^(criar|consultar|corrigir|reagendar|registrar nota|revisar nota|vincular agenda|cancelar)\s+avalia[çc][ãa]o\s*:\s*(.+)$/iu.exec(text);
  return match ? { verb: normalize(match[1]), parts: match[2].split('|').map(value => value.trim()) } : null;
}

const exact = (rows, name) => {
  const found = rows.filter(row => normalize(row.name ?? '') === normalize(name ?? ''));
  if (found.length !== 1) throw new UserError('Informe o título exato de um único registro.');
  return found[0];
};

function validateAssessment(row, collection) {
  if (!row.name || row.name.length > 150 || !iso(row.day) || !Object.hasOwn(states, row.state)) {
    throw new UserError('Confira o título, a data e a situação da avaliação.');
  }
  if (!collection('topics').some(topic => topic.id === row.topic)) throw new UserError('Assunto indisponível.');
  if (collection('studyAssessments').some(item => item.id !== row.id && item.topic === row.topic &&
      normalize(item.name) === normalize(row.name) && item.day === row.day)) throw new UserError('Já existe uma avaliação igual para este assunto.');
  if (row.agendaId && collection('studyAssessments').some(item => item.id !== row.id && item.agendaId === row.agendaId)) {
    throw new UserError('Esse compromisso já está vinculado a outra avaliação.');
  }
}

function assessmentPatch(plan, before, fields, today, reason = '') {
  const id = before?.id ?? crypto.randomUUID();
  plan.changes.push({ kind: 'studyAssessments', id, before, fields, validate: validateAssessment });
  if (before && Object.hasOwn(fields, 'score') && (before.score !== fields.score || before.maximum !== fields.maximum)) {
    plan.changes.push({ kind: 'auroraHistory', id: crypto.randomUUID(), before: null, silent: true,
      fields: { action: 'assessment_score', target: id, effective: today, date: new Date().toISOString(),
        priorScore: before.score ?? null, priorMaximum: before.maximum ?? null, score: fields.score,
        maximum: fields.maximum, reason } });
  }
}

function points(score, maximum) {
  const max = number(String(maximum ?? '').replace(',', '.'), { min: .01 });
  return { score: number(String(score ?? '').replace(',', '.'), { max }), maximum: max };
}

async function changeSchedule(ctx, plan, row, day, hour, cancel = false) {
  if (row.state !== 'prevista') throw new UserError('A avaliação precisa estar prevista para alterar a programação.');
  if (!cancel && (!iso(day) || day < ctx.today)) throw new UserError('Informe uma data válida a partir de hoje.');
  if (row.agendaId) {
    if (!ctx.enabledModules.includes('agenda') || !ctx.planner.canCommitMixed) {
      throw new UserError('Ative a Agenda autenticada para alterar a avaliação vinculada.');
    }
    const event = (await ctx.store.list('agenda')).find(item => item.id === row.agendaId);
    if (!event || event.arquivado || event.status !== 'agendado') throw new UserError('O compromisso vinculado já mudou de situação.');
    let fields = { status: 'cancelado' };
    if (!cancel) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour ?? '')) throw new UserError('Informe também o novo horário da Agenda.');
      const inicio = toInstant(day + 'T' + hour, ctx.zone);
      const duration = event.fim ? Date.parse(event.fim) - Date.parse(event.inicio) : null;
      fields = { inicio, ...(duration > 0 && { fim: new Date(Date.parse(inicio) + duration).toISOString() }) };
    }
    plan.legacy.push({ table: 'agenda', id: event.id, before: event, fields });
  }
  return cancel ? { state: 'cancelada' } : { day };
}

export async function prepareAssessment(ctx, cmd, plan) {
  if (!ctx.enabledModules.includes('estudos')) throw new UserError('Ative Estudos.');
  const [title, first, second, third] = cmd.parts;
  const assessments = await ctx.planner.list('studyAssessments');
  const before = cmd.verb === 'criar' ? null : exact(assessments, title);
  let fields;
  if (!before) {
    const topic = exact(await ctx.planner.list('topics'), first);
    fields = { name: title, topic: topic.id, day: second, state: 'prevista', score: null, maximum: null };
  } else if (cmd.verb === 'consultar') {
    const report = before.score == null ? 'Sem nota registrada' : before.score + ' de ' + before.maximum;
    (plan.reads ??= []).push([before.name, before.day, states[before.state], report].join(' · '));
    return;
  } else if (cmd.verb === 'vincular agenda') {
    if (!ctx.enabledModules.includes('agenda')) throw new UserError('Ative a Agenda.');
    const references = await ctx.planner.list('auroraHistory');
    const linked = new Set(references.filter(row => row.action === 'study_agenda' && row.studyTopic === before.topic).map(row => row.target));
    const event = exact((await ctx.store.list('agenda')).filter(row => linked.has(row.id) && !row.arquivado &&
      row.status === 'agendado' && dayInZone(new Date(row.inicio), ctx.zone) === before.day)
      .map(row => ({ id: row.id, name: row.titulo })), first);
    fields = { agendaId: event.id };
  } else if (cmd.verb === 'corrigir') {
    const topic = second ? exact(await ctx.planner.list('topics'), second) : null;
    if (topic && before.agendaId && topic.id !== before.topic) throw new UserError('Use o mesmo assunto do compromisso vinculado.');
    fields = { name: first, ...(topic && { topic: topic.id }) };
  } else if (['cancelar','reagendar'].includes(cmd.verb)) {
    plan.requiresConfirmation = true;
    fields = await changeSchedule(ctx, plan, before, first, second, cmd.verb === 'cancelar');
  } else {
    if (before.day > ctx.today || before.state === 'cancelada') throw new UserError('A avaliação ainda não ocorreu ou está cancelada.');
    if (cmd.verb === 'registrar nota' && before.score != null) throw new UserError('Já existe nota. Use revisar nota com o motivo.');
    if (cmd.verb === 'revisar nota' && (!third || before.score == null)) throw new UserError('Informe o motivo e confirme uma nota já registrada.');
    plan.requiresConfirmation ||= cmd.verb === 'revisar nota';
    fields = { ...points(first, second), state: cmd.verb === 'revisar nota' ? 'revisada' : 'realizada' };
  }
  assessmentPatch(plan, before, fields, ctx.today, third?.slice(0, 300));
  plan.steps.push(cmd.verb + ' avaliação · ' + title);
}

export function assessmentView(ctx, topics, rows, history) {
  const topicOptions = options(topics);
  const addFields = line('Título da avaliação','name','text','required maxlength="150"') +
    select('Assunto da avaliação','topic',topicOptions) + line('Dia da avaliação','day','date','required');
  const comparisons = new Map();
  for (const row of rows.filter(item => ['realizada','revisada'].includes(item.state) && item.maximum > 0 && item.score != null)) {
    const month = row.day.slice(0,7);
    const values = comparisons.get(month) ?? [];
    values.push(row.score / row.maximum);
    comparisons.set(month, values);
  }
  return card('Avaliações de estudos',
    ...(comparisons.size ? [el('p', [...comparisons].sort().map(([month, values]) =>
      month + ' · ' + Math.round(values.reduce((a,b) => a+b,0) / values.length * 100) + '% em ' + values.length + ' avaliação(ões)').join(' | '))] : []),
    list(rows, 'Nenhuma avaliação cadastrada.', row => {
      const node = entry(row.name);
      node.append(el('p', [localDay(row.day), states[row.state], row.score == null ? 'Sem nota registrada' : row.score + '/' + row.maximum].filter(Boolean).join(' · ')));
      const grades = history.filter(item => item.action === 'assessment_score' && item.target === row.id);
      if (grades.length) node.append(list(grades, '', change => {
        const item = entry();
        item.append(el('p', [change.effective, change.score + '/' + change.maximum, change.reason].filter(Boolean).join(' · ')));
        return item;
      }));
      node.append(editForm('Corrigir avaliação', line('Novo título','name','text','required maxlength="150"') +
        (!row.agendaId ? select('Novo assunto','topic',topicOptions) : ''), 'Salvar correção', row, async data => {
          await ctx.planner.commitAurora(crypto.randomUUID(), [
            { kind: 'studyAssessments', id: row.id, before: row, fields: data, validate: validateAssessment },
          ]);
          await ctx.saved('Avaliação corrigida.');
        }));
      if (row.state === 'prevista') {
        const saveSchedule = async (data, cancel) => {
          const plan = { changes: [], legacy: [] };
          assessmentPatch(plan, row, await changeSchedule(ctx, plan, row, data.day, data.hour, cancel), ctx.today);
          await ctx.planner.commitAurora(crypto.randomUUID(), plan.changes, plan.legacy);
          await ctx.saved(cancel ? 'Avaliação cancelada.' : 'Avaliação reagendada.');
        };
        node.append(editForm('Reagendar avaliação', line('Nova data','day','date','required') +
          (row.agendaId ? line('Novo horário','hour','time','required') : ''), 'Confirmar reagendamento', row, data => saveSchedule(data, false)),
          editForm('Cancelar avaliação', '', 'Confirmar cancelamento', row, data => saveSchedule(data, true)));
      }
      if (row.state !== 'cancelada') {
        node.append(editForm('Registrar ou revisar nota', line('Nota','score','number','required min="0" step="any"') +
          line('Nota máxima','maximum','number','required min="0.01" step="any"') +
          line('Motivo da revisão','reason','text','maxlength="300"'), 'Salvar nota', row, async data => {
            if (row.day > ctx.today || row.score != null && !data.reason?.trim()) throw new UserError('Confira a data e informe o motivo se estiver revisando.');
            const plan = { changes: [] };
            assessmentPatch(plan, row, { ...points(data.score, data.maximum), state: row.score == null ? 'realizada' : 'revisada' }, ctx.today, data.reason);
            await ctx.planner.commitAurora(crypto.randomUUID(), plan.changes);
            await ctx.saved('Nota salva.');
          }));
      }
      return node;
    }),
    ...(topics.length ? [editor(addFields, 'Cadastrar avaliação', { day: ctx.today }, async data => {
      await ctx.planner.save('studyAssessments', { ...data, state: 'prevista', score: null, maximum: null }, undefined, validateAssessment);
      await ctx.saved('Avaliação cadastrada.');
    })] : []));
}
