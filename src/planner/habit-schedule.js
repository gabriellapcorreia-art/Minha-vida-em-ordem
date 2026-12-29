import { dayInZone } from '../domain.js';
import { UserError } from '../errors.js';

export function habitScheduled(habit, day, zone, origin) {
  if (habit.ativo === false) return false;
  origin ??= habit.created_at ? dayInZone(new Date(habit.created_at), zone) : day;
  if (day < origin) return false;
  const changes = Array.isArray(habit.programacao) ? habit.programacao : [];
  const rule = changes.filter(row => !row.waitingEvent && row.from <= day).sort((a, b) => a.from.localeCompare(b.from)).at(-1);
  if (!rule) return !changes.some(row => row.startsLater) && (!habit.frequencia || ['diaria', 'diária'].includes(habit.frequencia));
  if (rule.until && day > rule.until) return false;
  const distance = (Date.parse(day) - Date.parse(rule.from)) / 86400000;
  if (['mensal','trimestral','anual'].includes(rule.mode)) {
    const current = new Date(day + 'T00:00Z');
    const last = new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+1,0)).getUTCDate();
    const months = (current.getUTCFullYear() - Number(rule.from.slice(0,4))) * 12 + current.getUTCMonth() + 1 - Number(rule.from.slice(5,7));
    if (months % rule.interval !== 0) return false;
    return current.getUTCDate() === Math.min(Number(rule.from.slice(-2)),last);
  }
  if (rule.mode === 'dias') return rule.days.includes(new Date(day + 'T00:00Z').getUTCDay());
  return distance % rule.interval === 0;
}

export function newHabitSchedule(previous, input, effective, origin = effective, {startsLater = false} = {}) {
  const mode = input.frequency;
  const interval = { diaria: 1, semanal: 7, quinzenal: 14, mensal: 1, trimestral:3, anual:12, alternada: 2, intervalo: Number(input.interval), dias: 1 }[mode];
  const days = Array.from({ length: 7 }, (_, index) => index).filter(index => input['dia_' + index]);
  if (!Number.isInteger(interval) || interval < 1 || interval > 365 || mode === 'dias' && !days.length) {
    throw new UserError('Confira a frequência, os dias e o intervalo.');
  }
  const entries = Array.isArray(previous) ? previous : [];
  const prior = !startsLater && !entries.length && origin < effective ? [{ from: origin, mode: 'diaria', interval: 1, days: [] }] : entries;
  const next = { from: effective, mode, interval, days: mode === 'dias' ? days : [], ...(startsLater && {startsLater:true}) };
  const last = prior.at(-1);
  if (last && last.mode === next.mode && last.interval === next.interval && !last.until && JSON.stringify(last.days) === JSON.stringify(next.days)) return prior;
  return [...prior.filter(rule => rule.from < effective), next];
}

export function cadenceForHabit(name = '') {
  const text = name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  if (/\b(?:se|conforme|quando|opcional|ou)\b/.test(text)) return null;
  const known = [
    ['diaria',/\b(?:diariamente|diari[ao]s?|todos os dias)\b/],
    ['semanal',/\bsemanal(?:mente)?\b/],
    ['quinzenal',/\bquinzenal(?:mente)?\b/],
    ['mensal',/\bmensal(?:mente)?\b/],
    ['trimestral',/\btrimestral(?:mente)?\b/],
    ['anual',/\banual(?:mente)?\b/],
  ].filter(([,pattern])=>pattern.test(text));
  return known.length === 1 ? known[0][0] : null;
}

export const habitDayLabels = {
  concluido:'Concluído', nao_concluido:'Não realizado', nao_registrado:'Sem registro',
  previsto:'Previsto', ainda_nao_iniciado:'Ainda não iniciado', aguardando_condicao:'Aguardando condição',
  sem_programacao:'Sem programação definida', nao_programado:'Não programado', dispensado:'Dispensado nesta versão',
  inativo:'Inativo',
};

export function habitDayState(habit,{day,today,zone,status,excluded = []}) {
  if (['concluido','nao_concluido','nao_programado'].includes(status)) return status;
  if (habit.ativo === false) return habit.programacao?.length ? 'inativo' : 'sem_programacao';
  if (habitScheduled(habit,day,zone)) {
    if (excluded.includes('habit:' + habit.id)) return 'dispensado';
    return day > today ? 'previsto' : 'nao_registrado';
  }
  const rules = habit.programacao ?? [];
  if (rules.some(rule=>rule.waitingEvent) && !rules.some(rule=>!rule.waitingEvent && rule.from <= day)) return 'aguardando_condicao';
  if (rules.some(rule=>!rule.waitingEvent && rule.from > day) && !rules.some(rule=>!rule.waitingEvent && rule.from <= day)) return 'ainda_nao_iniciado';
  return 'nao_programado';
}
