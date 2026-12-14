import { localDateTime, toInstant } from '../domain.js';
import { taskDependency } from './rules.js';

export function taskEventState(state) {
  if (state === 'concluida') return 'concluido';
  if (['cancelada', 'arquivada'].includes(state)) return 'cancelado';
  return 'agendado';
}

export function taskAgendaFields(task, project, zone, time = task.agendaTime ?? '', previous) {
  if (!task.deadline) return {status:'cancelado'};
  const inicio = toInstant(task.deadline + 'T' + (time || '12:00'),zone);
  const duration = previous?.fim ? Date.parse(previous.fim) - Date.parse(previous.inicio) : 0;
  return {
    titulo:task.name, descricao:'Tarefa do projeto ' + project.name, categoria:'Projetos',
    inicio, dia_inteiro:!time,
    ...(previous?.fim && {fim:time && duration > 0 ? new Date(Date.parse(inicio) + duration).toISOString() : null}),
    status:taskEventState(task.state),
  };
}

export async function syncTaskEvent(store, task, project, zone, time = task.agendaTime ?? '') {
  const find = async () => (await store.list('agenda')).find(row => row.id === task.id);
  const existing = await find();
  if (!task.deadline) {
    if (existing) return store.update('agenda', task.id, { status: 'cancelado' });
    return;
  }
  const fields = taskAgendaFields(task,project,zone,time,existing);
  if (existing) return store.update('agenda', task.id, fields);
  try {
    return await store.add('agenda', { ...fields, id: task.id });
  } catch (error) {
    if (error.code !== '23505' || !await find()) throw error;
    return store.update('agenda', task.id, fields);
  }
}

export async function saveSyncedTask(ctx, project, fields, previous) {
  const enabled = ctx.enabledModules.includes('agenda');
  if (ctx.planner.canCommitMixed) {
    const id = previous?.id ?? crypto.randomUUID();
    const task = {...previous,...fields,id,agendaPending:false,
      ...(fields.state === 'concluida' && previous?.state !== fields.state && {completedDay:ctx.today})};
    const event = enabled ? (await ctx.store.list('agenda')).find(row => row.id === id) ?? null : null;
    const legacy = enabled && (event || task.deadline) ? [{table:'agenda', id, before:event,
      fields:taskAgendaFields(task,project,ctx.zone,task.agendaTime,event)}] : [];
    await ctx.planner.commitAurora(crypto.randomUUID(), [{
      kind:'tasks',id,before:previous ?? null,fields:task,validate:(row,rows) => taskDependency(row,rows('tasks')),
    }],legacy,[{kind:'projects',before:project}]);
    return (await ctx.planner.list('tasks')).find(row => row.id === id) ?? task;
  }

  const current = await ctx.planner.save('tasks', { ...fields, agendaPending: enabled }, previous?.id,
    (row, rows) => taskDependency(row, rows('tasks')));
  if (!enabled) return current;
  try {
    await syncTaskEvent(ctx.store, current, project, ctx.zone);
    return await ctx.planner.save('tasks', { agendaPending: false }, current.id);
  } catch {
    // A tarefa já foi persistida. O mesmo ID será reaproveitado ao tentar novamente.
    return current;
  }
}

export function taskTime(task, event, zone) {
  return task.agendaTime ?? (event && !event.dia_inteiro ? localDateTime(event.inicio, zone).slice(11) : '');
}
