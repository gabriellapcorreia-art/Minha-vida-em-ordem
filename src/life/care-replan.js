import { normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { lifeCorrection, validDate } from './operations.js';
import { hairCare, nextRoutine, routineOccurs } from './recurrence.js';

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
  if (row.scheduled) throw new UserError('Esta série tem compromisso na Agenda. Mantenha o vínculo pela edição do registro.');
  const seriesRoot = row.seriesRoot ?? row.id;
  const {id: previousId, until, ...base} = row;
  const replacement = {...base, seriesRoot, date:action.date, status:'previsto', recurring:'nenhuma', intervalDays:action.interval};
  const dayBefore = new Date(Date.parse(action.date) - 86400000).toISOString().slice(0,10);
  const previousNext = routineOccurs(row,action.date) ? action.date : nextRoutine(row,dayBefore);
  const exceptions = rows.filter(item => item.origin === seriesRoot && item.date >= action.date).length;
  plan.requiresConfirmation = true;
  plan.steps.push('A partir de ' + action.date + ', replanejar ' + row.name + ' a cada ' + action.interval + ' dia(s). Próxima etapa no plano anterior: ' + previousNext +
    '. Exceções preservadas: ' + exceptions + '. A primeira previsão do novo plano é ' + action.date + '.');
  (plan.checks ??= []).push({kind:'cuidados',filter:{},rows});
  plan.changes.push({kind:'cuidados', id:previousId, before:row,fields:{until:action.date}},
    {kind:'cuidados',id:crypto.randomUUID(),before:null,fields:replacement},lifeCorrection('cuidados',row,ctx.today));
}
