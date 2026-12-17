import { linkHabitCompletion } from './linked-habit.js';
import { normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { lifeCorrection, lifeAgendaPatch, lifeEventFields, validDate, validateLifeRecord, lifeFields } from './operations.js';
import { hairCare, nextRoutine, routineOccurs, routineToday } from './recurrence.js';

const brDate = day => day ? day.split('-').reverse().join('/') : 'sem previsão';

export function careReplanCommand(text) {
  const match = /^replanejar etapa capilar\s*:\s*([^|]+)\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d+)\s*dias?(?:\s*\|\s*produto\s*=\s*(.+))?$/iu.exec(text);
  return match ? { type:'care-replan', name:match[1].trim(), date:match[2], interval:Number(match[3]), product:match[4]?.trim() } : null;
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
  let product;
  if (action.product) {
    const matchingProducts = (await ctx.planner.list('produtos')).filter(item => 'produtos:' + item.id === action.product || normalize(item.name) === normalize(action.product));
    if (matchingProducts.length !== 1) throw new UserError('Informe o título de um único produto cadastrado.');
    product = matchingProducts[0];
    replacement.product = 'produtos:' + product.id;
    (plan.checks ??= []).push({kind:'produtos',before:matchingProducts[0]});
  }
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
  plan.steps.push('A partir de ' + brDate(action.date) + ', replanejar ' + row.name + ' a cada ' + action.interval + (action.interval === 1 ? ' dia' : ' dias') + '. Próxima etapa no plano anterior: ' + brDate(previousNext) +
    '. Exceções preservadas: ' + exceptions.length + '. A primeira previsão do novo plano é ' + brDate(action.date) + (product ? ' com ' + product.name : '') + '.');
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

export async function prepareCareException(ctx, action, plan) {
  const {day,destination,stage} = action;
  if (!validDate(day) || day < ctx.today || (destination ? !validDate(destination) || destination <= day : !hairCare.has(stage))) {
    throw new UserError('Informe datas válidas e uma etapa capilar prevista.');
  }
  const rows = await ctx.planner.list('cuidados');
  const matches = routineToday(rows,day).filter(row => normalize(row.name) === normalize(action.name) && hairCare.has(row.type));
  const [row] = matches;
  if (matches.length !== 1 || row.date === day && row.status === 'realizado') {
    throw new UserError('Identifique uma única etapa capilar que ainda esteja prevista.');
  }
  const projected = row.date !== day;
  const series = !row.origin && (row.intervalDays || row.recurring && row.recurring !== 'nenhuma');
  const origin = row.origin ?? (series ? row.seriesRoot ?? row.id : '');
  if (series && !projected) throw new UserError('Use a edição da série para alterar a data que ancora este cronograma.');
  if (destination && origin && (rows.some(item => item.origin === origin && item.date === destination) ||
      routineToday(rows,destination).some(item => (item.seriesRoot ?? item.id) === origin))) {
    throw new UserError('Já há uma etapa desta série na data de destino.');
  }
  const changes = destination ? {date:destination} : {type:stage,name:'Capilar · ' + stage};
  if (row.scheduled && (!ctx.planner.canCommitMixed || !ctx.enabledModules.includes('agenda'))) {
    throw new UserError('Ative a Agenda autenticada para atualizar a etapa vinculada.');
  }
  const validate = (item,list) => validateLifeRecord('cuidados',item,list);
  (plan.checks ??= []).push({kind:'cuidados',filter:{},rows});
  const insert = async (fields,scheduled) => {
    const id = crypto.randomUUID();
    const values = {...await lifeFields('cuidados',{...row,recurring:'nenhuma',intervalDays:'',...fields}),origin,scheduled};
    plan.changes.push({kind:'cuidados',id,before:null,fields:values,validate});
    if (scheduled) plan.legacy.push({table:'agenda',id,before:null,
      fields:{...lifeEventFields(values,'Beleza e autocuidado',ctx.zone),revisao_origem:0}});
  };
  if (destination && origin && projected) await insert({date:day,status:'cancelado'},false);
  if (projected) {
    await insert({date:day,status:'previsto',...changes},Boolean(row.scheduled));
  } else {
    if (row.scheduled) plan.legacy.push(await lifeAgendaPatch(ctx,row,changes,'Beleza e autocuidado'));
    plan.changes.push({kind:'cuidados',id:row.id,before:row,fields:changes,validate});
    if (destination && origin) await insert({date:day,status:'cancelado'},false);
  }
  plan.changes.push(lifeCorrection('cuidados',row,ctx.today));
  plan.requiresConfirmation = true;
  plan.steps.push(destination ? 'Adiar ' + row.name + ' de ' + brDate(day) + ' para ' + brDate(destination) :
    brDate(day) + ' · substituir ' + row.name + ' por ' + changes.name);
}
