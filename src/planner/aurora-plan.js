import { materializeAgenda } from './agenda-rules.js';
import { personalContext } from './conversation-context.js';
import { normalize, dayInZone } from '../domain.js';
import { UserError } from '../errors.js';
import { habitSummary, periodStart, evolutionComparison, comparisonLines } from './evolution.js';
import { agendaReminder, reminderPending } from './reminder-rules.js';
import { lifeFields } from '../life/operations.js';

export const auroraContract = Object.freeze({
  version: 1,
  actions: ['resumo_hoje', 'registrar_reflexao'],
  modalities: ['text', 'system-dictation'],
});

export function interpretPlan(input) {
  const command = input.trim();
  const period = /^balanco (diario|semanal|mensal|trimestral|anual)$/.exec(normalize(command))?.[1];
  if (period) return { type: 'balanco', period, confirm: false };
  if (normalize(command) === 'resumo de hoje') return { type: 'resumo_hoje', confirm: false };
  const reflection = command.match(/^registrar reflex[ãa]o\s*:\s*(.+)$/iu);
  if (reflection) return { type: 'registrar_reflexao', text: reflection[1].trim(), confirm: true, id: crypto.randomUUID() };
  return null;
}

export async function applyPlan(ctx, action, confirmed = false) {
  if (!ctx.planner) throw new UserError('Comando indisponível nesta configuração.');
  if (action.confirm && !confirmed) throw new UserError('Confirme a operação antes de salvar.');
  if (action.type === 'balanco') {
    const period = { semanal: 'semana', mensal: 'mes', trimestral: 'trimestre', anual: 'ano' }[action.period];
    const start = period ? periodStart(ctx.today, period) : ctx.today;
    const between = day => day >= start && day <= ctx.today;
    const core = (route, collection) => ctx.enabledModules.includes(route) ? ctx.store.list(collection) : [];
    const local = (route, collection) => ctx.enabledModules.includes(route) ? ctx.planner.list(collection) : [];
    const [habits, definitions, wins, sessions, hydration, books, goals, logs, projects, tasks, history, career, workouts] = await Promise.all([
      core('habitos', 'habitos_registros'), core('habitos', 'habitos'), core('conquistas', 'conquistas'),
      local('estudos', 'sessions'), local('fitness', 'hidratacao'), local('biblioteca', 'books'),
      local('metas', 'goals'), local('metas', 'progress'), local('projetos', 'projects'), local('projetos', 'tasks'),
      ctx.enabledModules.some(route => ['metas','projetos','estudos'].includes(route)) ? ctx.planner.list('auroraHistory') : [],
      local('estudos','careerRecords'), local('fitness','treinos'),
    ]);
    const observed = habits.filter(row => between(row.data));
    const done = observed.filter(row => row.status === 'concluido').length;
    const missed = observed.filter(row => row.status === 'nao_concluido').length;
    const schedule = habitSummary(definitions, observed, start, ctx.today, ctx.zone);
    const report = evolutionComparison({ goals,logs,projects,tasks,history,sessions,books,wins,career,workouts }, ctx.today, period ?? 'dia');
    const productivity = report.current;
    const minutes = productivity.minutes;
    const water = hydration.filter(row => !row.archived && between(row.date)).reduce((s, row) => s + row.volume, 0);
    const winsCount = productivity.wins;
    const { style } = personalContext({ personal: ctx.personal, preferences: (await ctx.planner.list('auroraPreferences'))[0] });
    const summary = (observed.length ? done + ' hábito(s) concluído(s) · ' + missed + ' não realizado(s)' : 'Hábitos sem registro') +
      ' · ' + minutes + ' min de estudo registrados · ' + water + ' ml registrados · ' + winsCount + ' conquista(s)' +
      (ctx.enabledModules.includes('biblioteca') ? ' · ' +
        productivity.books + ' livro(s) concluído(s)' : '') +
      (definitions.length ? ' · ' + schedule.nao_registrado + ' ocorrência(s) sem registro · ' + schedule.nao_programado + ' fora da programação' : '') +
      (ctx.enabledModules.includes('metas') ? ' · ' + productivity.achieved + ' meta(s) concluída(s) · ' +
        productivity.progress + ' lançamento(s) de progresso' : '') +
      (ctx.enabledModules.includes('projetos') ? ' · ' + productivity.projects + ' projeto(s) concluído(s) · ' +
        productivity.tasks + ' tarefa(s) concluída(s)' + (productivity.overdue ?
          ' · ' + productivity.overdue + ' tarefa(s) hoje em atraso. Revise prioridades e dependências antes de reagendar.' : '') : '') +
      (ctx.enabledModules.includes('estudos') ? ' · ' + productivity.career + ' registro(s) de carreira · ' +
        productivity.missed + ' dia(s) sem estudo informado(s)' : '') +
      (ctx.enabledModules.includes('fitness') ? (productivity.training ? ' · ' + productivity.trainingDays + ' dia(s) com treino realizado' : ' · Atividade Física sem registro no período') : '') +
      comparisonLines(report,ctx.enabledModules).map(line => ' · ' + line).join('');
    if (style === 'acolhedor') return 'Veja como foi o período. ' + summary;
    if (style === 'detalhado') return start + ' a ' + ctx.today + ' — ' + summary;
    return summary;
  }
  if (action.type === 'resumo_hoje') {
    await materializeAgenda(ctx);
    const events = ctx.enabledModules.includes('agenda') ? await ctx.store.list('agenda') : [];
    const today = events.filter(row => dayInZone(new Date(row.inicio), ctx.zone) === ctx.today && row.status !== 'cancelado' && !row.arquivado);
    const hydration = ctx.enabledModules.includes('fitness') ? await ctx.planner.list('hidratacao') : [];
    const get = (route, table) => ctx.enabledModules.includes(route) ? ctx.planner.list(table) : [];
    const [reminders, reminderMarks, lists, checklistItems, checklistMarks] = await Promise.all([
      get('lembretes', 'reminders'), get('lembretes', 'reminderMarks'), get('checklists', 'checklists'),
      get('checklists', 'checklistItems'), get('checklists', 'checklistMarks'),
    ]);
    const pending = reminders.filter(row => !row.source?.startsWith('habito:') && reminderPending(agendaReminder(row, events, ctx.zone), ctx.today, reminderMarks));
    const activeLists = new Set(lists.filter(row => !row.archived).map(row => row.id));
    const activeItems = new Set(checklistItems.filter(row => !row.archived && activeLists.has(row.list)).map(row => row.id));
    const checked = checklistMarks.filter(row => row.date === ctx.today && row.done && activeItems.has(row.item)).length;
    const habits = ctx.enabledModules.includes('habitos') ? await ctx.store.list('habitos_registros') : [];
    const recorded = habits.filter(row => row.data === ctx.today);
    const water = hydration.filter(row => row.date === ctx.today && !row.archived).reduce((n, row) => n + row.volume, 0);
    return [today.length + ' compromisso(s) hoje', water + ' ml registrados',
      ...(ctx.enabledModules.includes('habitos') ? [recorded.length ? recorded.filter(row => row.status === 'concluido').length + ' hábito(s) concluído(s)' : 'Hábitos sem registro'] : []),
      ...(ctx.enabledModules.includes('checklists') ? [checked + ' item(ns) marcado(s)'] : []),
      ...(ctx.enabledModules.includes('lembretes') ? [pending.length + ' lembrete(s) pendente(s)'] : []),
    ].join(' · ') + '.';
  }
  if (action.type !== 'registrar_reflexao' || !ctx.enabledModules.includes('pessoal')) throw new UserError('Comando indisponível.');
  if (!confirmed) throw new UserError('Confirme a operação antes de salvar.');
  const fields = await lifeFields('diario', {
    name: 'Reflexão da ' + (ctx.personal?.assistant ?? 'Aurora'), type: 'reflexao', date: ctx.today, mood: 'sem_registro', note: action.text,
  });
  await ctx.planner.recordAction('diario', fields, action.type, action.id);
  return 'Reflexão guardada no diário.';
}
