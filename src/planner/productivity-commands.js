import { proposeProjectReplan } from './project-replan.js';
import { periodStart } from './evolution.js';
import { nextDay, normalize, toInstant } from '../domain.js';
import { UserError } from '../errors.js';
import { goalModes, goalProgress, goalStates, number, priorities, projectStates, taskDependency, taskStates } from './rules.js';
import { taskEventState } from './task-agenda.js';

const kinds = { meta: ['goals','metas'], projeto: ['projects','projetos'], tarefa: ['tasks','projetos'] };
const state = {
  meta: { concluir: 'concluida', pausar: 'pausada', reativar: 'ativa', arquivar: 'arquivada', cancelar: 'cancelada' },
  projeto: { concluir: 'concluido', pausar: 'pausado', reativar: 'em_andamento', arquivar: 'arquivado' },
  tarefa: { concluir: 'concluida', reativar: 'aberta', arquivar: 'arquivada', cancelar: 'cancelada' },
};
const states = { meta: goalStates, projeto: projectStates, tarefa: taskStates };

export function productivityCommand(text) {
  const correction = /^corrigir progresso da meta\s*:\s*(.+)$/iu.exec(text);
  if (correction) return { type: 'productivity', verb: 'corrigir-progresso', target: 'meta', input: correction[1] };
  const summary = /^balanco (semanal|mensal|anual) de (metas|projetos)$/.exec(normalize(text));
  if (summary) return { type: 'productivity', period: summary[1], target: summary[2] === 'metas' ? 'meta' : 'projeto' };
  const match = /^(criar|consultar|editar|corrigir|concluir|pausar|reativar|arquivar|cancelar|progresso|vincular|planejar|replanejar)\s+(meta|projeto|tarefa)\s*:\s*(.+)$/iu.exec(text);
  return match ? { type: 'productivity', verb: normalize(match[1]), target: normalize(match[2]), input: match[3] } : null;
}

function date(value, today) {
  if (normalize(value) === 'hoje') return today;
  if (normalize(value) === 'amanha') return nextDay(today);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value) return value;
  throw new UserError('Informe um prazo com data válida.');
}

function unique(rows, name) {
  const results = rows.filter(row => normalize(row.name) === normalize(name ?? ''));
  if (results.length !== 1) throw new UserError('Identifique um único registro pelo nome exato.');
  return results[0];
}

function options(values) {
  const fields = Object.create(null);
  for (const entry of values) {
    const index = entry.indexOf('=');
    const key = index > 0 ? normalize(entry.slice(0, index)) : '';
    if (!key || Object.hasOwn(fields, key)) throw new UserError('Use campo=valor sem repetir campos.');
    fields[key] = entry.slice(index + 1).trim();
  }
  return fields;
}

async function projected(planner, plan, kind) {
  const rows = new Map((await planner.list(kind)).map(row => [row.id, row]));
  for (const patch of plan.changes.filter(item => item.kind === kind)) rows.set(patch.id, { ...rows.get(patch.id), ...patch.fields, id: patch.id });
  return [...rows.values()];
}

export async function prepareProductivity(ctx, action, plan) {
  const { verb, target } = action;
  const [kind, route] = kinds[target];
  if (!ctx.enabledModules.includes(route)) throw new UserError('Ative o módulo antes de alterar o registro.');
  if (action.period) {
    const calendar = { semanal: 'semana', mensal: 'mes', anual: 'ano' };
    const begin = periodStart(ctx.today, calendar[action.period]);
    const between = day => day && day >= begin && day <= ctx.today;
    const primary = await projected(ctx.planner, plan, kind);
    const details = await projected(ctx.planner, plan, target === 'meta' ? 'progress' : 'tasks');
    const history = (await projected(ctx.planner, plan, 'auroraHistory')).filter(row =>
      row.action === 'productivity_state' && row.entity === target && row.transition === 'concluir');
    const withHistory = new Set(history.map(row => row.target));
    const count = history.filter(row => between(row.effective)).length +
      primary.filter(row => !withHistory.has(row.id) && between(row.completedDay)).length;
    const observed = details.filter(row => between(target === 'meta' ? row.date : row.completedDay)).length;
    (plan.reads ??= []).push(begin + ' a ' + ctx.today + ' · ' + count + ' conclusão(ões) datada(s) · ' +
      observed + (target === 'meta' ? ' lançamento(s) de progresso informado' : ' tarefa(s) com conclusão datada'));
    return;
  }
  const parts = action.input.split('|').map(value => value.trim());
  const projectName = target === 'tarefa' ? parts.shift() : null;
  const name = parts.shift();
  if (!name || name.length > 150) throw new UserError('Informe um título válido.');
  const fields = options(parts);
  const projects = await projected(ctx.planner, plan, 'projects');
  const project = projectName ? unique(projects, projectName) : null;
  const all = kind === 'projects' ? projects : await projected(ctx.planner, plan, kind);
  const rows = project ? all.filter(row => row.project === project.id) : all;
  const current = verb === 'criar' ? null : unique(rows, name);
  const changes = {};
  let validate;
  if (verb === 'replanejar' && target === 'projeto') {
    if (!ctx.enabledModules.includes('agenda') || !ctx.planner.canCommitMixed ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.hora ?? '') || !fields.minutos ||
        Object.keys(fields).some(key => !['hora','minutos'].includes(key))) {
      throw new UserError('Use o ambiente autenticado e informe hora=HH:MM e minutos para a disponibilidade diária.');
    }
    const minutes = number(fields.minutos, { min: 5, max: 240, integer: true });
    const tasks = await projected(ctx.planner, plan, 'tasks');
    const agenda = await ctx.store.list('agenda');
    const filter = { project: 'projetos:' + current.id, type: 'despesa', status: 'realizado' };
    const expenses = ctx.enabledModules.includes('financeiro') ? (await ctx.planner.list('movimentacoes')).filter(row =>
      Object.entries(filter).every(([key, value]) => row[key] === value)) : [];
    const result = proposeProjectReplan({ project: current, tasks, agenda, expenses, today: ctx.today, zone: ctx.zone, hour: fields.hora, minutes });
    (plan.reads ??= []).push(result.reason);
    if (!result.moves.length) return;
    plan.requiresConfirmation = true;
    plan.steps.push(result.reason);
    const stored = (await ctx.planner.list('projects')).find(row => row.id === current.id);
    if (stored) (plan.checks ??= []).push({ kind: 'projects', before: stored });
    if (ctx.enabledModules.includes('financeiro')) (plan.checks ??= []).push({ kind: 'movimentacoes', filter, rows: expenses });
    for (const move of result.moves) {
      await prepareProductivity(ctx, { target: 'tarefa', verb: 'editar',
        input: current.name + ' | ' + move.task.name + ' | prazo=' + move.day + ' | hora=' + move.hour }, plan);
      const event = plan.legacy.at(-1);
      if (event?.id === move.task.id) event.fields.fim = new Date(Date.parse(event.fields.inicio) + minutes * 60000).toISOString();
      plan.steps.push(move.task.deadline + ' → ' + move.day + ' às ' + move.hour);
    }
    return;
  }
  if (verb === 'planejar' && target === 'meta') {
    if (!ctx.enabledModules.includes('projetos') || Object.keys(fields).some(key => !['projeto','etapas'].includes(key))) {
      throw new UserError('Ative Projetos e informe apenas projeto e etapas para revisar o plano.');
    }
    const title = fields.projeto || 'Plano · ' + current.name;
    const stages = fields.etapas ? fields.etapas.split(',').map(item => item.trim()) :
      ['Definir critério de conclusão', 'Identificar recursos necessários', 'Executar primeira etapa', 'Revisar resultado'];
    if (!stages.length || stages.length > 5 || stages.some(item => !item || item.length > 150) ||
        new Set(stages.map(normalize)).size !== stages.length) throw new UserError('Informe de uma a cinco etapas distintas.');
    const candidates = projects.filter(row => normalize(row.name) === normalize(title));
    if (candidates.length > 1) throw new UserError('Identifique um único projeto existente.');
    if (!candidates.length) await prepareProductivity(ctx, { target: 'projeto', verb: 'criar', input: title }, plan);
    await prepareProductivity(ctx, { target: 'meta', verb: 'vincular', input: name + ' | projeto=' + title }, plan);
    for (const [index, stage] of stages.entries()) {
      const dependency = index > 0 ? ' | depende de=' + stages[index - 1] : '';
      await prepareProductivity(ctx, { target: 'tarefa', verb: 'criar', input: title + ' | ' + stage + dependency }, plan);
    }
    plan.requiresConfirmation = true;
    plan.steps.push('Nenhum prazo, prioridade, responsável ou orçamento será presumido.');
    return;
  }
  if (verb === 'consultar') {
    if (Object.keys(fields).length) throw new UserError('A consulta usa o nome exato.');
    let result = [current.name, states[target][current.state], current.deadline && 'prazo ' + current.deadline].filter(Boolean);
    if (target === 'meta') {
      const tasks = ctx.enabledModules.includes('projetos') ? await projected(ctx.planner, plan, 'tasks') : [];
      const [habits, records] = ctx.enabledModules.includes('habitos')
        ? await Promise.all([ctx.store.list('habitos'), ctx.store.list('habitos_registros')]) : [[],[]];
      const logs = await projected(ctx.planner, plan, 'progress');
      const progress = goalProgress(current, { logs, tasks, records, habits, today: ctx.today });
      result.push((['manual','numerico'].includes(current.mode) ? 'Progresso informado' : 'Progresso calculado') +
        ' · ' + progress.value + ' de ' + progress.target + ' ' + (progress.unit ?? ''));
    } else if (target === 'projeto') {
      const tasks = (await projected(ctx.planner, plan, 'tasks')).filter(row => row.project === current.id);
      const overdue = tasks.filter(row => row.deadline && row.deadline < ctx.today && ['aberta','em_andamento'].includes(row.state));
      result.push(tasks.filter(row => row.state === 'concluida').length + '/' + tasks.length + ' tarefas concluídas',
        overdue.length + ' em atraso');
      if (overdue.length) result.push('Revise o prazo ou divida em etapas: ' + overdue.slice(0, 3).map(row => row.name).join(', '));
    }
    (plan.reads ??= []).push(result.join(' · '));
    return;
  }
  if (verb === 'corrigir-progresso' && ['manual','numerico'].includes(current.mode)) {
    if (!fields.data || !fields.valor || !fields.motivo || Object.keys(fields).length !== 3) {
      throw new UserError('Informe data, valor e motivo da correção.');
    }
    const day = date(fields.data, ctx.today);
    if (day > ctx.today) throw new UserError('A correção deve indicar uma data passada ou hoje.');
    const found = (await projected(ctx.planner, plan, 'progress')).filter(row => row.goal === current.id && row.date === day);
    const corrected = new Set(found.map(row => row.correctionOf).filter(Boolean));
    const active = found.filter(row => !corrected.has(row.id));
    if (active.length !== 1) throw new UserError('Identifique uma data com um único lançamento ativo.');
    const [original] = active;
    plan.requiresConfirmation = true;
    plan.changes.push({ kind: 'progress', id: crypto.randomUUID(), before: null,
      fields: { goal: current.id, date: day, correctionOf: original.id,
        value: number(fields.valor.replace(',', '.'), { max: current.mode === 'manual' ? 100 : Infinity }), note: fields.motivo.slice(0, 1000) },
      validate: (_, list) => {
        if (list('progress').some(row => row.correctionOf === original.id)) throw new UserError('O lançamento já foi corrigido em outra sessão.');
      } });
    plan.steps.push('Corrigir progresso · ' + name + ' · ' + day);
    return;
  }
  if (verb === 'progresso' && target === 'meta' && ['manual','numerico'].includes(current.mode) && Object.keys(fields).length === 1) {
    plan.changes.push({ kind: 'progress', id: crypto.randomUUID(), before: null,
      fields: { goal: current.id, date: ctx.today, value: number((fields.valor ?? '').replace(',', '.'), { max: current.mode === 'manual' ? 100 : Infinity }), note: '' } });
    plan.steps.push('Registrar progresso · ' + name);
    return;
  }
  if (verb === 'vincular' && target === 'meta' && ctx.enabledModules.includes('projetos') && fields.projeto && Object.keys(fields).length === 1) {
    const linked = unique(projects, fields.projeto);
    changes.projects = [...new Set([...(current.projects ?? []), linked.id])];
    validate = (_, list) => { if (!list('projects').some(row => row.id === linked.id)) throw new UserError('O projeto deixou de estar disponível.'); };
  } else if (state[target][verb]) {
    if (Object.keys(fields).length) throw new UserError('Confira os campos da alteração de situação.');
    changes.state = state[target][verb];
    if (verb === 'concluir') {
      changes.completedDay = ctx.today;
      if (target === 'projeto') validate = (_, list) => {
        if (list('tasks').some(task => task.project === current.id && ['aberta','em_andamento'].includes(task.state))) {
          throw new UserError('Conclua ou reorganize as tarefas em aberto antes de concluir o projeto.');
        }
      };
    }
    plan.requiresConfirmation ||= ['arquivar','cancelar','concluir'].includes(verb) && target !== 'tarefa';
  } else if (['criar','editar','corrigir'].includes(verb)) {
    if (!current) Object.assign(changes, { name, createdDay: ctx.today, deadline: '', ...(target === 'meta'
      ? { mode: 'manual', target: 100, unit: '%', projects: [], habits: [], state: 'ativa' }
      : target === 'projeto' ? { state: 'planejado', priority: 'normal', budget: null, owner: '' }
      : { project: project.id, state: 'aberta', priority: 'normal', owner: '', dependencies: [], cost: null }) });
    for (const [key, raw] of Object.entries(fields)) {
      if (key === 'nome' && raw && raw.length <= 150) changes.name = raw;
      else if (key === 'prazo') changes.deadline = date(raw, ctx.today);
      else if (key === 'responsavel' && target !== 'meta' && raw.length <= 80) changes.owner = raw;
      else if (key === 'prioridade' && target !== 'meta' && Object.hasOwn(priorities, normalize(raw))) changes.priority = normalize(raw);
      else if (key === 'orcamento' && target === 'projeto') changes.budget = number(raw.replace(',', '.'));
      else if (key === 'custo' && target === 'tarefa') changes.cost = number(raw.replace(',', '.'));
      else if (key === 'hora' && target === 'tarefa' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) changes.agendaTime = raw;
      else if (key === 'depende de' && target === 'tarefa') changes.dependencies = raw.split(',').map(value => unique(rows, value).id);
      else if (key === 'alvo' && target === 'meta' && !current) changes.target = number(raw.replace(',', '.'), { min: .01 });
      else if (key === 'calculo' && target === 'meta' && Object.hasOwn(goalModes, normalize(raw))) changes.mode = normalize(raw);
      else if (key === 'projetos' && target === 'meta' && ctx.enabledModules.includes('projetos')) {
        changes.projects = [...new Set(raw.split(',').map(value => unique(projects, value).id))];
      }
      else if (key === 'habitos' && target === 'meta' && ctx.enabledModules.includes('habitos')) {
        const habits = (await ctx.store.list('habitos')).map(row => ({ ...row, name: row.nome }));
        changes.habits = [...new Set(raw.split(',').map(value => unique(habits, value).id))];
      }
      else if (key === 'unidade' && target === 'meta' && !current) changes.unit = raw.slice(0, 60);
      else if (key === 'descricao') changes.description = raw.slice(0, 1000);
      else throw new UserError('Confira o campo ' + key + '.');
    }
    if (target === 'meta') {
      if (!current && fields.alvo && !fields.calculo) changes.mode = 'numerico';
      const candidate = { ...current, ...changes };
      if (candidate.mode === 'habitos') {
        if (!candidate.habits?.length) throw new UserError('Vincule pelo menos um hábito.');
        changes.target = number(candidate.target, { min: 1, integer: true });
        changes.unit = 'registros';
      }
      if (candidate.mode === 'projetos' && !candidate.projects?.length) throw new UserError('Vincule um projeto para calcular por tarefas.');
      if (current && changes.mode && changes.mode !== current.mode &&
          (await projected(ctx.planner, plan, 'progress')).some(log => log.goal === current.id)) {
        throw new UserError('Crie outra meta para trocar o cálculo sem perder o histórico.');
      }
      if (candidate.mode === 'manual') { changes.unit = '%'; changes.target = 100; }
      else if (!current && candidate.mode === 'numerico' && fields.unidade === undefined) changes.unit = '';
    }
    if (current && !Object.keys(changes).length) throw new UserError('Informe os campos que deseja corrigir.');
    if (current && (changes.deadline || changes.priority)) plan.requiresConfirmation = true;
  } else throw new UserError('Operação de planejamento indisponível.');
  const id = current?.id ?? crypto.randomUUID();
  if (target === 'tarefa') {
    const task = { ...current, ...changes, id };
    validate = (row, list) => {
      if (!list('projects').some(record => record.id === project.id)) throw new UserError('Projeto indisponível.');
      taskDependency(row, list('tasks'));
    };
    if (ctx.enabledModules.includes('agenda') && task.deadline) {
      if (!ctx.planner.canCommitMixed) throw new UserError('Use a prévia autenticada para gravar tarefa e Agenda no mesmo lote.');
      const before = (await ctx.store.list('agenda')).find(event => event.id === task.id) ?? null;
      const time = task.agendaTime || '12:00';
      plan.legacy.push({ table: 'agenda', id, before, fields: { titulo: task.name, categoria: 'Projetos',
        descricao: 'Tarefa do projeto ' + project.name, inicio: toInstant(task.deadline + 'T' + time, ctx.zone),
        dia_inteiro: !task.agendaTime, status: taskEventState(task.state) } });
      changes.agendaPending = false;
    }
  }
  plan.changes.push({ kind, id, before: current, fields: changes, validate: (row, lists) => {
    if (lists(kind).some(other => other.id !== id && (!project || other.project === project.id) && normalize(other.name) === normalize(row.name))) {
      throw new UserError('Já existe um registro com esse nome.');
    }
    validate?.(row, lists);
  } });
  if (state[target][verb] && current.state !== changes.state) plan.changes.push({
    kind: 'auroraHistory', id: crypto.randomUUID(), before: null,
    fields: { action: 'productivity_state', target: id, entity: target, transition: verb,
      previousState: current.state, newState: changes.state, effective: ctx.today, date: new Date().toISOString() },
  });
  plan.steps.push(verb + ' ' + target + ' · ' + name);
}
