import { linkHabitCompletion } from './linked-habit.js';
import { normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { lifeCorrection, lifeEventFields, validDate, validateLifeRecord, lifeFields } from './operations.js';
import { hairCare, nextRoutine, routineOccurs, routineToday } from './recurrence.js';

export function careReplanCommand(text) {
  const match = /^replanejar etapa capilar\s*:\s*([^|]+)\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d+)\s*dias?$/iu.exec(text);
  return match ? { type:'care-replan', name:match[1].trim(), date:match[2], interval:Number(match[3]) } : null;
}

export async function prepareCareReplan(ctx, action, plan) {
  if (!validDate(action.date) || action.date < ctx.today || !Number.isInteger(action.interval) ||
      action.interval < 1 || action.interval > 365) {
    throw new UserError('Informe a data de vigência e um intervalo de 1 a 365 dias.');
  }
  const rows = await ctx.planner.list('cuidados');
  const matching = rows.filter(row => !row.origin && !row.until && hairCare.has(row.type) &&
    !['cancelado','arquivado'].includes(row.status) && (row.intervalDays || row.recurring && row.recurring !== 'nenhuma') &&
    normalize(row.name) === normalize(action.name));
  const [row] = matching;
  if (matching.length !== 1 || !row.date || action.date <= row.date) {
    throw new UserError('Selecione uma única série ativa e uma vigência posterior ao início.');
  }

  const seriesRoot = row.seriesRoot ?? row.id;
  const {id: previousId, until, ...base} = row;
  const replacement = {...base, seriesRoot, date:action.date, status:'previsto', recurring:'nenhuma', intervalDays:action.interval};
  const dayBefore = new Date(Date.parse(action.date) - 86400000).toISOString().slice(0,10);
  const previousNext = routineOccurs(row,action.date) ? action.date : nextRoutine(row,dayBefore);
  const exceptions = rows.filter(item => item.origin === seriesRoot && item.date >= action.date);
  const id = crypto.randomUUID();
  if (row.scheduled) {
    if (!ctx.planner.canCommitMixed || !ctx.enabledModules.includes('agenda')) throw new UserError('Ative a Agenda autenticada para replanejar esta série.');
    const events = await ctx.store.list('agenda');
    if (!events.some(event => event.id === row.id) && !rows.some(item => item.origin === seriesRoot && item.date === row.date && item.scheduled)) {
      throw new UserError('O compromisso de origem está indisponível.');
    }
    if (!exceptions.some(item => item.date === action.date)) {
      plan.legacy.push({table:'agenda',id,before:null,
        fields:{...lifeEventFields(replacement,'Beleza e autocuidado',ctx.zone),revisao_origem:0}});
    }
  }
  plan.requiresConfirmation = true;
  plan.steps.push('A partir de ' + action.date + ', replanejar ' + row.name + ' a cada ' + action.interval + ' dia(s). Próxima etapa no plano anterior: ' + previousNext +
    '. Exceções preservadas: ' + exceptions.length + '. A primeira previsão do novo plano é ' + action.date + '.');
  (plan.checks ??= []).push({kind:'cuidados',filter:{},rows});
  plan.changes.push({kind:'cuidados', id:previousId, before:row,fields:{until:action.date}},
    {kind:'cuidados',id,before:null,fields:replacement},lifeCorrection('cuidados',row,ctx.today));
}

export async function completeCare(ctx, selector, plan) {
  const rows = await ctx.planner.list('cuidados');
  const matches = routineToday(rows,ctx.today).filter(row => selector.id
    ? [row.id,row.origin,row.seriesRoot].includes(selector.id) : normalize(row.name) === normalize(selector.name));
  const [row] = matches;
  if (matches.length !== 1) throw new UserError('Identifique uma única rotina de autocuidado prevista para hoje.');
  if (row.date === ctx.today && row.status === 'realizado') return;
  if ((row.habit || row.scheduled) && !ctx.planner.canCommitMixed) throw new UserError('Use a sessão autenticada para concluir vínculos.');
  await linkHabitCompletion(ctx,row,plan);
  const occurrence = row.date !== ctx.today;
  const id = occurrence ? crypto.randomUUID() : row.id;
  const fields = occurrence ? {
    ...await lifeFields('cuidados',{...row,date:ctx.today,status:'realizado',recurring:'nenhuma',intervalDays:''}),
    origin:row.seriesRoot ?? row.id, scheduled:row.scheduled || false,
  } : {status:'realizado'};
  if (row.scheduled) {
    if (!ctx.enabledModules.includes('agenda')) throw new UserError('Ative a Agenda para atualizar o compromisso.');
    const event = (await ctx.store.list('agenda')).find(item => item.id === id);
    if (!occurrence && !event) throw new UserError('O compromisso de origem está indisponível.');
    plan.legacy.push({table:'agenda',id,before:event ?? null,fields:event ? {status:'concluido'} :
      {...lifeEventFields({...row,...fields},'Beleza e autocuidado',ctx.zone),revisao_origem:0}});
  }
  if (occurrence) (plan.checks ??= []).push({kind:'cuidados',before:row,undo:true});
  plan.changes.push({kind:'cuidados',id,before:occurrence ? null : row,fields,validate:(item,list) => validateLifeRecord('cuidados',item,list)});
  plan.steps.push('Concluir autocuidado e atualizar os vínculos configurados');
}
