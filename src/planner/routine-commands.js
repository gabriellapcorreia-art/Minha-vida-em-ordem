import { projectedAgenda } from './agenda-rules.js';
import { stageRitualDay } from './ritual-day.js';
import { dayInZone, localDateTime, nextDay, normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { habitScheduled } from './habit-schedule.js';
import { eventOnDay } from './rules.js';
import { chooseRoutine, routineSnapshot, routineState, routineVersions } from './routine-versions.js';

export function routineCommand(text) {
  const input = normalize(text).replace(/[.!?]+$/,'');
  const choice = /^(hoje|amanha) quero (?:fazer|seguir) (?:apenas )?minha rotina (minima|habitual|completa)$/.exec(input);
  if (choice) return {type:'routine-selection',version:choice[2],tomorrow:choice[1] === 'amanha'};
  if (input === 'o que ainda preciso fazer hoje') return {type:'routine-read'};
  if (/^(?:hoje nao consegui fazer tudo[.!]? )?reorganize minhas pendencias$/.test(input)) return {type:'routine-read',replan:true};
  return null;
}

export async function prepareRoutine(ctx,action,plan) {
  if (!ctx.enabledModules.includes('checklists')) throw new UserError('Ative os Checklists para usar as versões da rotina.');
  const day = action.tomorrow ? nextDay(ctx.today) : ctx.today;
  const rituals = await ctx.planner.list('rituais');
  if (action.type === 'routine-selection') {
    plan.routineSelections ??= new Map();
    if (plan.routineSelections.has(day)) throw new UserError('Escolha uma única versão por dia.');
    const defaults = rituals.find(row => row.kind === 'rotina-adaptavel');
    const adaptableRoutine = routineSnapshot(defaults?.settings,action.version);
    stageRitualDay(plan,rituals,day,{adaptableRoutine});
    (plan.checks ??= []).push({kind:'rituais',filter:{kind:'rotina-adaptavel'},rows:defaults ? [defaults] : []});
    plan.routineSelections.set(day,adaptableRoutine);
    plan.steps.push('Usar a rotina ' + routineVersions[action.version].toLowerCase() + (action.tomorrow ? ' amanhã' : ' hoje'));
    return;
  }
  const [
    habits,records,events,items,lists,marks,
  ] = await Promise.all([
    ctx.enabledModules.includes('habitos') ? ctx.store.list('habitos') : [],
    ctx.enabledModules.includes('habitos') ? ctx.store.list('habitos_registros') : [],
    ctx.enabledModules.includes('agenda') ? ctx.store.list('agenda') : [],
    ctx.planner.list('checklistItems'),ctx.planner.list('checklists'),ctx.planner.list('checklistMarks'),
  ]);
  const selection = plan.routineSelections?.get(day) ?? chooseRoutine(rituals,day,ctx.today);
  const calendar = ctx.enabledModules.includes('agenda')
    ? await projectedAgenda(await ctx.planner.list('agendaRules'),events,day,day) : events;
  const appointments = calendar.filter(row => !row.arquivado && !['cancelado','concluido'].includes(row.status) &&
    eventOnDay(row,day,value => dayInZone(new Date(value),ctx.zone)))
    .sort((a,b) => a.inicio.localeCompare(b.inicio));
  const remaining = habits.filter(row => habitScheduled(row,day,ctx.zone) && routineState(selection,'habit:' + row.id,
    records.find(item => item.habito_id === row.id && item.data === day)?.status) === 'previsto').map(row => row.nome);
  for (const item of items.filter(row => row.kind === 'manual' && !row.archived && (!row.due || row.due <= day) &&
      lists.some(list => list.id === row.list && !list.archived))) {
    if (routineState(selection,'manual:' + item.id,marks.find(row => row.item === item.id && row.date === day && row.done) ?
      'concluido' : '') === 'previsto') remaining.push(item.name);
  }
  (plan.reads ??= []).push('Rotina ' + routineVersions[selection.version].toLowerCase() + ' de hoje.',
    appointments.length ? 'Agenda: ' + appointments.slice(0,8).map(row => row.titulo +
      (row.dia_inteiro ? '' : ' às ' + localDateTime(row.inicio,ctx.zone).slice(11))).join(' · ') : 'Sem compromisso em aberto na Agenda.',
    remaining.length ? 'Na rotina: ' + remaining.slice(0,8).join(' · ') : 'Sem hábito ou item avulso em aberto nesta versão.');
  if (action.replan) plan.reads.push('Para aliviar o dia, você pode escolher a rotina mínima. Os compromissos da Agenda ficam preservados. Para mudar horários, indique quais compromissos deseja reagendar.');
}
