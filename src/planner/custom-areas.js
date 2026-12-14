import { archivePrivateRecord } from '../life/private-diary.js';
import { UserError } from '../errors.js';
import { el, card, list, required, run } from '../ui.js';
import { line, area, select, editor, editForm, entry } from './fields.js';

const types = { text: 'Texto', number: 'Número', date: 'Data' };
const recordTypes = { registro: 'Registro', tarefa: 'Tarefa', meta: 'Meta', lembrete: 'Lembrete' };

export function validateCustomEntry(data) {
  if (!Object.hasOwn(recordTypes,data.kind)) throw new UserError('Escolha um tipo de item válido.');
  if (data.kind === 'lembrete' && !data.day) throw new UserError('Informe a data do lembrete.');
  if (data.kind === 'meta' && !(Number(data.target) > 0)) throw new UserError('Informe um alvo maior que zero.');
}

export function customAreaView(areaId) {
  return async ctx => {
    const { planner, saved } = ctx;
    const [areas, allFields, allRows] = await Promise.all([planner.list('customAreas'), planner.list('customFields'), planner.list('customEntries')]);
    const current = areas.find(row => row.id === areaId);
    if (!current) throw new UserError('Área indisponível.');
    const fields = allFields.filter(row => row.area === areaId && Object.hasOwn(types, row.type) && /^[a-f0-9-]{36}$/i.test(row.id));
    const rows = allRows.filter(row => row.area === areaId);
    const markup = line('Título do registro', 'name', 'text', 'required maxlength="150"') +
      select('Tipo do item', 'kind', recordTypes) + line('Categoria', 'category') + line('Prazo ou data', 'day', 'date') +
      line('Alvo da meta', 'target', 'number', 'min="0" step="any"') +
      line('Progresso da meta', 'progress', 'number', 'min="0" step="any"') + area('Anotações', 'note') +
      fields.map(field => line(field.name.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
        'field_' + field.id, field.type, field.type === 'number' ? 'step="any"' : '')).join('');
    async function save(data, old) {
      const name = required(data.name);
      validateCustomEntry(data);
      await planner.save('customEntries', { ...data, name, area: areaId, done: old?.done ?? false }, old?.id);
      await saved('Item salvo.');
    }
    const active = rows.filter(row => !row.archived);
    const due = active.filter(row => row.kind === 'lembrete' && row.day <= ctx.today && !row.done);
    return [card('Indicadores', el('p', active.length + ' item(ns) · ' + active.filter(row => row.done).length + ' concluído(s) · ' + due.length + ' lembrete(s) em aberto')),
      card('Itens de ' + current.name, list(rows, 'Nenhum item nesta área.', row => {
        const node = entry(row.name);
        node.append(el('p', [recordTypes[row.kind], row.category, row.day, row.done && 'Concluído'].filter(Boolean).join(' · ')));
        if (row.kind === 'meta') node.append(el('p', (row.progress || '0') + ' de ' + row.target));
        for (const field of fields) if (row['field_' + field.id]) node.append(el('p', field.name + ' · ' + row['field_' + field.id]));
        const toggle = el('button', row.done ? 'Reabrir' : 'Concluir', 'quiet');
        toggle.onclick = () => run(toggle, async () => {
          await planner.save('customEntries', { done: !row.done }, row.id);
          await saved('Situação atualizada.');
        });
        if (row.archived) node.append(el('p','Item arquivado'));
        else node.append(toggle);
        node.append(editForm(row.archived ? 'Reativar item' : 'Arquivar item','','Confirmar',{},async () => {
          await planner.commitAurora(crypto.randomUUID(),archivePrivateRecord('customEntries',row,!row.archived,ctx.today));
          await saved(row.archived ? 'Item reativado.' : 'Item arquivado.');
        }),editForm('Editar item', markup, 'Salvar item', row, data => save(data, row)));
        return node;
      }), editor(markup, 'Adicionar item', {}, data => save(data))),
      card('Campos da área', el('p', fields.map(field => field.name + ' (' + types[field.type] + ')').join(' · ') || 'Sem campos adicionais.'),
        editor(line('Nome do campo', 'name', 'text', 'required maxlength="60"') + select('Tipo do campo', 'type', types), 'Adicionar campo', {}, async data => {
          await planner.save('customFields', { name: required(data.name), type: data.type, area: areaId }, undefined, (row, index) => {
            if (index('customFields').filter(field => field.area === areaId).length >= 8) throw new UserError('Use até oito campos personalizados por área.');
          });
          await saved('Campo adicionado.');
        }))];
  };
}
