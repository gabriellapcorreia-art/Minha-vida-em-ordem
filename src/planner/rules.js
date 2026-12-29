import { UserError } from '../errors.js';

export const periods = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
export const projectStates = { ideia: 'Banco de ideias', planejado: 'Planejamento', em_andamento: 'Execução', pausado: 'Pausado', concluido: 'Concluído', arquivado: 'Arquivado' };
export const taskStates = { aberta: 'A fazer', em_andamento: 'Em andamento', concluida: 'Concluída', cancelada: 'Cancelada', arquivada: 'Arquivada' };
export const priorities = { baixa: 'Baixa', normal: 'Normal', alta: 'Alta' };
export const studyKinds = { novo: 'Conteúdo novo', revisao: 'Revisão', diagnostico: 'Diagnóstico', fixacao: 'Fixação', treinamento: 'Treinamento' };
export const bookStates = { desejado: 'Desejado', leitura: 'Em leitura', pausado: 'Pausado', concluido: 'Concluído', abandonado: 'Abandonado' };
export const goalModes = { manual: 'Manual (%)', numerico: 'Numérico', projetos: 'Automático por tarefas', habitos: 'Automático por hábitos', treinos: 'Automático por dias de treino' };
export const goalStates = { ativa: 'Ativa', pausada: 'Pausada', concluida: 'Concluída', cancelada: 'Cancelada', arquivada: 'Arquivada' };

export function number(value, { min = 0, max = Infinity, integer = false } = {}) {
  const n = Number(value);
  if (value === '' || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new UserError('Informe um valor numérico válido.');
  }
  return n;
}

export function safeLink(text) {
  const input = text.trim();
  if (!input) return '';
  try {
    const url = new URL(input);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* Validação tratada abaixo. */ }
  throw new UserError('Use um endereço HTTP ou HTTPS válido.');
}

export function goalProgress(goal, { logs, tasks, records, habits, workouts, today }) {
  if (goal.planningTaskIds?.length) {
    const ids = new Set(goal.planningTaskIds);
    const value = new Set(tasks.filter(task=>ids.has(task.id) && task.state === 'concluida' &&
      (!task.completedDay || task.completedDay <= today)).map(task=>task.id)).size;
    return {value,target:ids.size,unit:'tarefas vinculadas'};
  }
  if (goal.mode === 'treinos') {
    const unit = 'dias de treino';
    if (!workouts) return { value:null, target:goal.target, unit };
    const value = new Set(workouts.filter(row => row.status === 'realizado' && row.date >= goal.createdDay &&
      row.date <= (goal.deadline || today) && row.date <= today).map(row => row.date)).size;
    return { value, target:goal.target, unit };
  }
  if (goal.mode === 'projetos') {
    const active = tasks.filter(task => (goal.projects ?? [goal.project]).includes(task.project) && !['arquivada', 'cancelada'].includes(task.state));
    return { value: active.filter(task => task.state === 'concluida').length, target: active.length, unit: 'tarefas' };
  }
  if (goal.mode === 'habitos') {
    const linked = new Set(habits.map(habit => habit.id));
    const value = new Set(records.filter(row => linked.has(row.habito_id) && (goal.habits ?? []).includes(row.habito_id) &&
      row.status === 'concluido' && row.data >= goal.createdDay && row.data <= (goal.deadline || today) && row.data <= today)
      .map(row => row.habito_id + ':' + row.data)).size;
    return { value, target: goal.target, unit: 'registros' };
  }
  const last = logs.filter(log => log.goal === goal.id && (!log.date || !today || log.date <= today))
    .sort((a,b) => (a.date ?? '').localeCompare(b.date ?? '')).at(-1);
  return { value: last?.value ?? 0, target: goal.target, unit: goal.unit };
}

export function dependencies(task) {
  return task.dependencies ?? (task.dependency ? [task.dependency] : []);
}

export function taskDependency(task, tasks) {
  const byId = new Map(tasks.map(row => [row.id, row]));
  const stack = new Set([task.id]);
  const checked = new Set();
  function visit(id) {
    if (checked.has(id)) return;
    const child = byId.get(id);
    if (!child || child.project !== task.project || stack.has(id)) throw new UserError('Escolha dependências válidas, sem ciclos.');
    if (task.state === 'concluida' && child.state !== 'concluida') throw new UserError('Conclua as dependências antes desta tarefa.');
    stack.add(id);
    for (const dependency of dependencies(child)) visit(dependency);
    stack.delete(id);
    checked.add(id);
  }
  for (const id of dependencies(task)) visit(id);
  if (task.state !== 'concluida' && tasks.some(row => dependencies(row).includes(task.id) && row.state === 'concluida')) {
    throw new UserError('Reabra primeiro as tarefas concluídas que dependem desta.');
  }
}

export function bookProgress(pages, current, state) {
  if (pages && current > pages) throw new UserError('A página atual excede o total.');
  return state === 'concluido' ? 100 : pages ? Math.round(current * 100 / pages) : null;
}

export function eventOnDay(row, day, localDay) {
  const start = localDay(row.inicio);
  const end = row.fim ? localDay(row.fim) : start;
  return start <= day && day <= end;
}
