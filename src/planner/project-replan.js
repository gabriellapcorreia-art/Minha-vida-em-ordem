import { dayInZone, nextDay, toInstant } from '../domain.js';
import { dependencies, eventOnDay } from './rules.js';

export function proposeProjectReplan({ project, tasks, agenda, today, zone, hour, minutes, expenses = [], days = 14 }) {
  const active = tasks.filter(row => row.project === project.id && !['cancelada','arquivada'].includes(row.state));
  const cost = active.reduce((sum, row) => sum + Number(row.cost ?? 0), 0);
  const actual = expenses.reduce((sum, row) => sum + Number(row.value ?? 0), 0);
  if (project.budget != null && actual > project.budget) return { moves: [], reason: 'As despesas realizadas vinculadas superam o orçamento. Revise a situação antes de reagendar.' };
  if (project.budget != null && cost > project.budget) return { moves: [], reason: 'O custo previsto ultrapassa o orçamento. Revise os custos antes de reagendar.' };
  const pending = active.filter(row => row.deadline && row.deadline < today && row.state !== 'concluida');
  const movable = new Set(pending.map(row => row.id));
  const booked = agenda.filter(row => !row.arquivado && row.status === 'agendado' && !movable.has(row.id));
  const rank = { alta: 0, normal: 1, baixa: 2 };
  pending.sort((a, b) => (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1) || a.deadline.localeCompare(b.deadline));
  const done = new Set(active.filter(row => row.state === 'concluida').map(row => row.id));
  const moves = [];
  let day = today;
  for (let index = 0; index < days; index++) {
    day = nextDay(day);
    if (project.deadline && day > project.deadline) break;
    let start;
    try { start = Date.parse(toInstant(day + 'T' + hour, zone)); } catch { continue; }
    const end = start + minutes * 60000;
    if (booked.some(event => event.dia_inteiro ? eventOnDay(event, day, value => dayInZone(new Date(value), zone)) :
      Date.parse(event.inicio) < end && (event.fim ? Date.parse(event.fim) : Date.parse(event.inicio) + 60000) > start)) continue;
    const task = pending.find(row => !done.has(row.id) && dependencies(row).every(id => done.has(id)));
    if (!task) break;
    moves.push({ task, day, hour, minutes });
    done.add(task.id);
  }
  const budgetNote = expenses.length ? ' Despesas vinculadas realizadas: R$ ' + actual.toFixed(2).replace('.', ',') + '.' : '';
  return { moves, reason: pending.length + ' etapa(s) em atraso · ' + moves.length +
    ' proposta(s) em horários declarados e sem conflito registrado · ' + (pending.length - moves.length) + ' sem encaixe ou com dependência pendente.' + budgetNote };
}
