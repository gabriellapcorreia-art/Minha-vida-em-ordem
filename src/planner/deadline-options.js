import { UserError } from '../errors.js';
import { area, line, select } from './fields.js';
import { localDay } from '../life/highlights.js';

const types = {fixo:'Fixo',estimado:'Estimado',flexivel:'Flexível',condicional:'Depende de um acontecimento'};

export function deadlineOptions() {
  return '<details><summary>Condições e prazo alternativo</summary>' +
    select('Tipo de prazo','deadlineKind',types) + line('Data alternativa','alternateDeadline','date') +
    area('Condição para seguir','deadlineCondition') + '</details>';
}

export function deadlineFields(data) {
  if (!Object.hasOwn(types,data.deadlineKind)) throw new UserError('Escolha um tipo de prazo válido.');
  const deadlineCondition = data.deadlineCondition?.trim() ?? '';
  if (data.deadlineKind === 'condicional' && !deadlineCondition) throw new UserError('Descreva o acontecimento do qual o prazo depende.');
  return {deadlineKind:data.deadlineKind,deadlineCondition,alternateDeadline:data.alternateDeadline || (data.deadlineKind === 'condicional' ? data.deadline : '') || '',
    deadline:data.deadlineKind === 'condicional' ? '' : data.deadline};
}

export function deadlineDescription(row) {
  if (!row.deadlineKind && !row.deadline) return '';
  return [row.deadline && localDay(row.deadline),row.deadlineKind !== 'fixo' && types[row.deadlineKind],
    row.alternateDeadline && 'Alternativa: ' + localDay(row.alternateDeadline),row.deadlineCondition].filter(Boolean).join(' · ');
}
