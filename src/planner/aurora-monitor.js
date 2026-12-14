import { approvedContext } from './context-memory.js';
import { dayInZone, localDateTime, nextDay } from '../domain.js';
import { periodStart } from './evolution.js';
import { agendaReminder, reminderPending } from './reminder-rules.js';
import { goalProgress, dependencies } from './rules.js';
import { cashProjection } from '../life/views.js';
import { cents } from '../life/operations.js';

export function checkWindow(now, zone, preferences) {
  if (!preferences?.enabled) return null;
  const today = dayInZone(now, zone);
  if (localDateTime(now, zone).slice(11) < (preferences.at || '09:00')) return null;
  return { today, key: preferences.frequency === 'semanal' ? 'semana:' + periodStart(today, 'semana') : 'dia:' + today };
}

export function evaluateAurora(input, prefs, today) {
  const alerts = [];
  const week = periodStart(today, 'semana');
  const month = today.slice(0, 7);
  let horizon = today;
  for (let day = 0; day < prefs.lead; day++) horizon = nextDay(horizon);
  const due = day => day && day >= today && day <= horizon;
  const priority = new Set(['orcamento', 'saldo', 'vencimentos', 'estudos-prazo', 'saude', 'metas', 'projetos']);
  const add = (domain, period, message) => {
    if (prefs.priority === 'prioritarios' && !priority.has(domain)) return;
    alerts.push({ key: domain + ':' + period, message });
  };
  const targets = new Set(prefs.areas ?? []);
  if (targets.has('financas')) {
    const spent = input.movements.filter(row => row.type === 'despesa' && row.status === 'realizado' && row.date?.startsWith(month + '-') && row.date <= today)
      .reduce((sum, row) => sum + cents(row.value), 0);
    const day = Number(today.slice(8));
    const days = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5,7)), 0)).getUTCDate();
    const projected = Math.round(spent * days / day);
    if (prefs.budget > 0 && (spent * 100 >= cents(prefs.budget) * prefs.limit || projected > cents(prefs.budget))) {
      add('orcamento', month, Math.round(spent * 100 / cents(prefs.budget)) + '% do orçamento usado. O ritmo atual projeta ' + Math.round(projected * 100 / cents(prefs.budget)) + '% no fechamento. Revise uma categoria variável antes de assumir novas despesas.');
    }
    const cash = cashProjection({ movements: input.movements, bills: input.bills, obligations: input.obligations }, month);
    if (prefs.opening !== null && Number.isFinite(prefs.opening) && cents(prefs.opening) + cash.total < 0) {
      add('saldo', month, 'As previsões registradas indicam risco de saldo insuficiente no fechamento.');
    }
    if ([...input.bills, ...input.obligations].some(row => row.status === 'previsto' && due(row.due))) {
      add('vencimentos', week, 'Há contas ou obrigações previstas com vencimento próximo.');
    }
  }
  if (targets.has('leitura')) {
    const year = Number(today.slice(0, 4));
    const target = input.readingGoals.find(row => row.year === year);
    const count = input.books.filter(row => row.kind === 'livro' && row.state === 'concluido' && row.finished?.startsWith(year + '-')).length;
    const elapsed = Math.floor((Date.parse(today) - Date.UTC(year,0,1)) / 86400000) + 1;
    const total = (Date.UTC(year + 1,0,1) - Date.UTC(year,0,1)) / 86400000;
    if (prefs.reading > 0) {
      const readThisMonth = input.books.filter(row => row.kind === 'livro' && row.state === 'concluido' && row.finished?.startsWith(month + '-')).length;
      const day = Number(today.slice(8));
      const length = new Date(Date.UTC(year, Number(today.slice(5,7)), 0)).getUTCDate();
      if (day >= 7 && readThisMonth < Math.floor(prefs.reading * day / length)) {
        add('leitura-mes', month, readThisMonth + ' livro(s) concluído(s) para a meta mensal de ' + prefs.reading + '.');
      }
    }
    if (target && elapsed >= 28 && count < Math.floor(target.target * elapsed / total)) {
      add('leitura', month, count + ' livro(s) concluído(s) para a meta anual de ' + target.target + '. Revise o ritmo de leitura.');
    }
  }
  if (targets.has('estudos')) {
    const upcoming = input.sessions.some(row => due(row.deadline)) || input.topics.some(row => !row.done && due(row.deadline));
    if (upcoming) add('estudos-prazo', week, 'Há prazos de estudos próximos. Reserve tempo para revisão.');
    const sessions = input.sessions.filter(row => row.day >= week && row.day <= today);
    if (sessions.length && prefs.study > 0) {
      const minutes = sessions.reduce((sum, row) => sum + row.minutes, 0);
      const day = (new Date(today + 'T00:00Z').getUTCDay() + 6) % 7 + 1;
      if (day >= 3 && minutes < prefs.study * day / 7) add('estudos-ritmo', week, 'A carga de estudos registrada está abaixo do ritmo semanal planejado.');
    }
  }
  if (targets.has('habitos')) {
    const missed = input.records.filter(row => row.data >= week && row.data <= today && row.status === 'nao_concluido').length;
    if (missed >= prefs.habit) add('habitos', week, missed + ' hábito(s) marcado(s) como não realizado(s) na semana. Considere encaixar a próxima ocorrência num horário já livre na agenda.');
  }
  if (targets.has('saude') && input.encounters.some(row => row.status === 'previsto' && due(row.date))) {
    add('saude', week, 'Você tem um compromisso pessoal de saúde próximo.');
  }
  if (targets.has('autocuidado') && input.care.some(row => row.status === 'previsto' && due(row.date))) {
    add('autocuidado', week, 'Há rotinas de autocuidado previstas nos próximos dias.');
  }
  if (targets.has('lembretes') && input.reminders.some(row => !row.source?.startsWith('habito:') && reminderPending(agendaReminder(row, input.events ?? [], input.zone), today, input.reminderMarks ?? []))) {
    add('lembretes', today, 'Há lembretes previamente definidos para hoje.');
  }
  if (targets.has('projetos')) {
    const open = input.tasks.filter(row => !['concluida','cancelada','arquivada'].includes(row.state));
    const blocked = open.some(row => dependencies(row).some(id => !input.tasks.some(task => task.id === id && task.state === 'concluida')));
    const excess = input.projects.some(project => project.budget !== null && input.tasks.filter(row => row.project === project.id && !['arquivada','cancelada'].includes(row.state))
      .reduce((sum, row) => sum + (row.cost ?? 0), 0) > project.budget);
    if (open.some(row => row.deadline && row.deadline <= horizon) || blocked || excess) {
      add('projetos', week, open.filter(row => row.deadline && row.deadline < today).length + ' tarefa(s) atrasada(s). ' + (blocked ? 'Revise primeiro as dependências em aberto. ' : '') + (excess ? 'Reveja o custo previsto antes de assumir novas tarefas.' : 'Reserve tempo para o próximo prazo.'));
    }
  }
  if (targets.has('metas') && input.goals.some(goal => {
    if (goal.state !== 'ativa' || !due(goal.deadline)) return false;
    const result = goalProgress(goal, { logs: input.progress, tasks: input.tasks, records: input.records, habits: input.habits, workouts:input.workouts, today });
    return result.value !== null && result.target > 0 && result.value < result.target;
  })) add('metas', week, 'Há metas ativas com prazo próximo e progresso abaixo do alvo. Divida o trabalho restante em etapas ou revise o prazo conforme a agenda.');
  if (targets.has('agenda') && input.events.some(row => !row.arquivado && row.status === 'agendado' && due(dayInZone(new Date(row.inicio), input.zone)))) {
    add('agenda', today, 'Há compromissos agendados nos próximos dias.');
  }
  return alerts;
}

export const alertAreas = {
  financas: 'Finanças', leitura: 'Leitura', estudos: 'Estudos', habitos: 'Hábitos', saude: 'Saúde',
  autocuidado: 'Autocuidado', lembretes: 'Lembretes', projetos: 'Projetos', metas: 'Metas', agenda: 'Agenda',
};
export const defaultAlerts = { enabled: false, frequency: 'diaria', at: '09:00', budget: null, opening: null,
  limit: 80, lead: 3, study: 0, habit: 3, reading: 0, priority: 'todos', areas: Object.keys(alertAreas) };

export async function getMonitorPreferences(ctx) {
  const { planner } = ctx;
  const manual = (await planner.list('auroraPreferences'))[0];
  const personal = ctx.personal?.configured ? ctx.personal : null;
  if (personal?.proactivity === 'desligada') return null;
  const memory = manual?.enabled || personal ? approvedContext(await planner.list('auroraMemory')) : {};
  return manual ?? (personal && { ...defaultAlerts, enabled: true,
    frequency: personal.proactivity === 'discreta' ? 'semanal' : 'diaria', at: memory.time || defaultAlerts.at });
}

export async function runAuroraCheck(ctx, now = new Date()) {
  const { planner, store, zone } = ctx;
  const preferences = await getMonitorPreferences(ctx);
  const memory = preferences?.enabled ? approvedContext(await planner.list('auroraMemory')) : {};

  const window = checkWindow(now, zone, preferences);
  if (!window) return false;
  const previous = await planner.list('auroraAlerts');
  if (previous.some(row => row.window === window.key)) return false;
  const types = {
    movements: ['movimentacoes','financeiro'], bills: ['contas','financeiro'], obligations: ['obrigacoes','financeiro'],
    books: ['books','biblioteca'], readingGoals: ['readingGoals','biblioteca'], sessions: ['sessions','estudos'],
    topics: ['topics','estudos'], encounters: ['atendimentos','saude'], care: ['cuidados','beleza'],
    reminders: ['reminders','lembretes'], reminderMarks: ['reminderMarks','lembretes'], tasks: ['tasks','projetos'], projects: ['projects','projetos'],
    goals: ['goals','metas'], progress: ['progress','metas'], workouts:['treinos','fitness'],
  };
  const core = { habits: ['habitos','habitos'], records: ['habitos_registros','habitos'], events: ['agenda','agenda'] };
  const read = (entries, source) => Promise.all(Object.entries(entries).map(async ([key, [kind, route]]) =>
    [key, ctx.enabledModules.includes(route) ? await source.list(kind) : []]));
  const data = Object.fromEntries([...await read(types, planner), ...await read(core, store)]);
  if (!ctx.enabledModules.includes('fitness')) delete data.workouts;
  const seen = new Set(previous.flatMap(row => row.keys));
  const candidates = evaluateAurora({ ...data, zone }, preferences, window.today).filter(row => !seen.has(row.key));
  const focusGroups = { financas: ['orcamento','saldo','vencimentos'], estudos: ['estudos-prazo','estudos-ritmo'], leitura: ['leitura','leitura-mes'] };
  const preferred = new Set(focusGroups[memory.focus] ?? [memory.focus]);
  const score = row => Number(preferred.has(row.key.split(':')[0]));
  candidates.sort((a, b) => score(b) - score(a));
  return planner.saveAuroraAlerts(window.key, candidates);
}
