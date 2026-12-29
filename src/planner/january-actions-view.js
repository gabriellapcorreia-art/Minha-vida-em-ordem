import { januaryTasks } from './january-integration.js';
import { localDay } from '../life/highlights.js';
import { el } from '../ui.js';

export async function januaryActionsView(route,ctx) {
  if (!['estudos','financeiro','filhos'].includes(route) || !ctx.enabledModules.includes('projetos')) return null;
  const tasks = (await ctx.planner.list('tasks')).filter(row=>row.operationalRoute === route && row.state !== 'arquivada');
  if (!tasks.length) return null;
  const current = new Set(januaryTasks(tasks,route,ctx.date).map(row=>row.id));
  const section = el('details',null,'settings-group');
  section.open = current.size > 0;
  const list = el('ul');
  for (const row of tasks) {
    const item = el('li');
    const link = el('a',row.name);
    link.href = '#projetos/' + row.project;
    item.append(link,el('small',' · ' + localDay(row.planningWindowStart) + ' a ' + localDay(row.planningWindowEnd) +
      (row.planningCondition ? ' · ' + row.planningCondition : '') +
      (row.state === 'concluida' ? ' · Concluída' : row.state === 'cancelada' ? ' · Cancelada' : ' · Planejada')));
    list.append(item);
  }
  section.append(el('summary','Ações de janeiro'),list);
  return section;
}
