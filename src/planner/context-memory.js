import { normalize } from '../domain.js';

const areas = { financas: 'financas', leitura: 'leitura', estudos: 'estudos', habitos: 'habitos',
  saude: 'saude', autocuidado: 'autocuidado', projetos: 'projetos', metas: 'metas', agenda: 'agenda' };

export function approvedContext(memory) {
  const authorized = [...memory].reverse();
  const result = {};
  for (const row of authorized) {
    const note = normalize(row.note || '');
    if (!result.time && ['preferencia', 'rotina'].includes(row.category)) {
      const match = note.match(/^horario preferido\s*:?\s*([01]\d|2[0-3]):([0-5]\d)$/);
      if (match) result.time = match[1] + ':' + match[2];
    }
    if (!result.focus && row.category === 'prioridade') {
      const match = note.match(/^prioridade\s*:?\s*(\w+)$/);
      if (match && Object.hasOwn(areas, match[1])) result.focus = areas[match[1]];
    }
  }
  return result;
}
