import { localDay } from '../life/highlights.js';
import { normalize } from '../domain.js';
import { icon } from '../icons.js';
import { archivePrivateRecord } from '../life/private-diary.js';
import { UserError } from '../errors.js';
import { el, card, list, required, run, periodSwitch } from '../ui.js';
import { line, area, select, editor, editForm, entry } from './fields.js';

const types = { text: 'Texto', number: 'Número', date: 'Data' };
const recordTypes = { registro: 'Registro', tarefa: 'Tarefa', meta: 'Meta', lembrete: 'Lembrete' };

export function validateCustomEntry(data) {
  if (!Object.hasOwn(recordTypes,data.kind ?? 'registro')) throw new UserError('Escolha um tipo de item válido.');
  if (data.kind === 'lembrete' && !data.day) throw new UserError('Informe a data do lembrete.');
  if (data.kind === 'meta' && !(Number(data.target) > 0)) throw new UserError('Informe um alvo maior que zero.');
}

export function renameCustomArea(row,newName) {
  const name = required(newName).slice(0,80);
  return {kind:'customAreas',id:row.id,before:row,fields:{name},validate:(_,list) => {
    if (list('customAreas').some(item => item.id !== row.id && normalize(item.name) === normalize(name))) {
      throw new UserError('Já existe uma área com esse nome.');
    }
  }};
}

function goalFields(form) {
  const { kind, target, progress } = form.elements;
  const update = () => {
    for (const field of [target,progress]) field.closest('label').hidden = kind.value !== 'meta';
  };
  kind.addEventListener('change',update);
  update();
  return form;
}

function validateCustomField(row,list) {
  const siblings = list('customFields').filter(field => field.area === row.area && field.id !== row.id);
  if (siblings.length >= 8) throw new UserError('Use até oito campos personalizados por área.');
  if (siblings.some(field => normalize(field.name) === normalize(row.name))) throw new UserError('Já existe um campo com esse nome.');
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
      if (!old) create.open = false;
      await saved('Item salvo.');
    }
    const active = rows.filter(row => !row.archived);
    const due = active.filter(row => row.kind === 'lembrete' && row.day <= ctx.today && !row.done);
    const dashboard = el('div',null,'custom-area-dashboard');
    for (const [symbol,value,label] of [['menu',active.length,'Registros'],
      ['habitos',active.filter(row => row.done).length,'Concluídos'],['lembretes',due.length,'Lembretes até hoje']]) {
      const metric = el('div');
      metric.append(icon(symbol),el('strong',String(value)),el('span',label));
      dashboard.append(metric);
    }
    const create = el('details',null,'settings-group');
    create.append(el('summary','Novo item'));
    const createBody = el('div',null,'settings-group-body');
    createBody.append(goalFields(editor(markup,'Adicionar item',{},data => save(data))));
    create.append(createBody);
    const preferences = card('Configuração da área',editForm('Renomear área',
      line('Nome da área','name','text','required maxlength="80"'),'Salvar nome',current,async data => {
        await planner.commitAurora(crypto.randomUUID(),[renameCustomArea(current,data.name)]);
        await saved('Área renomeada.');
      }));
    const entries = card('Itens de ' + current.name,
      list(rows, 'Comece com um registro, uma tarefa ou um lembrete que faça sentido para esta área.', row => {
        const node = entry(row.name);
        node.dataset.customKind = row.kind ?? 'registro';
        node.append(el('p', [recordTypes[row.kind ?? 'registro'], row.category, localDay(row.day), row.done && 'Concluído'].filter(Boolean).join(' · ')));
        if (row.kind === 'meta') node.append(el('p', (row.progress || '0') + ' de ' + row.target));
        for (const field of fields) {
          const value = row['field_' + field.id];
          if (value != null && value !== '') node.append(el('p',field.name + ' · ' + (field.type === 'date' ? localDay(value) : value)));
        }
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
        }),editForm('Editar item', markup, 'Salvar item', {...row,kind:row.kind ?? 'registro'}, data => save(data, row)));
        goalFields(node.querySelector('form:has(select[name=kind])'));
        return node;
      }));
    entries.classList.add('custom-area-entries');
    const empty = el('p','Nenhum item deste tipo.','muted');
    empty.hidden = true;
    entries.append(empty);
    const filters = periodSwitch([['todos','Todos'],...Object.entries(recordTypes)],'Tipos de item desta área','todos',kind => {
      const items = [...entries.querySelectorAll('[data-custom-kind]')];
      for (const item of items) item.hidden = kind !== 'todos' && item.dataset.customKind !== kind;
      empty.hidden = kind === 'todos' || items.some(item => !item.hidden);
    });
    filters.group.classList.add('custom-area-filters');
    return [dashboard,create,filters.group,entries,preferences,card('Campos da área', list(fields,'Sem campos adicionais.',field => {
        const node = entry(field.name);
        node.append(el('p',types[field.type]),editForm('Renomear campo',line('Nome do campo','name','text','required maxlength="60"'),
          'Salvar campo',field,async data => {
            await planner.commitAurora(crypto.randomUUID(),[{kind:'customFields',id:field.id,before:field,
              fields:{name:required(data.name)},validate:validateCustomField}]);
            await saved('Campo renomeado.');
          }));
        return node;
      }),editor(line('Nome do campo', 'name', 'text', 'required maxlength="60"') + select('Tipo do campo', 'type', types), 'Adicionar campo', {}, async data => {
        await planner.save('customFields', { name: required(data.name), type: data.type, area: areaId }, undefined, validateCustomField);
        await saved('Campo adicionado.');
      }))];
  };
}
