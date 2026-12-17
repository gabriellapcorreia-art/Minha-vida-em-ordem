import { UserError } from './errors.js';
export const defaultZone = 'America/Sao_Paulo';

export function dayInZone(date = new Date(), timeZone = defaultZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = type => parts.find(value => value.type === type).value;
  return [part('year'), part('month'), part('day')].join('-');
}

export function nextDay(day) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function localDateTime(iso, timeZone) {
  if (!iso) return '';
  const date = new Date(iso);
  const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date);
  return dayInZone(date, timeZone) + 'T' + time;
}

export function toInstant(value, timeZone) {
  const naive = Date.parse(value + 'Z');
  if (!Number.isFinite(naive)) throw new UserError('Informe uma data e hora válidas.');
  const offsets = new Set([-86400000, 0, 86400000].map(delta => {
    const sample = naive + delta;
    return Date.parse(localDateTime(new Date(sample), timeZone) + 'Z') - sample;
  }));
  const candidates = [...offsets]
    .map(offset => naive - offset)
    .filter(instant => localDateTime(new Date(instant), timeZone) === value)
    .sort((a, b) => a - b);
  if (!candidates.length) throw new UserError('Esse horário não existe no fuso escolhido.');
  return new Date(candidates[0]).toISOString();
}

export const statusLabels = {
  concluido: 'Concluído', nao_concluido: 'Não concluído',
  nao_programado: 'Não programado', nao_registrado: 'Sem registro',
};

export function normalize(text) {
  return text.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

export function parseCommand(input, today) {
  const text = input.trim();
  let match = text.match(/^adicionar\s+(.+?)\s+[àa] lista de compras$/i);
  if (match) return { type: 'purchase', name: match[1].trim() };
  match = text.match(/^conclu[ií]\s+(.+)$/i);
  if (match) return { type: 'habit', name: match[1].trim(), day: today };
  match = text.match(/^marcar\s+(.+?)\s+(hoje|amanh[ãa])\s+[àa]s\s+(\d{1,2})(?:h(\d{2})?|:(\d{2}))$/i);
  if (!match) return null;
  const hour = Number(match[3]);
  const minute = Number(match[4] ?? match[5] ?? 0);
  if (hour > 23 || minute > 59) throw new UserError('Informe um horário válido.');
  const day = normalize(match[2]) === 'hoje' ? today : nextDay(today);
  const time = [hour, minute].map(part => String(part).padStart(2, '0')).join(':');
  return { type: 'event', name: match[1].trim(), start: day + 'T' + time };
}

export function countText(count,singular,plural) {
  return count.toLocaleString('pt-BR') + ' ' + (count === 1 ? singular : plural);
}
