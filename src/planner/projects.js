import { icon } from '../icons.js';
import { linkedEvaluation } from './evaluation-results-view.js';
import { externalKind } from './external-events.js';
import { periodStart } from './evolution.js';
import { celebrateCompleted } from './achievement-commands.js';
import { deadlineDescription, deadlineFields, deadlineOptions, validateDeadlineTrigger } from './deadline-options.js';
import { localDay } from '../life/highlights.js';
import { normalize } from '../domain.js';
import { planningTitle } from './planning-repair.js';
import { actionCard } from '../ui.js';
import { UserError } from '../errors.js';
import { saveSyncedTask, taskTime } from './task-agenda.js';
export { syncTaskEvent } from './task-agenda.js';
import { projectStates, taskStates, priorities, dependencies, number } from './rules.js';
import { card, list, el, line, area, select, multiSelect, options, editor, editForm, entry, required, text, fromStore } from './fields.js';

const importStates = {condicional:'Condição registrada no planejamento',manutencao:'Manutenção no planejamento',sem_programacao:'Sem programação no planejamento'};
const views = new WeakMap();
const nameOf = row => row.importPackage ? planningTitle(row.name) || row.name : row.name;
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
  const limit = Math.min(strategy?.limit ?? 3,3);
  const portfolio = projects.filter(row=>row.planningRole !== 'reference');
  const reference = projects.filter(row=>row.planningRole === 'reference');
  const strategic = portfolio.filter(row => row.strategic && row.state === 'em_andamento');
  const focus = strategic.find(row => row.id === strategy?.focus);
  const strategyForm = editForm('Preferências dos projetos estratégicos',
    line('Limite de projetos simultâneos','limit','number','min="1" max="3" required') +
    select('Projeto prioritário','focus',options(strategic),'Sem projeto prioritário'),
    'Salvar preferência estratégica',{limit,focus:strategy?.focus},async data => {
      if (data.focus && !strategic.some(row => row.id === data.focus)) throw new UserError('Escolha um projeto estratégico em execução.');
      const id = strategy?.id ?? crypto.randomUUID();
      await planner.commitAurora(crypto.randomUUID(),[{kind:'rituais',id,identity:{kind:'estrategia-projetos'},before:strategy ?? null,
        fields:{id,kind:'estrategia-projetos',limit:number(data.limit,{min:1,max:3,integer:true}),focus:data.focus}}]);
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
      if (project.strategic && project.state === 'em_andamento' && !(row?.strategic && row.state === 'em_andamento') &&
          list('projects').filter(item=>item.id !== project.id && item.strategic && item.state === 'em_andamento' && item.planningRole !== 'reference').length >=
            Math.min(list('rituais').find(item=>item.kind === 'estrategia-projetos')?.limit ?? 3,3)) {
        throw new UserError('Você já atingiu o limite de projetos estratégicos em andamento.');
      }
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
    const node = el('div',null,'project-detail');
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
      ...(project.planningWindowStart ? [el('p',localDay(project.planningWindowStart) + ' a ' + localDay(project.planningWindowEnd))] : []),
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
      li.append(el('p', [taskStates[task.state], priorities[task.priority], task.owner, localDay(task.deadline), task.description,task.planningWindowStart && localDay(task.planningWindowStart) + ' a ' + localDay(task.planningWindowEnd), task.planningCondition,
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
    el('p',portfolio.filter(row => row.state === 'em_andamento').length + ' em andamento · ' +
      portfolio.filter(row => row.state === 'ideia').length + ' no banco de ideias'),
    el('small',strategic.length + ' de ' + limit + ' espaços estratégicos em uso'),
    ...(focus ? [el('p','Projeto prioritário: ' + focus.name)] : []),
    ...(strategic.length > limit ? [el('p','O limite estratégico escolhido foi ultrapassado.')] : []));
  overview.classList.add('project-editorial');
  strategyForm.classList.add('project-strategy');
  const areaNames = new Map(rituals.flatMap(plan=> (plan.areaNotes ?? []).map(note=>{
    const [id,label] = note.split(' · ');
    return [id,label?.replace(/^[-–—]+\s*/,'')];
  })).filter(([,label])=>label));
  const areas = new Map([...new Set(portfolio.map(row=>row.importArea).filter(Boolean))]
    .map(key=>[key,areaNames.get(key) ?? 'Área do planejamento']).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')));
  const state = views.get(planner) ?? {query:'',area:'',phase:'',page:20,open:new Set()};
  views.set(planner,state);
  if (ctx.openProject && portfolio.some(row=>row.id === ctx.openProject)) {
    state.open.add(ctx.openProject);
    Object.assign(state,{query:'',area:'',phase:'',page:20});
  }
  const controls = el('div',null,'project-catalog-filters');
  const search = el('input');
  search.type = 'search';
  search.value = state.query;
  const searchLabel = el('label','Buscar projetos');
  searchLabel.append(search);
  function filter(label, choices, value) {
    const wrapper = el('label',label);
    const input = el('select');
    for (const [key,name] of choices) {
      const option = el('option',name);
      option.value = key;
      input.append(option);
    }
    input.value = value;
    wrapper.append(input);
    controls.append(wrapper);
    return input;
  }
  controls.append(searchLabel);
  const areaPicker = filter('Área',[['','Todas'],...areas],state.area);
  const phasePicker = filter('Situação',[['','Todas'],...Object.entries(projectStates)],state.phase);
  const results = el('div',null,'project-catalog');
  const status = el('p',null,'muted');
  status.setAttribute('role','status');
  function compact(project) {
    const disclosure = el('details',null,'project-list-row');
    const summary = el('summary');
    const title = el('h3',nameOf(project));
    const labels = [projectStates[project.state],areaNames.get(project.importArea),project.deadline && localDay(project.deadline)].filter(Boolean);
    summary.append(title,el('small',labels.join(' · ')));
    disclosure.append(summary);
    function openDetails() {
      if (disclosure.open) {
        state.open.add(project.id);
        if (!disclosure.querySelector('.project-detail')) disclosure.append(renderProject(project));
      } else state.open.delete(project.id);
    }
    disclosure.open = state.open.has(project.id);
    if (disclosure.open) openDetails();
    disclosure.ontoggle = openDetails;
    return disclosure;
  }
  function draw() {
    const query = normalize(state.query);
    const rows = portfolio.filter(row=>(!state.area || row.importArea === state.area) &&
      (!state.phase || row.state === state.phase) &&
      (!query || normalize([nameOf(row),row.nextAction ?? '',areaNames.get(row.importArea) ?? ''].join(' ')).includes(query)));
    const ordered = [...rows].sort((a,b)=>Number(b.id === ctx.openProject) - Number(a.id === ctx.openProject) || Number(b.id === focus?.id) - Number(a.id === focus?.id) ||
      Number(b.strategic && b.state === 'em_andamento') - Number(a.strategic && a.state === 'em_andamento') ||
      Number(b.state === 'em_andamento') - Number(a.state === 'em_andamento') || nameOf(a).localeCompare(nameOf(b),'pt-BR'));
    status.textContent = ordered.length + (ordered.length === 1 ? ' projeto' : ' projetos');
    results.replaceChildren(...ordered.slice(0,state.page).map(compact));
    if (!ordered.length) results.append(el('p','Nenhum projeto com estes filtros.','muted'));
    if (ordered.length > state.page) {
      const more = el('button','Mostrar mais projetos','quiet');
      more.onclick = () => { state.page += 20; draw(); };
      results.append(more);
    }
  }
  search.oninput = areaPicker.onchange = phasePicker.onchange = () => {
    Object.assign(state,{query:search.value,area:areaPicker.value,phase:phasePicker.value,page:20});
    draw();
  };
  draw();
  const ideas = el('button','Banco de ideias','quiet');
  ideas.onclick = () => { phasePicker.value = 'ideia'; phasePicker.onchange(); };
  overview.append(ideas);
  const creation = actionCard('Novo projeto','Adicionar projeto',editor(projectFields(),'Criar projeto',{priority:'normal'},data => saveProject(data)));
  creation.querySelector('summary').prepend(icon('adicionar'));
  const referencePanel = el('details',null,'project-list-row');
  referencePanel.append(el('summary','Diretrizes do planejamento'),
    ...reference.map(row=>el('p',nameOf(row))));
  return [overview,card('Projetos',controls,status,results),creation,strategyForm,...(reference.length ? [referencePanel] : [])];
}
