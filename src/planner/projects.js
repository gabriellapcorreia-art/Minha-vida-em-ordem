import { icon } from '../icons.js';
import { linkedEvaluation } from './evaluation-results-view.js';
import { externalKind } from './external-events.js';
import { periodStart } from './evolution.js';
import { celebrateCompleted } from './achievement-commands.js';
import { deadlineDescription, deadlineFields, deadlineOptions, validateDeadlineTrigger } from './deadline-options.js';
import { localDay } from '../life/highlights.js';
import { actionCard, periodSwitch } from '../ui.js';
import { UserError } from '../errors.js';
import { saveSyncedTask, taskTime } from './task-agenda.js';
export { syncTaskEvent } from './task-agenda.js';
import { projectStates, taskStates, priorities, dependencies, number } from './rules.js';
import { card, list, el, line, area, select, multiSelect, options, editor, editForm, entry, required, text, fromStore } from './fields.js';

const importStates = {condicional:'Condição registrada no planejamento',manutencao:'Manutenção no planejamento',sem_programacao:'Sem programação no planejamento'};
const money = value => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const amount = value => value === '' ? null : number(value);

export async function projects(ctx) {
  const { planner, saved, zone, today } = ctx;
  const [projects, tasks, agenda, expenses, documents, rituals] = await Promise.all([
    planner.list('projects'), planner.list('tasks'), fromStore(ctx, 'agenda', 'agenda'),
    ctx.enabledModules.includes('financeiro') ? planner.list('movimentacoes') : [],
    ctx.enabledModules.includes('documentos') ? planner.list('documentos') : [],planner.list('rituais'),
  ]);
  const events = rituals.filter(row => row.kind === externalKind);
  const strategy = rituals.find(row => row.kind === 'estrategia-projetos');
  const limit = strategy?.limit ?? 3;
  const strategic = projects.filter(row => row.strategic && row.state === 'em_andamento');
  const focus = strategic.find(row => row.id === strategy?.focus);
  const strategyForm = editForm('Preferências dos projetos estratégicos',
    line('Limite de projetos simultâneos','limit','number','min="1" max="30" required') +
    select('Projeto prioritário','focus',options(strategic),'Sem projeto prioritário'),
    'Salvar preferência estratégica',{limit,focus:strategy?.focus},async data => {
      if (data.focus && !strategic.some(row => row.id === data.focus)) throw new UserError('Escolha um projeto estratégico em execução.');
      const id = strategy?.id ?? crypto.randomUUID();
      await planner.commitAurora(crypto.randomUUID(),[{kind:'rituais',id,identity:{kind:'estrategia-projetos'},before:strategy ?? null,
        fields:{id,kind:'estrategia-projetos',limit:number(data.limit,{min:1,max:30,integer:true}),focus:data.focus}}]);
      await saved('Preferência estratégica salva.');
    });
  const projectFields = (row = {}) => line('Nome do projeto', 'name', 'text', 'required maxlength="150"') + area('Descrição', 'description') +
    select('Etapa', 'state', projectStates) + select('Prioridade', 'priority', priorities) +
    line('Responsável (apelido)', 'owner', 'text', 'maxlength="80"') + line('Prazo do projeto', 'deadline', 'date') + deadlineOptions(tasks.filter(task => task.project !== row.id),events) +
    '<label><input type="checkbox" name="strategic"> Projeto estratégico</label>' + line('Próximo passo concreto','nextAction','text','maxlength="150"') +
    line('Orçamento (R$)', 'budget', 'number', 'min="0" step="0.01"');
  async function saveProject(data, row) {
    const fields = {...data,...deadlineFields(data),strategic:Boolean(data.strategic),name:required(data.name),owner:text(data.owner),budget:amount(data.budget)};
    const validate = (project,list) => {
      validateDeadlineTrigger(project,list('tasks'),project.id,list('rituais').filter(row => row.kind === externalKind));
      if (project.state === 'concluido' && list('tasks').some(task => task.project === project.id &&
          ['aberta','em_andamento'].includes(task.state))) throw new UserError('Conclua ou reorganize as tarefas abertas primeiro.');
    };
    if (fields.state === 'concluido' && row?.state !== fields.state) fields.completedDay = today;
    if (row) await planner.commitAurora(crypto.randomUUID(),[{kind:'projects',id:row.id,before:row,fields,validate}]);
    else await planner.save('projects',fields,undefined,validate);
    await saved('Projeto salvo.');
  }
  function renderProject(project) {
    const node = entry(project.name);
    if (importStates[project.importPlanningStatus]) node.append(el('small',importStates[project.importPlanningStatus],'muted'));
    const activeTasks = tasks.filter(task => task.project === project.id);
    const planned = activeTasks.filter(task => !['arquivada', 'cancelada'].includes(task.state));
    const done = planned.filter(task => task.state === 'concluida').length;
    const next = [...planned].filter(task => ['aberta','em_andamento'].includes(task.state))
      .sort((a,b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'))[0];
    node.classList.add('project-progress-card');
    if (planned.length) {
      const progress = el('progress');
      progress.max = planned.length;
      progress.value = done;
      progress.setAttribute('aria-label','Tarefas concluídas em ' + project.name);
      node.append(progress);
    }
    if (project.nextAction) node.append(el('p','Próximo passo: ' + project.nextAction,'project-next'));
    else if (next) node.append(el('p','Próxima tarefa: ' + next.name + (next.deadline ? ' · ' + localDay(next.deadline) : ''),'project-next'));
    const cost = planned.reduce((sum, task) => sum + (task.cost ?? 0), 0);
    node.append(el('p', [priorities[project.priority], project.owner, deadlineDescription(project,tasks,events), project.description].filter(Boolean).join(' · ')),
      el('p', done + '/' + planned.length + ' tarefas concluídas · ' +
        money(cost) + (project.budget == null ? ' previsto' : ' de ' + money(project.budget))),
      editForm('Editar projeto', projectFields(project), 'Salvar projeto', project, data => saveProject(data, project)));
    const spend = expenses.filter(row => row.project === 'projetos:' + project.id && row.type === 'despesa' && row.status === 'realizado');
    const evaluation = ctx.enabledModules.includes('evolucao') && linkedEvaluation(rituals,'project',project.id);
    if (evaluation) node.append(evaluation);
    if (spend.length) node.append(el('p', 'Despesas realizadas vinculadas · ' + money(spend.reduce((sum, row) => sum + row.value, 0))));
    const refs = documents.filter(row => row.related === 'projetos:' + project.id);
    if (refs.length) node.append(el('p', 'Documentos privados vinculados · ' + refs.map(row => row.name).join(', ')));
    function taskFields(task) {
      return line('Nome da tarefa', 'name', 'text', 'required maxlength="150"') + area('Detalhes', 'description') +
        select('Situação da tarefa', 'state', taskStates) + select('Prioridade da tarefa', 'priority', priorities) +
        line('Responsável pela tarefa (apelido)', 'owner', 'text', 'maxlength="80"') +
        line('Prazo da tarefa', 'deadline', 'date') + line('Hora na agenda (opcional)', 'agendaTime', 'time') + line('Custo previsto (R$)', 'cost', 'number', 'min="0" step="0.01"') +
        multiSelect('Dependências', 'dependencies', options(activeTasks.filter(row => row.id !== task?.id)));
    }
    async function saveTask(data, task, node) {
      const result = await saveSyncedTask(ctx, project, {
        ...data, name: required(data.name), owner: text(data.owner), cost: amount(data.cost), project: project.id,
        dependencies: new FormData(node).getAll('dependencies'),
      }, task);
      await saved(result.agendaPending ? 'Tarefa salva. Sincronização pendente; salve novamente para tentar.' : 'Tarefa salva.');
    }
    node.append(list(activeTasks, 'Nenhuma tarefa neste projeto.', task => {
      const li = entry(task.name);
      const linked = activeTasks.filter(item => dependencies(task).includes(item.id)).map(item => item.name);
      li.append(el('p', [taskStates[task.state], priorities[task.priority], task.owner, localDay(task.deadline), task.description,
        linked.length && 'Depende de ' + linked.join(', ')].filter(Boolean).join(' · ')),
      editForm('Editar tarefa', taskFields(task), 'Salvar tarefa',
        { ...task, agendaTime: taskTime(task, agenda.find(row => row.id === task.id), zone), dependencies: dependencies(task) },
        (data, form) => saveTask(data, task, form)));
      if (task.agendaPending) li.append(el('p', 'Sincronização pendente.', 'muted'));
      return li;
    }), editForm('Nova tarefa', taskFields(), 'Adicionar tarefa', { priority: 'normal' }, (data, form) => saveTask(data, undefined, form)));
    const reviews = rituals.filter(row => row.kind === 'revisao-projeto' && row.project === project.id).sort((a,b) =>
      b.periodStart.localeCompare(a.periodStart));
    node.append(editForm('Revisar projeto',
      select('Período da revisão','period',{semana:'Semana',mes:'Mês'}) + area('Resultados percebidos','notes') +
      line('Próxima ação da revisão','nextAction','text','maxlength="150"') +
      '<label><input type="checkbox" name="applyNext"> Usar como próximo passo do projeto</label>',
      'Guardar revisão',{},async data => {
        if (!['semana','mes'].includes(data.period) || !data.notes.trim()) throw new UserError('Registre o que observou no período.');
        const identity = {kind:'revisao-projeto',project:project.id,period:data.period,periodStart:periodStart(today,data.period)};
        const previous = reviews.find(row => row.period === identity.period && row.periodStart === identity.periodStart) ?? null;
        const id = previous?.id ?? crypto.randomUUID();
        const nextAction = text(data.nextAction);
        await planner.commitAurora(crypto.randomUUID(),[{kind:'rituais',id,identity,before:previous,fields:{
          id,...identity,notes:text(data.notes),nextAction,
        }},...(data.applyNext && nextAction ? [{kind:'projects',id:project.id,before:project,fields:{nextAction}}] : [])],
        [],data.applyNext && nextAction ? [] : [{kind:'projects',before:project}]);
        await saved('Revisão guardada.');
      }));
    if (reviews.length) node.append(list(reviews.slice(0,6),'',row => {
      const item = entry();
      item.append(el('p',(row.period === 'semana' ? 'Semana de ' : 'Mês de ') + localDay(row.periodStart)),
        el('p',row.notes),...(row.nextAction ? [el('small',row.nextAction)] : []));
      return item;
    },'entries life-compact-timeline'));
    node.append(...celebrateCompleted(ctx,'projects',project));
    return node;
  }
  const overview = card('Meu espaço de execução',
    el('p',projects.filter(row => row.state === 'em_andamento').length + ' em andamento · ' +
      projects.filter(row => row.state === 'ideia').length + ' no banco de ideias'),
    el('small',strategic.length + ' de ' + limit + ' espaços estratégicos em uso'),
    ...(focus ? [el('p','Projeto prioritário: ' + focus.name)] : []),
    ...(strategic.length > limit ? [el('p','O limite estratégico escolhido foi ultrapassado.')] : []));
  overview.classList.add('project-editorial');
  strategyForm.classList.add('project-strategy');
  const phases = Object.entries(projectStates).sort(([keyA],[keyB]) => Number(keyB === 'em_andamento') - Number(keyA === 'em_andamento')).map(([key,label]) => {
    const matching = projects.filter(row => row.state === key);
    return {key,count:matching.length,panel:card(label,list(matching,'Nenhum projeto nesta etapa.',renderProject))};
  });
  const empty = el('p','Adicione o primeiro projeto para acompanhar suas ideias e próximos passos.','muted');
  empty.hidden = projects.length > 0;
  function show(state) {
    for (const {key,count,panel} of phases) panel.hidden = state === 'todos' ? !count : key !== state;
    empty.hidden = state !== 'todos' || projects.length > 0;
  }
  const filters = periodSwitch([['todos','Todas'],...Object.entries(projectStates)],'Etapas de projetos','todos',show);
  filters.group.classList.add('project-phase-filters');
  show('todos');
  const creation = actionCard('Novo projeto','Adicionar projeto',editor(projectFields(),'Criar projeto',{priority:'normal'},data => saveProject(data)));
  creation.querySelector('summary').prepend(icon('adicionar'));
  return [overview,creation,
    card('Etapas de projetos',filters.group,empty),...phases.map(({panel}) => panel),strategyForm];
}
