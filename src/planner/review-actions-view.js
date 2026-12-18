import { icon } from '../icons.js';
import { nextDay } from '../domain.js';
import { UserError } from '../errors.js';
import { run } from '../ui.js';
import { brDay, el, editor, line, options, select } from './fields.js';
import { prepareReviewActions } from './review-actions.js';

export function reviewActionsView(ctx, projects, tasks, getPeriod) {
  const panel = el('details',null,'surface review-planning');
  const heading = el('summary','Planejar a partir da revisão');
  heading.prepend(icon('checklists'));
  panel.append(heading);
  const queued = [];
  const proposalEditor = el('details');
  proposalEditor.append(el('summary','Montar uma proposta'));
  proposalEditor.open = true;
  const list = el('ul',null,'review-queue');
  const status = el('p','Monte as propostas e escolha quais deseja aplicar.');
  status.setAttribute('role','status');
  const confirm = el('button','Aplicar propostas selecionadas');
  confirm.disabled = true;
  const draw = () => {
    list.replaceChildren(...queued.map(item => {
      const node = el('li');
      const label = el('label');
      const check = el('input');
      check.type = 'checkbox';
      check.checked = item.selected;
      check.onchange = () => { item.selected = check.checked; confirm.disabled = !queued.some(row => row.selected); };
      const [period, date] = item.source.split(' · ');
      const labelByPeriod = {semana:'Revisão semanal',mes:'Revisão mensal',trimestre:'Revisão trimestral'};
      const description = el('span');
      description.append(el('strong',item.name),el('small',brDay(item.date) +
        (item.type === 'agenda' ? ' às ' + item.time + ' · ' + item.minutes + ' min' : '') + ' · ' +
        labelByPeriod[period] + ' de ' + brDay(date)));
      label.append(check,description);
      node.append(label);
      return node;
    }));
    confirm.disabled = !queued.some(row => row.selected);
  };
  const form = editor(select('Tipo de ação','type',{tarefa:'Tarefa na caixa de entrada',agenda:'Compromisso',passo:'Próximo passo de um projeto',prioridade:'Priorizar tarefa existente'}) +
    line('Ação','name','text','required maxlength="150"') + line('Data','date','date','required') +
    '<details><summary>Horário e vínculos</summary>' + line('Horário','time','time') + line('Duração em minutos','minutes','number','min="5" max="240"') +
    select('Projeto','project',options(projects.filter(row => row.state === 'em_andamento')),'Sem projeto') +
    select('Tarefa vinculada','dependency',options(tasks),'Sem tarefa') + '</details>',
  'Adicionar à revisão',{date:nextDay(ctx.today)},async data => {
    if (queued.length >= 12) throw new UserError('Aplique ou limpe as propostas antes de criar outro lote.');
    const source = getPeriod();
    if (!/^(semana|mes|trimestre) · /.test(source)) throw new UserError('Escolha uma revisão semanal, mensal ou trimestral.');
    const task = tasks.find(row=>row.id === data.dependency);
    queued.push({...data,name:data.type === 'prioridade' && task ? task.name : data.name,selected:true,source});
    proposalEditor.open = false;
    status.textContent = 'Proposta adicionada. Aplique quando estiver pronta.';
    draw();
  });
  confirm.onclick = () => run(confirm,async () => {
    const selected = queued.filter(row => row.selected);
    const sources = new Set(selected.map(item => item.source));
    if (sources.size !== 1) throw new UserError('Aplique as propostas de um período por vez.');
    const plan = await prepareReviewActions(ctx,selected,selected[0].source);
    if (plan.legacy.length && JSON.stringify(plan.calendar) !== JSON.stringify(await plan.schedule())) {
      throw new UserError('A Agenda mudou. Revise os horários antes de aplicar.');
    }
    await ctx.planner.commitAurora(plan.id,plan.changes,plan.legacy,plan.checks);
    await ctx.saved('Propostas aplicadas.');
  });
  const clear = el('button','Limpar lista','quiet');
  clear.onclick = () => {
    queued.length = 0;
    status.textContent = 'Monte as propostas e escolha quais deseja aplicar.';
    draw();
  };
  proposalEditor.append(form);
  panel.append(proposalEditor,status,list,confirm,clear);
  return panel;
}
