import { normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { validDate } from '../life/operations.js';
import { ruleDates } from './agenda-rules.js';

export const evaluationStates = {
  registrada:'Avaliação registrada', dispensada:'Dispensada', nao_realizada:'Não realizada',
};

export function evaluationDates(row, from, through) {
  const frequency = {trimestral:'mensal',unica:'diaria'}[row.frequency] ?? row.frequency;
  return ruleDates({start:row.date,end:row.importYear + '-12-31',frequency,
    interval:row.frequency === 'trimestral' ? 3 : 1,count:row.frequency === 'unica' ? 1 : null},from,through);
}

export function evaluationResultPatch(schedule, existing, day, data, today) {
  if (!validDate(day) || day > today || !evaluationDates(schedule,day,day).length) {
    throw new UserError('Escolha uma avaliação prevista em uma data que já chegou.');
  }
  if (!Object.hasOwn(evaluationStates,data.state)) throw new UserError('Escolha a situação da avaliação.');
  const fields = Object.fromEntries(['baseline','result','reflection','difficulty','achievement','nextStep'].map(key=>[key,(data[key] ?? '').trim()]));
  if (Object.values(fields).some(value=>value.length > 2000) ||
      data.state === 'registrada' && !Object.values(fields).some(Boolean)) {
    throw new UserError('Inclua uma observação ou resultado, com até 2.000 caracteres por campo.');
  }
  const identity = {kind:'avaliacao-resultado',evaluation:schedule.id,reviewDate:day};
  const before = existing.find(row=>row.kind === identity.kind && row.evaluation === schedule.id && row.reviewDate === day) ?? null;
  const id = before?.id ?? crypto.randomUUID();
  return {kind:'rituais',identity,id,before,fields:{id,...identity,...fields,state:data.state,
    goal:schedule.goal ?? '',project:schedule.project ?? '',indicator:schedule.indicator ?? ''}};
}

export function evaluationQuery(text) {
  const match = /^(?:consultar avaliacoes do planejamento|minhas avaliacoes)(?:\s*:\s*(.+?))?[?.!]?$/.exec(normalize(text));
  return match && {type:'evaluation-query',name:match[1]};
}

export function evaluationAnswer(rows, name, today) {
  const schedules = rows.filter(row=>row.kind === 'avaliacao-planejada' && (!name || normalize(row.name).includes(name)));
  if (!schedules.length) return 'Nenhuma avaliação do seu planejamento foi encontrada.';
  return schedules.slice(0,8).map(schedule=>{
    const result = rows.filter(row=>row.kind === 'avaliacao-resultado' && row.evaluation === schedule.id && row.reviewDate <= today)
      .sort((a,b)=>b.reviewDate.localeCompare(a.reviewDate))[0];
    if (!result) return schedule.name + ' · Ainda sem resultado registrado.';
    return [schedule.name,result.reviewDate,evaluationStates[result.state],result.state === 'registrada' && result.baseline && 'Ponto de partida: ' + result.baseline,
      result.state === 'registrada' && result.result && 'Resultado: ' + result.result,result.nextStep && 'Próximo passo: ' + result.nextStep].filter(Boolean).join(' · ');
  }).join('\n');
}
