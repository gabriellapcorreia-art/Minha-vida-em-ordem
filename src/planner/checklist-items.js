import { normalize } from '../domain.js';
import { UserError } from '../errors.js';

export function validateActiveChecklistItem(item, list) {
  if (item.due && (item.kind !== 'manual' || !/^\d{4}-\d{2}-\d{2}$/.test(item.due) ||
      !Number.isFinite(Date.parse(item.due)) || new Date(item.due).toISOString().slice(0, 10) !== item.due)) {
    throw new UserError('Informe um prazo válido para o item avulso.');
  }
  if (item.archived) return;
  if (!list('checklists').some(row => row.id === item.list && !row.archived)) {
    throw new UserError('Reative a lista antes de alterar seus itens.');
  }
  const duplicate = list('checklistItems').some(row => row.id !== item.id && row.list === item.list &&
    !row.archived && row.kind === item.kind && (item.kind === 'manual'
      ? normalize(row.name ?? '') === normalize(item.name ?? '')
      : row.reference === item.reference));
  if (duplicate) throw new UserError('Já existe um item ativo igual neste checklist.');
}
