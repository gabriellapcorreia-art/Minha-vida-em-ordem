import { icon } from '../icons.js';
import { externalKind, prepareExternal } from './external-events.js';
import { area, brDay, editForm, el, entry, line, list, titleField } from './fields.js';

export function externalEventsView(ctx, rows, dependents) {
  const panel = el('details',null,'surface review-planning conditional-events');
  const heading = el('summary','Acontecimentos que mudam o planejamento');
  heading.prepend(icon('agenda'));
  panel.append(heading);
  const apply = async action => {
    const plan = {changes:[],steps:[]};
    await prepareExternal(ctx,action,plan);
    if (plan.changes.length) await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy ?? []);
    await ctx.saved(action.action === 'confirm' ? 'Ocorrência confirmada.' : 'Acontecimento registrado.');
  };
  panel.append(list(rows.filter(row => row.kind === externalKind),'Nenhum acontecimento acompanhado.',row => {
    const node = entry(row.name);
    node.append(el('p',row.condition),el('p',row.occurred ? 'Confirmado em ' + brDay(row.occurred) : 'Aguardando confirmação'));
    if (row.expected) node.append(el('p','Previsão · ' + brDay(row.expected)));
    if (row.alternative) node.append(el('p','Data alternativa · ' + brDay(row.alternative)));
    const linked = dependents.filter(item => item.deadlineTrigger === 'external:' + row.id);
    if (row.waitingHabits?.length) node.append(el('p',row.waitingHabits.length + (row.waitingHabits.length === 1 ? ' hábito vinculado' : ' hábitos vinculados')));
    if (linked.length) node.append(el('p','Vínculos · ' + linked.map(item => item.name).join(', ')));
    if (!row.occurred) node.append(editForm('O acontecimento ocorreu',line('Data em que ocorreu','occurred','date','required'),
      'Confirmar ocorrência',{occurred:ctx.today},data => apply({...data,action:'confirm',id:row.id})));
    return node;
  }),editForm('Acompanhar um acontecimento',titleField + area('Condição esperada','condition') +
    line('Data prevista','expected','date') + line('Data alternativa','alternative','date'),
  'Acompanhar',{},data => apply({...data,action:'save'})));
  return panel;
}
