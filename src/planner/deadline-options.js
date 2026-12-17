import { UserError } from '../errors.js';
import { area, line, options, select } from './fields.js';
import { localDay } from '../life/highlights.js';

const types = {fixo:'Fixo',estimado:'Estimado',flexivel:'Flexível',condicional:'Depende de um acontecimento'};

export function deadlineOptions(tasks = [], events = []) {
  return '<details><summary>Condições e prazo alternativo</summary>' +
    select('Tipo de prazo','deadlineKind',types) + line('Data alternativa','alternateDeadline','date') +
    area('Condição para seguir','deadlineCondition') +
    select('Origem que inicia a contagem','deadlineTrigger',new Map([...options(tasks),
      ...events.map(row => ['external:' + row.id,'Acontecimento · ' + row.name])]),'Sem origem vinculada') +
    line('Dias após a confirmação da origem','deadlineOffset','number','min="0" max="365" step="1"') + '</details>';
}

export function deadlineFields(data) {
  if (!Object.hasOwn(types,data.deadlineKind)) throw new UserError('Escolha um tipo de prazo válido.');
  const deadlineCondition = data.deadlineCondition?.trim() ?? '';
  const deadlineTrigger = data.deadlineKind === 'condicional' ? data.deadlineTrigger ?? '' : '';
  const deadlineOffset = deadlineTrigger ? Number(data.deadlineOffset || 0) : 0;
  if (!Number.isInteger(deadlineOffset) || deadlineOffset < 0 || deadlineOffset > 365) throw new UserError('Use de 0 a 365 dias após a confirmação da origem.');
  if (data.deadlineKind === 'condicional' && !deadlineCondition && !deadlineTrigger) throw new UserError('Descreva o acontecimento do qual o prazo depende.');
  return {deadlineKind:data.deadlineKind,deadlineCondition,deadlineTrigger,deadlineOffset,alternateDeadline:data.alternateDeadline || (data.deadlineKind === 'condicional' ? data.deadline : '') || '',
    deadline:data.deadlineKind === 'condicional' ? '' : data.deadline};
}

export function conditionalDeadline(row,tasks,events = []) {
  if (row.deadlineKind !== 'condicional') return {date:row.deadline ?? '',waiting:false};
  const external = row.deadlineTrigger?.startsWith('external:');
  const task = external ? events.find(item => 'external:' + item.id === row.deadlineTrigger) :
    tasks.find(item => item.id === row.deadlineTrigger);
  const confirmed = external ? task?.occurred : task?.state === 'concluida' ? task.completedDay : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(confirmed ?? '') || !Number.isFinite(Date.parse(confirmed))) {
    return {date:'',waiting:true,trigger:task?.name};
  }
  const offset = row.deadlineOffset ?? 0;
  if (!Number.isInteger(offset) || offset < 0 || offset > 365) return {date:'',waiting:true,trigger:task.name};
  const date = new Date(Date.parse(confirmed) + offset * 86400000).toISOString().slice(0,10);
  return {date,waiting:false,trigger:task.name};
}

export function validateDeadlineTrigger(row,tasks,ownProject,events = []) {
  if (row.deadlineKind !== 'condicional' || !row.deadlineTrigger) return;
  if (row.deadlineTrigger.startsWith('external:') && events.some(item => 'external:' + item.id === row.deadlineTrigger)) return;
  if (!tasks.some(task => task.id === row.deadlineTrigger && task.project !== (ownProject || null))) {
    throw new UserError('Escolha uma tarefa de outra origem ou um acontecimento da sua conta.');
  }
}

export function deadlineDescription(row,tasks = [],events = []) {
  if (!row.deadlineKind && !row.deadline) return '';
  const resolved = conditionalDeadline(row,tasks,events);
  return [resolved.date && localDay(resolved.date),resolved.waiting && 'Aguardando ' + (resolved.trigger || 'confirmação da condição'),row.deadlineKind !== 'fixo' && types[row.deadlineKind],
    row.alternateDeadline && 'Alternativa: ' + localDay(row.alternateDeadline),row.deadlineCondition].filter(Boolean).join(' · ');
}
