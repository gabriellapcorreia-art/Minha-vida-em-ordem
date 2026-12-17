import { UserError } from '../errors.js';
import { area, line, options, select } from './fields.js';
import { localDay } from '../life/highlights.js';

const types = {fixo:'Fixo',estimado:'Estimado',flexivel:'Flexível',condicional:'Depende de um acontecimento'};

export function deadlineOptions(tasks = []) {
  return '<details><summary>Condições e prazo alternativo</summary>' +
    select('Tipo de prazo','deadlineKind',types) + line('Data alternativa','alternateDeadline','date') +
    area('Condição para seguir','deadlineCondition') +
    select('Tarefa que inicia a contagem','deadlineTrigger',options(tasks),'Sem tarefa vinculada') +
    line('Dias após a conclusão da tarefa','deadlineOffset','number','min="0" max="365" step="1"') + '</details>';
}

export function deadlineFields(data) {
  if (!Object.hasOwn(types,data.deadlineKind)) throw new UserError('Escolha um tipo de prazo válido.');
  const deadlineCondition = data.deadlineCondition?.trim() ?? '';
  const deadlineTrigger = data.deadlineKind === 'condicional' ? data.deadlineTrigger ?? '' : '';
  const deadlineOffset = deadlineTrigger ? Number(data.deadlineOffset || 0) : 0;
  if (!Number.isInteger(deadlineOffset) || deadlineOffset < 0 || deadlineOffset > 365) throw new UserError('Use de 0 a 365 dias após a tarefa.');
  if (data.deadlineKind === 'condicional' && !deadlineCondition && !deadlineTrigger) throw new UserError('Descreva o acontecimento do qual o prazo depende.');
  return {deadlineKind:data.deadlineKind,deadlineCondition,deadlineTrigger,deadlineOffset,alternateDeadline:data.alternateDeadline || (data.deadlineKind === 'condicional' ? data.deadline : '') || '',
    deadline:data.deadlineKind === 'condicional' ? '' : data.deadline};
}

export function conditionalDeadline(row,tasks) {
  if (row.deadlineKind !== 'condicional') return {date:row.deadline ?? '',waiting:false};
  const task = row.deadlineTrigger && tasks.find(item => item.id === row.deadlineTrigger);
  if (!task || task.state !== 'concluida' || !/^\d{4}-\d{2}-\d{2}$/.test(task.completedDay ?? '') ||
      !Number.isFinite(Date.parse(task.completedDay))) return {date:'',waiting:true,trigger:task?.name};
  const offset = row.deadlineOffset ?? 0;
  if (!Number.isInteger(offset) || offset < 0 || offset > 365) return {date:'',waiting:true,trigger:task.name};
  const date = new Date(Date.parse(task.completedDay) + offset * 86400000).toISOString().slice(0,10);
  return {date,waiting:false,trigger:task.name};
}

export function validateDeadlineTrigger(row,tasks,ownProject) {
  if (row.deadlineKind !== 'condicional' || !row.deadlineTrigger) return;
  if (!tasks.some(task => task.id === row.deadlineTrigger && task.project !== (ownProject || null))) {
    throw new UserError('Escolha uma tarefa existente de outra origem.');
  }
}

export function deadlineDescription(row,tasks = []) {
  if (!row.deadlineKind && !row.deadline) return '';
  const resolved = conditionalDeadline(row,tasks);
  return [resolved.date && localDay(resolved.date),resolved.waiting && 'Aguardando ' + (resolved.trigger || 'confirmação da condição'),row.deadlineKind !== 'fixo' && types[row.deadlineKind],
    row.alternateDeadline && 'Alternativa: ' + localDay(row.alternateDeadline),row.deadlineCondition].filter(Boolean).join(' · ');
}
