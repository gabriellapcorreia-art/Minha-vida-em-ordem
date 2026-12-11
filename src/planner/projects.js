import { toInstant } from '../domain.js';
import { UserError } from '../errors.js';
import { projectStates, taskStates, priorities, taskDependency, dependencies, number } from './rules.js';
import { card, list, el, line, area, select, multiSelect, options, editor, editForm, entry, required, text, fromStore } from './fields.js';

const money = value => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const amount = value => value === '' ? null : number(value);

export async function syncTaskEvent(store, task, project, zone, time) {
  if (!task.deadline) throw new UserError('Defina o prazo da tarefa antes de agendar.');
  const fields = {
    titulo: task.name, descricao: 'Tarefa do projeto ' + project.name, categoria: 'Projetos',
    inicio: toInstant(task.deadline + 'T' + (time || '12:00'), zone), dia_inteiro: !time,
  };
  const ownsEvent = async () => (await store.list('agenda')).some(row => row.id === task.id);
  if (await ownsEvent()) return store.update('agenda', task.id, fields);
  try {
    return await store.add('agenda', { ...fields, id: task.id });
  } catch (error) {
    if (error.code !== '23505' || !await ownsEvent()) throw error;
    return store.update('agenda', task.id, fields);
  }
}

export async function projects(ctx) {
  const { planner, store, saved, zone } = ctx;
  const [projects, tasks, agenda] = await Promise.all([
    planner.list('projects'), planner.list('tasks'), fromStore(ctx, 'agenda', 'agenda'),
  ]);
  const projectFields = line('Nome do projeto', 'name', 'text', 'required maxlength="150"') + area('Descrição', 'description') +
    select('Etapa', 'state', projectStates) + select('Prioridade', 'priority', priorities) +
    line('Responsável (apelido)', 'owner', 'text', 'maxlength="80"') + line('Prazo do projeto', 'deadline', 'date') +
    line('Orçamento (R$)', 'budget', 'number', 'min="0" step="0.01"');
  async function saveProject(data, row) {
    await planner.save('projects', {
      ...data, name: required(data.name), owner: text(data.owner), budget: amount(data.budget),
    }, row?.id);
    await saved('Projeto salvo.');
  }
  function renderProject(project) {
    const node = entry(project.name);
    const activeTasks = tasks.filter(task => task.project === project.id);
    const planned = activeTasks.filter(task => task.state !== 'arquivada');
    const cost = planned.reduce((sum, task) => sum + (task.cost ?? 0), 0);
    node.append(el('p', [priorities[project.priority], project.owner, project.deadline, project.description].filter(Boolean).join(' · ')),
      el('p', planned.filter(task => task.state === 'concluida').length + '/' + planned.length + ' tarefas concluídas · ' +
        money(cost) + (project.budget == null ? ' previsto' : ' de ' + money(project.budget))),
      editForm('Editar projeto', projectFields, 'Salvar projeto', project, data => saveProject(data, project)));
    function taskFields(task) {
      return line('Nome da tarefa', 'name', 'text', 'required maxlength="150"') + area('Detalhes', 'description') +
        select('Situação da tarefa', 'state', taskStates) + select('Prioridade da tarefa', 'priority', priorities) +
        line('Responsável pela tarefa (apelido)', 'owner', 'text', 'maxlength="80"') +
        line('Prazo da tarefa', 'deadline', 'date') + line('Custo previsto (R$)', 'cost', 'number', 'min="0" step="0.01"') +
        multiSelect('Dependências', 'dependencies', options(activeTasks.filter(row => row.id !== task?.id)));
    }
    async function saveTask(data, task, node) {
      await planner.save('tasks', { ...data, name: required(data.name), owner: text(data.owner), cost: amount(data.cost), project: project.id, dependencies: new FormData(node).getAll('dependencies') },
        task?.id, (row, rows) => taskDependency(row, rows('tasks')));
      await saved('Tarefa salva.');
    }
    node.append(list(activeTasks, 'Nenhuma tarefa neste projeto.', task => {
      const li = entry(task.name);
      const linked = activeTasks.filter(item => dependencies(task).includes(item.id)).map(item => item.name);
      li.append(el('p', [taskStates[task.state], priorities[task.priority], task.owner, task.deadline, task.description,
        linked.length && 'Depende de ' + linked.join(', ')].filter(Boolean).join(' · ')),
      editForm('Editar tarefa', taskFields(task), 'Salvar tarefa', { ...task, dependencies: dependencies(task) }, (data, form) => saveTask(data, task, form)));
      if (task.deadline && ctx.enabledModules.includes('agenda')) {
        const scheduled = agenda.some(row => row.id === task.id);
        li.append(editForm(scheduled ? 'Atualizar na agenda' : 'Vincular à agenda',
          line('Hora (opcional)', 'time', 'time'), scheduled ? 'Atualizar compromisso' : 'Agendar tarefa', {}, async data => {
            await syncTaskEvent(store, task, project, zone, data.time);
            await saved('Compromisso vinculado.');
          }));
      }
      return li;
    }), editForm('Nova tarefa', taskFields(), 'Adicionar tarefa', { priority: 'normal' }, (data, form) => saveTask(data, undefined, form)));
    return node;
  }
  return [card('Novo projeto', editor(projectFields, 'Criar projeto', { priority: 'normal' }, data => saveProject(data))),
    ...Object.entries(projectStates).map(([key, label]) => card(label,
      list(projects.filter(row => row.state === key), 'Nenhum projeto nesta etapa.', renderProject)))];
}
