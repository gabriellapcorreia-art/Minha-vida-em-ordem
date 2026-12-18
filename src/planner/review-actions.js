import { projectedAgenda } from './agenda-rules.js';
import { normalize, toInstant } from '../domain.js';
import { UserError } from '../errors.js';
import { validDate } from '../life/operations.js';

export async function prepareReviewActions(ctx, proposals, source) {
  if (!proposals.length || proposals.length > 12) throw new UserError('Escolha de uma a doze propostas.');
  const [inbox, projects, tasks, rituals] = await Promise.all(
    ['personalInbox','projects','tasks','rituais'].map(kind => ctx.planner.list(kind)));
  const changes = [];
  const legacy = [];
  const days = new Map();
  const schedule = async () => (await ctx.store.list('agenda')).filter(row => !row.arquivado && row.status !== 'cancelado');
  const hasAgenda = proposals.some(item => item.type === 'agenda');
  const calendar = hasAgenda ? await schedule() : [];
  const rules = hasAgenda ? await ctx.planner.list('agendaRules') : [];
  const strategy = rituals.find(row => row.kind === 'estrategia-projetos');
  const checks = [{kind:'personalInbox',filter:{},rows:inbox}, {kind:'tasks',filter:{},rows:tasks},
    {kind:'rituais',filter:{kind:'estrategia-projetos'},rows:rituals.filter(row => row.kind === 'estrategia-projetos')}];
  if (hasAgenda) checks.push({kind:'agendaRules',filter:{},rows:rules});
  if (proposals.some(item => item.type === 'passo')) checks.push({kind:'projects',filter:{},rows:projects});
  const seenProjects = new Set();
  for (const item of proposals) {
    const name = item.name?.trim();
    if (!name || name.length > 150 || !validDate(item.date)) throw new UserError('Informe um título e uma data válida para cada ação.');
    if (item.type === 'passo') {
      const project = projects.find(row => row.id === item.project);
      if (!project || project.state !== 'em_andamento' || seenProjects.has(project.id)) {
        throw new UserError('Escolha um projeto em andamento e proponha um passo por projeto.');
      }
      if (projects.filter(row => row.state === 'em_andamento' && row.strategic).length > (strategy?.limit ?? 3) && project.strategic) {
        throw new UserError('Revise o limite de projetos estratégicos antes de adicionar próximos passos.');
      }
      const task = tasks.find(row => row.id === item.dependency);
      if (item.dependency && (!task || task.project !== project.id || task.state !== 'concluida')) {
        throw new UserError('O próximo passo ainda depende de uma etapa que não foi concluída.');
      }
      seenProjects.add(project.id);
      changes.push({kind:'projects',id:project.id,before:project,fields:{nextAction:name,nextActionReview:source}});
    } else if (item.type === 'prioridade') {
      const task = tasks.find(row => row.id === item.dependency && !['concluida','cancelada','arquivada'].includes(row.state));
      if (!task) throw new UserError('Escolha uma tarefa em aberto para priorizar.');
      const current = rituals.find(row => row.date === item.date);
      const day = days.get(item.date) ?? {current, picks:[...(current?.priorityTasks ?? [])]};
      if (day.picks.includes(task.id)) throw new UserError('Essa tarefa já foi escolhida para o dia.');
      if (day.picks.length >= 3) throw new UserError('O dia já tem três prioridades.');
      day.picks.push(task.id);
      days.set(item.date,day);
    } else if (item.type === 'agenda') {
      if (!ctx.enabledModules.includes('agenda') || !ctx.planner.canCommitMixed) {
        throw new UserError('Abra a versão autenticada com a Agenda ativa.');
      }
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time) || !Number.isInteger(Number(item.minutes)) ||
          Number(item.minutes) < 5 || Number(item.minutes) > 240) throw new UserError('Informe um horário e uma duração de 5 a 240 minutos.');
      const inicio = toInstant(item.date + 'T' + item.time,ctx.zone);
      const fim = new Date(Date.parse(inicio) + Number(item.minutes) * 60000).toISOString();
      const occurrences = await projectedAgenda(rules,calendar,item.date,item.date);
      if ([...occurrences,...legacy.map(entry => entry.fields)].some(row => !row.arquivado && row.status !== 'cancelado' && row.inicio &&
        Date.parse(row.inicio) < Date.parse(fim) && (row.fim ? Date.parse(row.fim) > Date.parse(inicio) : Date.parse(row.inicio) >= Date.parse(inicio)))) {
        throw new UserError('Já há um compromisso nesse horário. Escolha outro intervalo.');
      }
      legacy.push({table:'agenda',id:crypto.randomUUID(),before:null,fields:{
        titulo:name,inicio,fim,categoria:'Planejamento',status:'agendado',revisao_origem:0,descricao:'Proposta da revisão ' + source,
      }});
    } else if (item.type === 'tarefa') {
      const staged = changes.filter(change => change.kind === 'personalInbox').map(change => change.fields);
      const sameDay = [...inbox,...staged].filter(row => row.date === item.date && !row.done);
      if (sameDay.some(row => normalize(row.name) === normalize(name))) throw new UserError('Essa ação já está na caixa de entrada para a data escolhida.');
      const id = crypto.randomUUID();
      changes.push({kind:'personalInbox',id,before:null,fields:{id,name,date:item.date,kind:item.type,done:false,reviewSource:source}});
    } else {
      throw new UserError('Escolha uma ação compatível com a revisão.');
    }
  }
  for (const [date,{current,picks}] of days) {
    const id = current?.id ?? crypto.randomUUID();
    changes.push({kind:'rituais',id,identity:{date},before:current ?? null,fields:{id,date,priorityTasks:picks}});
  }
  return {id:crypto.randomUUID(),changes,checks,legacy,calendar, schedule,requiresConfirmation:true};
}
