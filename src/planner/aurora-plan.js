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
  const query = normalize(command).replace(/^aurora[,!]?\s+/,'').replace(/[?!.]+$/,'');
  const period = /^(?:balanco|resumo) (diario|semanal|mensal|trimestral|anual)$/.exec(query)?.[1];
  if (period) return { type: 'balanco', period, confirm: false };
  const range = /^(?:(?:resumo|balanco) (?:de|d[ae]) |como foi (?:o |a )?)(ontem|hoje|esta semana|essa semana|esse mes|este mes|semana|mes)$/.exec(query)?.[1];
  if (range === 'hoje') return { type: 'resumo_hoje', confirm: false };
  if (range === 'ontem') return { type: 'balanco', period: 'diario', previousDay: true, confirm: false };
  if (range) return { type: 'balanco', period: range.endsWith('semana') ? 'semanal' : 'mensal', confirm: false };
  const reflection = command.match(/^registrar reflex[ãa]o\s*:\s*(.+)$/iu);
  if (reflection) return { type: 'registrar_reflexao', text: reflection[1].trim(), confirm: true, id: crypto.randomUUID() };
  return null;
}

const quantity = (value,singular,plural) => value + ' ' + (value === 1 ? singular : plural);

export async function applyPlan(ctx, action, confirmed = false) {
  if (!ctx.planner) throw new UserError('Comando indisponível nesta configuração.');
  if (action.confirm && !confirmed) throw new UserError('Confirme a operação antes de salvar.');
  if (action.type === 'balanco') {
    const end = action.previousDay ? new Date(Date.parse(ctx.today) - 86400000).toISOString().slice(0,10) : ctx.today;
    const period = { semanal: 'semana', mensal: 'mes', trimestral: 'trimestre', anual: 'ano' }[action.period];
    const start = period ? periodStart(end, period) : end;
    const between = day => day >= start && day <= end;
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
    const schedule = habitSummary(definitions, observed, start, end, ctx.zone);
    const report = evolutionComparison({ goals,logs,projects,tasks,history,sessions,books,wins,career,workouts }, end, period ?? 'dia');
    const productivity = report.current;
    const minutes = productivity.minutes;
    const water = hydration.filter(row => !row.archived && between(row.date)).reduce((s, row) => s + row.volume, 0);
    const winsCount = productivity.wins;
    const { style } = personalContext({ personal: ctx.personal, preferences: (await ctx.planner.list('auroraPreferences'))[0] });
    const summary = (observed.length ? quantity(done,'hábito concluído','hábitos concluídos') + ' · ' + quantity(missed,'não realizado','não realizados') : 'Hábitos sem registro') +
      ' · ' + minutes + ' min de estudo registrados · ' + water + ' ml registrados · ' + quantity(winsCount,'conquista','conquistas') +
      (ctx.enabledModules.includes('biblioteca') ? ' · ' +
        quantity(productivity.books,'livro concluído','livros concluídos') : '') +
      (definitions.length ? ' · ' + quantity(schedule.nao_registrado,'ocorrência sem registro','ocorrências sem registro') + ' · ' + schedule.nao_programado + ' fora da programação' : '') +
      (ctx.enabledModules.includes('metas') ? ' · ' + quantity(productivity.achieved,'meta concluída','metas concluídas') + ' · ' +
        quantity(productivity.progress,'lançamento de progresso','lançamentos de progresso') : '') +
      (ctx.enabledModules.includes('projetos') ? ' · ' + quantity(productivity.projects,'projeto concluído','projetos concluídos') + ' · ' +
        quantity(productivity.tasks,'tarefa concluída','tarefas concluídas') + (productivity.overdue ?
          ' · ' + quantity(productivity.overdue,'tarefa em atraso','tarefas em atraso') + ' no fim do período. Revise prioridades e dependências antes de reagendar.' : '') : '') +
      (ctx.enabledModules.includes('estudos') ? ' · ' + quantity(productivity.career,'registro de carreira','registros de carreira') + ' · ' +
        quantity(productivity.missed,'dia sem estudo informado','dias sem estudo informados') : '') +
      (ctx.enabledModules.includes('fitness') ? (productivity.training ? ' · ' + quantity(productivity.trainingDays,'dia com treino realizado','dias com treino realizado') : ' · Atividade Física sem registro no período') : '') +
      comparisonLines(report,ctx.enabledModules).map(line => ' · ' + line).join('');
    if (action.previousDay) return end + ' · ' + summary;
    if (style === 'acolhedor') return 'Veja como foi o período. ' + summary;
    if (style === 'detalhado') return start + ' a ' + end + ' — ' + summary;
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
    return [quantity(today.length,'compromisso','compromissos') + ' hoje', water + ' ml registrados',
      ...(ctx.enabledModules.includes('habitos') ? [recorded.length ? quantity(recorded.filter(row => row.status === 'concluido').length,'hábito concluído','hábitos concluídos') : 'Hábitos sem registro'] : []),
      ...(ctx.enabledModules.includes('checklists') ? [quantity(checked,'item marcado','itens marcados')] : []),
      ...(ctx.enabledModules.includes('lembretes') ? [quantity(pending.length,'lembrete pendente','lembretes pendentes')] : []),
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
