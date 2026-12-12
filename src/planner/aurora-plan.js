import { normalize, dayInZone } from '../domain.js';
import { UserError } from '../errors.js';
import { periodStart } from './evolution.js';
import { lifeFields } from '../life/operations.js';

export const auroraContract = Object.freeze({
  version: 1,
  actions: ['resumo_hoje', 'registrar_reflexao'],
  modalities: ['text', 'system-dictation'],
});

export function interpretPlan(input) {
  const command = input.trim();
  const period = /^balanco (diario|semanal|mensal|anual)$/.exec(normalize(command))?.[1];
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
    const period = { semanal: 'semana', mensal: 'mes', anual: 'ano' }[action.period];
    const start = period ? periodStart(ctx.today, period) : ctx.today;
    const between = day => day >= start && day <= ctx.today;
    const core = (route, collection) => ctx.enabledModules.includes(route) ? ctx.store.list(collection) : [];
    const local = (route, collection) => ctx.enabledModules.includes(route) ? ctx.planner.list(collection) : [];
    const [habits, wins, sessions, hydration] = await Promise.all([
      core('habitos', 'habitos_registros'), core('conquistas', 'conquistas'),
      local('estudos', 'sessions'), local('fitness', 'hidratacao'),
    ]);
    const observed = habits.filter(row => between(row.data));
    const done = observed.filter(row => row.status === 'concluido').length;
    const missed = observed.filter(row => row.status === 'nao_concluido').length;
    const minutes = sessions.filter(row => between(row.day)).reduce((s, row) => s + row.minutes, 0);
    const water = hydration.filter(row => between(row.date)).reduce((s, row) => s + row.volume, 0);
    const winsCount = wins.filter(row => between(row.data_conquista)).length;
    const style = ctx.personal?.configured ? ctx.personal.style : (await ctx.planner.list('auroraPreferences'))[0]?.style;
    const summary = (observed.length ? done + ' hábito(s) concluído(s) · ' + missed + ' não realizado(s)' : 'Hábitos sem registro') +
      ' · ' + minutes + ' min de estudo registrados · ' + water + ' ml registrados · ' + winsCount + ' conquista(s)';
    if (style === 'acolhedor') return 'Veja como foi o período. ' + summary;
    if (style === 'detalhado') return start + ' a ' + ctx.today + ' — ' + summary;
    return summary;
  }
  if (action.type === 'resumo_hoje') {
    const events = ctx.enabledModules.includes('agenda') ? await ctx.store.list('agenda') : [];
    const today = events.filter(row => dayInZone(new Date(row.inicio), ctx.zone) === ctx.today && row.status !== 'cancelado');
    const hydration = ctx.enabledModules.includes('fitness') ? await ctx.planner.list('hidratacao') : [];
    return today.length + ' compromisso(s) hoje · ' + hydration.filter(row => row.date === ctx.today).reduce((n, row) => n + row.volume, 0) + ' ml registrados.';
  }
  if (action.type !== 'registrar_reflexao' || !ctx.enabledModules.includes('pessoal')) throw new UserError('Comando indisponível.');
  if (!confirmed) throw new UserError('Confirme a operação antes de salvar.');
  const fields = await lifeFields('diario', {
    name: 'Reflexão da ' + (ctx.personal?.assistant ?? 'Aurora'), type: 'reflexao', date: ctx.today, mood: 'sem_registro', note: action.text,
  });
  await ctx.planner.recordAction('diario', fields, action.type, action.id);
  return 'Reflexão guardada no diário.';
}
