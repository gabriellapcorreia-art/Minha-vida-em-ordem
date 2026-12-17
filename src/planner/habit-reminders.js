import { dayInZone } from '../domain.js';
import { UserError } from '../errors.js';
import { habitScheduled } from './habit-schedule.js';
import { approvedContext } from './context-memory.js';

export const habitReminderModes = { programados: 'Todos os dias programados', semanal: 'Primeiro dia programado da semana', desligado: 'Desativado' };
const key = id => 'habito:' + id;
const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;
const offset = (day, count) => new Date(Date.parse(day) + count * 86400000).toISOString().slice(0, 10);

export function habitReminderOccurs(row, habit, day, zone, waived = () => false) {
  if (row.archived || day < row.date || row.habitMode === 'desligado' || habit.lembrete === false || waived(day) || !habitScheduled(habit, day, zone)) return false;
  if (row.habitMode === 'programados') return true;
  if (row.habitMode !== 'semanal') return false;
  const preceding = (new Date(day + 'T00:00Z').getUTCDay() + 6) % 7;
  for (let index = 1; index <= preceding; index++) {
    const earlier = offset(day, -index);
    if (earlier >= row.date && !waived(earlier) && habitScheduled(habit, earlier, zone)) return false;
  }
  return true;
}

export function reminderSuggestion({ habit, current, records, history, today, zone, proactivity }) {
  if (proactivity === 'desligada' || habit.ativo === false || habit.lembrete === false ||
      current?.habitMode !== 'programados' || current.archived || !['consolidacao','manutencao'].includes(habit.fase)) return null;
  const start = offset(today, -42);
  if (!habit.created_at || dayInZone(new Date(habit.created_at), zone) > offset(today, -28)) return null;
  const last = history.slice().reverse().find(row => row.target === key(habit.id));
  if (last && (last.action === 'habit_refused' || last.action === 'habit_restored' ||
      last.action === 'habit_snoozed' && last.until > today)) return null;
  const planned = new Set();
  for (let day = start; day < today; day = offset(day, 1)) if (habitScheduled(habit, day, zone)) planned.add(day);
  const observed = records.filter(row => row.habito_id === habit.id && planned.has(row.data));
  const done = new Set(observed.filter(row => row.status === 'concluido').map(row => row.data)).size;
  const missed = new Set(observed.filter(row => row.status === 'nao_concluido').map(row => row.data)).size;
  if (done < 14 || done < Math.ceil(planned.size * .75) || done / (done + missed) < .9) return null;
  return { mode: 'semanal', time: current.time, reason: done + ' concluído(s), ' + missed + ' explicitamente não realizado(s) e ' +
    (planned.size - done - missed) + ' dia(s) programado(s) sem conclusão ou falta registrada nos últimos 42 dias.' };
}

export async function habitReminderModels(ctx) {
  const [habits, records, reminders, history, memory] = await Promise.all([
    ctx.store.list('habitos'), ctx.store.list('habitos_registros'), ctx.planner.list('reminders'),
    ctx.planner.list('auroraHistory'), ctx.planner.list('auroraMemory'),
  ]);
  const preferred = approvedContext(memory).time;
  return habits.filter(habit => habit.ativo !== false).map(habit => {
    const current = reminders.find(row => row.source === key(habit.id)) ?? null;
    const changes = history.filter(row => row.target === key(habit.id));
    const latest = changes.slice().reverse().find(row => row.action === 'habit_changed' || row.action === 'habit_restored');
    return { habit, current, latest, lastDecision: changes.at(-1)?.id, suggestedTime: preferred ?? habit.horario?.slice(0, 5) ?? '09:00',
      proposal: reminderSuggestion({ habit, current, records, history: changes, today: ctx.today, zone: ctx.zone, proactivity: ctx.personal?.proactivity }) };
  });
}

export async function decideHabitReminder(ctx, model, decision, input = {}, approved = false) {
  if (!approved) throw new UserError('Confirme a escolha antes de salvar.');
  if (!['accept','refuse','snooze','custom','restore'].includes(decision) ||
      ['accept','refuse','snooze'].includes(decision) && !model.proposal) throw new UserError('Sugestão indisponível.');
  const source = key(model.habit.id);
  const audit = { action: 'habit_changed', target: source, date: new Date().toISOString() };
  const patches = [];
  if (decision === 'refuse' || decision === 'snooze') {
    audit.action = decision === 'refuse' ? 'habit_refused' : 'habit_snoozed';
    if (decision === 'snooze') audit.until = offset(ctx.today, 14);
  } else {
    if (decision === 'restore' && model.latest?.action !== 'habit_changed') throw new UserError('Nenhuma configuração para restaurar.');
    const prior = decision === 'restore' ? JSON.parse(model.latest.previousRule) : null;
    const mode = decision === 'accept' ? model.proposal.mode : decision === 'restore' ? prior.mode : input.mode;
    const time = decision === 'accept' ? model.proposal.time : decision === 'restore' ? prior.time : input.time;
    if (!Object.hasOwn(habitReminderModes, mode) || !validTime.test(time ?? '')) throw new UserError('Confira o horário e a frequência.');
    audit.action = decision === 'restore' ? 'habit_restored' : 'habit_changed';
    const date = prior?.date ?? model.current?.date ?? ctx.today;
    audit.previousRule = JSON.stringify({ mode: model.current?.habitMode ?? 'desligado', time: model.current?.time ?? model.suggestedTime,
      date: model.current?.date ?? ctx.today });
    audit.newRule = JSON.stringify({ mode, time, date });
    patches.push({
      kind: 'reminders', id: model.current?.id ?? crypto.randomUUID(), before: model.current,
      fields: { name: model.habit.nome, source, date, frequency: 'diaria', time, habitMode: mode, archived: false },
      validate: (_, list) => {
        if (!model.current && list('reminders').some(row => row.source === source)) throw new UserError('O lembrete mudou em outra sessão.');
      },
    });
  }
  patches.push({ kind: 'auroraHistory', id: crypto.randomUUID(), before: null, fields: audit, validate: (_, list) => {
    const last = list('auroraHistory').filter(row => row.target === source).at(-1);
    if (last?.id !== model.lastDecision) throw new UserError('A decisão mudou em outra sessão. Atualize a tela.');
  } });
  return ctx.planner.commitAurora(crypto.randomUUID(), patches);
}
