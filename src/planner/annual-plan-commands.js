import { goalProgress, goalStates } from './rules.js';
import { chooseRoutine, routineVersions } from './routine-versions.js';
import { januaryTasks } from './january-integration.js';
import { plannedFitness } from './agenda-fitness.js';
import { dayInZone } from '../domain.js';
import { validDate } from '../life/operations.js';
import { projectedAgenda } from './agenda-rules.js';
import { habitDayState } from './habit-schedule.js';
import { nextDay, normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { ritualDay, stageRitualDay, stagedRitualDay } from './ritual-day.js';

const closed = new Set(['concluida','cancelada','arquivada']);

export function annualPlanCommand(text) {
  const query = normalize(text).replace(/[?.!]+$/,'');
  const day = /^(?:o que (?:esta programado|tenho) (?:para|em)|programacao de) (\d{2})\/(\d{2})\/(\d{4})$/.exec(query);
  if (day) return {type:'annual-plan-read',day:day[3] + '-' + day[2] + '-' + day[1]};
  const goal = /^(?:progresso da meta|como esta a meta|acompanhe a meta)[: ]+(.+)$/.exec(query);
  if (goal) return {type:'annual-plan-read',goalQuery:goal[1]};
  const lookup = /^(?:localize|encontre|mostre) (?:o )?projeto[: ]+(.+)$/.exec(query);
  if (lookup) return {type:'annual-plan-read',projectQuery:lookup[1]};
  const annual = /^(?:(?:consulte|resuma|como esta|me mostre) (?:o |meu )?)?planejamento( operacional)?(?: de)? (\d{4})$/.exec(query);
  if (annual) return {type:'annual-plan-read',year:Number(annual[2]),...(annual[1] ? {operational:true} : {})};
  const priorities = /^(?:quais sao minhas|minhas|mostre minhas) prioridades (?:de )?(hoje|amanha)$/.exec(query);
  if (priorities) return {type:'annual-priority',verb:'read',day:priorities[1]};
  const selection = /^(?:priorize|coloque como prioridade) (.+) (hoje|amanha)$/.exec(query);
  if (selection) return {type:'annual-priority',verb:'add',task:selection[1],day:selection[2]};
  const remove = /^retire (.+) das prioridades (?:de )?(hoje|amanha)$/.exec(query);
  if (remove) return {type:'annual-priority',verb:'remove',task:remove[1],day:remove[2]};
  const move = /^mova (?:a prioridade )?(.+) de (hoje|amanha) para (hoje|amanha)$/.exec(query);
  return move ? {type:'annual-priority',verb:'move',task:move[1],day:move[2],target:move[3]} : null;
}

export async function prepareAnnualPlanCommand(ctx,action,plan) {
  const rituals = await ctx.planner.list('rituais');
  plan.reads ??= [];
  if (action.type === 'annual-plan-read') {
    if (action.goalQuery) {
      if (!ctx.enabledModules.includes('metas')) throw new UserError('Ative Metas para consultar o progresso.');
      const enabled = route => ctx.enabledModules.includes(route);
      const [goals,logs,tasks,habits,records,workouts] = await Promise.all([
        ctx.planner.list('goals'),ctx.planner.list('progress'),enabled('projetos') ? ctx.planner.list('tasks') : [],
        enabled('habitos') ? ctx.store.list('habitos') : [],enabled('habitos') ? ctx.store.list('habitos_registros') : [],
        enabled('fitness') ? ctx.planner.list('treinos') : undefined,
      ]);
      const matches = goals.filter(row=>!row.planningReference && row.state !== 'arquivada' &&
        normalize(row.name ?? '').includes(action.goalQuery));
      if (!matches.length) { plan.reads.push('Nenhuma meta encontrada com esse nome.'); return; }
      for (const row of matches.slice(0,5)) {
        const hiddenSource = (row.planningTaskIds?.length || row.mode === 'projetos') && !enabled('projetos') ||
          row.mode === 'habitos' && !enabled('habitos');
        const progress = hiddenSource ? null : goalProgress(row,{logs,tasks,habits,records,workouts,today:ctx.today});
        const measure = progress?.value != null && progress.target > 0 ? progress.value + ' de ' +
          progress.target + (progress.unit ? ' ' + progress.unit : '') : 'Indicador indisponível';
        plan.reads.push(row.name + ' · ' + goalStates[row.state] + ' · ' + measure +
          (row.planningCondition ? ' · ' + row.planningCondition : ''));
      }
      if (matches.length > 5) plan.reads.push('Use um nome mais específico para refinar a busca.');
      return;
    }
    if (action.projectQuery) {
      if (!ctx.enabledModules.includes('projetos')) throw new UserError('Ative Projetos para consultar a carteira.');
      const [projects,tasks] = await Promise.all([ctx.planner.list('projects'),ctx.planner.list('tasks')]);
      const matches = projects.filter(row=>row.planningRole !== 'reference' && row.state !== 'arquivado' &&
        normalize(row.name ?? '').includes(action.projectQuery));
      if (!matches.length) { plan.reads.push('Nenhum projeto encontrado com esse nome.'); return; }
      for (const row of matches.slice(0,5)) {
        const pending = tasks.filter(task=>task.project === row.id && ['aberta','em_andamento'].includes(task.state));
        plan.reads.push(row.name + ' · ' + pending.length + ' em aberto' +
          (row.nextAction ? ' · Próximo passo: ' + row.nextAction : pending[0] ? ' · Próxima tarefa: ' + pending[0].name : ''));
      }
      if (matches.length > 5) plan.reads.push('Use um nome mais específico para refinar a busca.');
      return;
    }
    if (action.day) {
      const day = action.day;
      if (!validDate(day)) throw new UserError('Informe uma data válida.');
      const enabled = route => ctx.enabledModules.includes(route);
      const [agenda,rules,habits,marks,tasks,items,lists,checks,fitness] = await Promise.all([
        enabled('agenda') ? ctx.store.list('agenda') : [],
        enabled('agenda') ? ctx.planner.list('agendaRules') : [],
        enabled('habitos') ? ctx.store.list('habitos') : [],
        enabled('habitos') && day <= ctx.today ? ctx.store.list('habitos_registros') : [],
        enabled('projetos') ? ctx.planner.list('tasks') : [],
        enabled('checklists') ? ctx.planner.list('checklistItems') : [],
        enabled('checklists') ? ctx.planner.list('checklists') : [],
        enabled('checklists') && day <= ctx.today ? ctx.planner.list('checklistMarks') : [],plannedFitness(ctx),
      ]);
      const events = [...await projectedAgenda(rules,agenda,day,day),...fitness].filter(row=>!row.arquivado && row.status !== 'cancelado' &&
        dayInZone(new Date(row.inicio),ctx.zone) === day);
      const routine = chooseRoutine(rituals,day,ctx.today);
      const statuses = new Map(marks.filter(row=>row.data === day).map(row=>[row.habito_id,row.status]));
      const habitStates = habits.map(row=>habitDayState(row,{day,today:ctx.today,zone:ctx.zone,status:statuses.get(row.id),excluded:routine.excluded}));
      const scheduled = habitStates.filter(state=>['concluido','nao_concluido','nao_registrado','previsto'].includes(state));
      const countState = state => habitStates.filter(value=>value === state).length;
      const selected = new Set(ritualDay(rituals,day)?.priorityTasks ?? []);
      const window = new Set(januaryTasks(tasks,null,day).map(row=>row.id));
      const priorities = tasks.filter(row=>!['arquivada','cancelada'].includes(row.state) && (selected.has(row.id) || row.deadline === day || window.has(row.id)));
      const checklist = items.filter(row=>row.kind === 'manual' && row.due === day && !row.archived &&
        lists.some(list=>list.id === row.list && !list.archived));
      const measured = [
        ['compromissos',events.length,events.filter(row=>row.status === 'concluido').length],
        ['hábitos',scheduled.length,countState('concluido')],
        ['tarefas na fase, com prazo ou prioridade',priorities.length,priorities.filter(row=>row.state === 'concluida').length],
        ['itens avulsos de checklist com prazo',checklist.length,checklist.filter(row=>checks.some(mark=>mark.item === row.id && mark.date === day && mark.done)).length],
      ];
      plan.reads.push('Programação para ' + day.split('-').reverse().join('/') + '.',
        ...measured.map(([label,total,finished])=>total + ' ' + label + (day > ctx.today ? ' previstos.' : ' · ' + finished + ' com conclusão e ' + (total - finished) + ' sem conclusão registrada.')),
        'Rotina ' + routineVersions[routine.version].toLowerCase() + '. Hábitos: ' + countState('nao_concluido') +
          ' não realizados, ' + countState('nao_registrado') + ' sem registro, ' + countState('ainda_nao_iniciado') +
          ' ainda não iniciados e ' + countState('aguardando_condicao') + ' aguardando condição e ' + countState('sem_programacao') + ' sem programação definida.');
      return;
    }
    if (action.operational) {
      const batches = rituals.filter(row=>row.kind === 'planejamento-importado' && row.year === action.year && row.complementOf);
      if (!batches.length) {
        plan.reads.push('Ainda não há complemento operacional aplicado para ' + action.year + '.');
        return;
      }
      const types = new Set(batches.flatMap(row=>Object.values(row.recordAreas ?? {}).map(record=>record.type)));
      const labels = {agenda:'Agenda',habito:'Hábitos e rituais',checklist:'Checklists',tarefa:'Projetos e tarefas',
        fundo:'Fundos',orçamento:'Orçamentos previstos',leitura:'Biblioteca',destino:'Viagens',avaliacao:'Evolução'};
      plan.reads.push('Encontrei complementos operacionais de ' + action.year + ' nesta conta.',
        Object.keys(labels).filter(type=>types.has(type)).map(type=>labels[type]).join(' · '),
        'Para ver as atividades aplicáveis ao dia, diga “O que ainda preciso fazer hoje?”.');
      return;
    }
    const packages = rituals.filter(row=>row.kind === 'planejamento-importado' && row.year === action.year && !row.complementOf);
    if (!packages.length) plan.reads.push('Nenhum planejamento de ' + action.year + ' foi importado nesta conta.');
    for (const row of packages.slice(0,5)) {
      const lines = [row.vision, row.priorities?.length && 'Prioridades centrais: ' + row.priorities.join(' · '),
        row.areaNotes?.length && 'Áreas cadastradas: ' + row.areaNotes.length,
        row.january?.length && 'Janeiro: ' + row.january.slice(0,5).join(' · '),
        row.review?.length && 'Ritmos de revisão: ' + row.review.join(' · ')];
      plan.reads.push(lines.filter(Boolean).join('\n'));
    }
    return;
  }

  if (!ctx.enabledModules.includes('projetos')) throw new UserError('Ative Projetos para usar prioridades de tarefas.');
  const scope = day=>day === 'amanha' ? nextDay(ctx.today) : ctx.today;
  const day = scope(action.day);
  const tasks = await ctx.planner.list('tasks');
  const byId = new Map(tasks.map(row=>[row.id,row]));
  for (const proposed of plan.changes.filter(row=>row.kind === 'tasks')) {
    byId.set(proposed.id,{...byId.get(proposed.id),...proposed.fields,id:proposed.id});
  }
  const open = [...byId.values()].filter(row=>!closed.has(row.state));
  const picks = date=>stagedRitualDay(plan,date)?.fields.priorityTasks ?? ritualDay(rituals,date)?.priorityTasks ?? [];
  const current = picks(day);
  if (action.verb === 'read') {
    const selected = current.flatMap(id=>open.filter(row=>row.id === id).map(row=>row.name));
    plan.reads.push(selected.length ? 'Prioridades ' + (action.day === 'hoje' ? 'de hoje: ' : 'de amanhã: ') + selected.join(' · ') :
      'Nenhuma prioridade em aberto foi escolhida para ' + (action.day === 'hoje' ? 'hoje.' : 'amanhã.'));
    return;
  }
  const matches = open.filter(row=>normalize(row.name) === action.task);
  if (matches.length !== 1) throw new UserError('Informe o nome de uma única tarefa em aberto.');
  const [task] = matches;
  const before = tasks.find(row=>row.id === task.id);
  if (before) (plan.checks ??= []).push({kind:'tasks',before});
  if (action.verb === 'add') {
    if (current.includes(task.id)) throw new UserError('Essa tarefa já é prioridade nesse dia.');
    if (current.length >= 3) throw new UserError('O dia já tem três prioridades.');
    stageRitualDay(plan,rituals,day,{priorityTasks:[...current,task.id]});
    plan.steps.push('Priorizar ' + task.name);
    return;
  }
  if (!current.includes(task.id)) throw new UserError('Essa tarefa ainda não é prioridade no dia indicado.');
  if (action.verb === 'move') {
    const target = scope(action.target);
    const destination = picks(target);
    if (target === day || destination.includes(task.id) || destination.length >= 3) {
      throw new UserError('Escolha outro dia disponível para a prioridade.');
    }
    stageRitualDay(plan,rituals,target,{priorityTasks:[...destination,task.id]});
    plan.steps.push('Mover a prioridade ' + task.name + ' para ' + (action.target === 'amanha' ? 'amanhã' : 'hoje'));
  } else {
    plan.steps.push('Retirar a prioridade ' + task.name);
  }
  stageRitualDay(plan,rituals,day,{priorityTasks:current.filter(id=>id !== task.id)});
  plan.requiresConfirmation = true;
}
