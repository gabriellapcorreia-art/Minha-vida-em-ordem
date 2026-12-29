import { normalize } from '../domain.js';

const importPrefix = /^Planejamento anual · [a-z0-9][a-z0-9-]{0,63} ·\s*/;

export function agendaPresentation(row) {
  const note = row.descricao ?? '';
  if (!importPrefix.test(note)) return row;
  let category = row.categoria;
  if (!category || category === 'Planejamento') {
    const title = normalize(row.titulo ?? '');
    category = [
      [/empresarial/, 'Empreendedorismo'],
      [/aniversario|filha/, 'Família'],
      [/banho|autocuidado/, 'Autocuidado'],
      [/estud|prova|revisao da oab/, 'Estudos'],
      [/academia|treino|muay/, 'Atividade física'],
      [/trabalho|expediente/, 'Trabalho'],
      [/planejamento|prioridades/, 'Organização'],
    ].find(([pattern])=>pattern.test(title))?.[1] ?? category;
  }
  return {...row,descricao:note.replace(importPrefix,''),categoria:category};
}
