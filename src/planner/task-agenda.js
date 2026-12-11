import { localDateTime, toInstant } from '../domain.js';
import { taskDependency } from './rules.js';

export function taskEventState(state) {
  if (state === 'concluida') return 'concluido';
  if (['cancelada', 'arquivada'].includes(state)) return 'cancelado';
  return 'agendado';
}

export async function syncTaskEvent(store, task, project, zone, time = task.agendaTime ?? '') {
  const find = async () => (await store.list('agenda')).find(row => row.id === task.id);
  const existing = await find();
  if (!task.deadline) {
    if (existing) return store.update('agenda', task.id, { status: 'cancelado' });
    return;
  }
  const fields = {
    titulo: task.name, descricao: 'Tarefa do projeto ' + project.name, categoria: 'Projetos',
    inicio: toInstant(task.deadline + 'T' + (time || '12:00'), zone), dia_inteiro: !time,
    status: taskEventState(task.state),
  };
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
