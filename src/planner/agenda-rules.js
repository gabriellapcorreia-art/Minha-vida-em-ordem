import { UserError } from '../errors.js';
import { localDateTime, normalize, toInstant } from '../domain.js';

const step = 86400000;
const ordinal = day => Math.floor(Date.parse(day + 'T00:00Z') / step);
const civil = day => new Date(day * step).toISOString().slice(0, 10);
const valid = day => /^\d{4}-\d{2}-\d{2}$/.test(day ?? '') && Number.isFinite(ordinal(day)) && civil(ordinal(day)) === day;
const types = ['diaria','semanal','mensal','anual'];

export function agendaRule(event, zone, options) {
  const [start, time] = localDateTime(event.inicio, zone).split('T');
  const interval = Number(options.interval || 1);
  const count = options.count ? Number(options.count) : null;
  const end = options.end || '';
  const weekdays = [...new Set(options.weekdays ?? [])].sort((a,b) => a-b);
  if (!valid(start) || !types.includes(options.frequency) || !Number.isInteger(interval) || interval < 1 || interval > 365 ||
      count !== null && (!Number.isInteger(count) || count < 1 || count > 3660) || end && (!valid(end) || end < start) ||
      weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6) || options.frequency !== 'semanal' && weekdays.length) {
    throw new UserError('Confira a frequência, o intervalo e o limite da série.');
  }
  return {
    name: event.titulo, start, validFrom: start, end, time, interval, count,
    frequency: options.frequency, weekdays, zone, allDay: Boolean(event.dia_inteiro),
    duration: event.fim ? Date.parse(event.fim) - Date.parse(event.inicio) : null,
    category: event.categoria ?? 'Pessoal', location: event.local ?? '', note: event.descricao ?? '',
  };
}

export function ruleDates(rule, from, through) {
  if (![rule.start, from, through].every(valid) || from > through || ordinal(through) - ordinal(from) > 62 ||
      !types.includes(rule.frequency) || !Number.isSafeInteger(rule.interval) || rule.interval < 1 ||
      rule.count != null && (!Number.isSafeInteger(rule.count) || rule.count < 1 || rule.count > 3660)) return [];
  const anchor = ordinal(rule.start);
  const first = Math.max(anchor, ordinal(from));
  const last = Math.min(ordinal(through), rule.end ? ordinal(rule.end) : Infinity);
  const indexDates = [];
  const add = day => { if (day >= first && day <= last) indexDates.push(civil(day)); };
  if (first > last) return indexDates;
  if (rule.frequency === 'diaria') {
    const startIndex = Math.ceil((first - anchor) / rule.interval);
    const stopIndex = Math.min(Math.floor((last - anchor) / rule.interval), (rule.count ?? Infinity) - 1);
    for (let index = startIndex; index <= stopIndex; index++) add(anchor + index * rule.interval);
    return indexDates;
  }
  const initial = new Date(anchor * step);
  let seen = 0;
  if (rule.frequency === 'semanal') {
    const monday = anchor - (initial.getUTCDay() + 6) % 7;
    const weekdays = (rule.weekdays?.length ? rule.weekdays : [initial.getUTCDay()]).map(day => (day + 6) % 7).sort((a,b) => a-b);
    const blocks = 7 * rule.interval;
    const startBlock = Math.max(0, Math.floor((first - monday) / blocks));
    if (startBlock > 0) seen = startBlock * weekdays.length - weekdays.filter(day => monday + day < anchor).length;
    for (let week = startBlock; monday + week * blocks <= last && seen < (rule.count ?? Infinity); week++) {
      for (const day of weekdays) {
        const candidate = monday + week * blocks + day;
        if (candidate >= anchor && candidate <= last && seen++ < (rule.count ?? Infinity)) add(candidate);
      }
    }
    return indexDates;
  }
  const startMonth = initial.getUTCFullYear() * 12 + initial.getUTCMonth();
  const lastDate = new Date(last * step);
  const lastMonth = lastDate.getUTCFullYear() * 12 + lastDate.getUTCMonth();
  const stride = rule.interval * (rule.frequency === 'anual' ? 12 : 1);
  const lower = new Date(first * step);
  const lowerMonth = lower.getUTCFullYear() * 12 + lower.getUTCMonth();
  const initialIndex = rule.count ? 0 : Math.max(0, Math.floor((lowerMonth - startMonth) / stride));
  for (let index = initialIndex; startMonth + index * stride <= lastMonth && seen < (rule.count ?? Infinity); index++) {
    const month = startMonth + index * stride;
    const year = Math.floor(month / 12);
    const next = new Date(0);
    next.setUTCFullYear(year, month % 12, initial.getUTCDate());
    if (next.getUTCMonth() !== month % 12) continue;
    const candidate = Math.floor(next.getTime() / step);
    if (candidate <= last) { seen++; add(candidate); }
  }
  return indexDates;
}

async function stableId(series, day) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(series + '/' + day)));
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes.slice(0, 16)].map(byte => byte.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

function occurrenceFields(rule, series, day) {
  let inicio;
  try { inicio = toInstant(day + 'T' + rule.time, rule.zone); }
  catch { return null; }
  return { titulo: rule.name, inicio, fim: rule.duration === null ? null : new Date(Date.parse(inicio) + rule.duration).toISOString(),
    categoria: rule.category, local: rule.location || null, descricao: rule.note || null,
    dia_inteiro: rule.allDay, serie_id: series, serie_ocorrencia: day,
    serie_excecao: false, arquivado: false };
}

export async function agendaWindowActions(rules, events, from, through) {
  const wanted = new Map();
  const existingIds = new Map(events.filter(row => row.serie_id && row.serie_ocorrencia)
    .map(row => [row.serie_id + '/' + row.serie_ocorrencia, row.id]));
  const groups = new Map();
  for (const rule of rules) {
    if (!valid(rule.start) || !valid(rule.validFrom)) continue;
    const series = rule.root ?? rule.id;
    const entries = groups.get(series) ?? [];
    entries.push(rule);
    groups.set(series, entries);
  }
  for (const [series, entries] of groups) {
    entries.sort((a,b) => a.validFrom.localeCompare(b.validFrom));
    for (const [index, rule] of entries.entries()) {
      const lower = from > rule.validFrom ? from : rule.validFrom;
      const next = entries[index + 1]?.validFrom;
      const upper = next && through >= next ? civil(ordinal(next) - 1) : through;
      if (rule.archived || rule.cancelled) continue;
      for (const day of ruleDates(rule, lower, upper)) {
        const fields = occurrenceFields(rule, series, day);
        if (fields) wanted.set(existingIds.get(series + '/' + day) ?? await stableId(series, day), fields);
      }
    }
  }
  const actions = [];
  for (const row of events) {
    if (!groups.has(row.serie_id) || row.serie_ocorrencia < from) continue;
    const day = row.serie_ocorrencia;
    const rule = day > through ? groups.get(row.serie_id).filter(item => item.validFrom <= day).at(-1) : null;
    const fields = rule && !rule.archived && !rule.cancelled && ruleDates(rule, day, day).length
      ? occurrenceFields(rule, row.serie_id, day) : wanted.get(row.id);
    wanted.delete(row.id);
    if (row.serie_excecao || row.status !== 'agendado') continue;
    if (!fields) {
      if (!row.arquivado) actions.push({ table: 'agenda', id: row.id, before: row, fields: { arquivado: true } });
    } else if (Object.keys(fields).some(key => key === 'inicio' || key === 'fim'
      ? (fields[key] === null ? row[key] !== null : Date.parse(fields[key]) !== Date.parse(row[key])) : fields[key] !== row[key])) {
      actions.push({ table: 'agenda', id: row.id, before: row, fields });
    }
  }
  for (const [id, fields] of wanted) actions.push({ table: 'agenda', id, before: null, fields });
  return actions;
}

export async function projectedAgenda(rules, existing, from, through = civil(ordinal(from) + 30)) {
  const current = new Map(existing.map(row => [row.id, row]));
  for (const action of await agendaWindowActions(rules, existing, from, through)) {
    current.set(action.id, { status: 'agendado', ...current.get(action.id), ...action.fields, id: action.id });
  }
  return [...current.values()];
}

export async function materializeAgenda(ctx, { from = ctx.today, through = civil(ordinal(from) + 30), snapshot = false, projectOnly = false } = {}) {
  const enabled = ctx.enabledModules.includes('agenda');
  if (projectOnly || ctx.previewDate) {
    if (!snapshot || !enabled) return snapshot ? {rules:[],items:[]} : undefined;
    const [rules,items] = await Promise.all([ctx.planner.list('agendaRules'),ctx.store.list('agenda')]);
    return {rules,items:await projectedAgenda(rules,items,from,through)};
  }
  if (!ctx.planner?.canCommitMixed || !enabled) {
    if (snapshot) return { rules: [], items: enabled ? await ctx.store.list('agenda') : [] };
    return;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const [rules, items] = snapshot
      ? await Promise.all([ctx.planner.list('agendaRules'),ctx.store.list('agenda')])
      : [await ctx.planner.list('agendaRules')];
    if (!rules.length) return snapshot ? { rules,items } : undefined;
    const actions = await agendaWindowActions(rules,items ?? await ctx.store.list('agenda'),from,through);
    try {
      for (let index = 0; index < actions.length; index += 16) await ctx.planner.materializeAgenda(actions.slice(index,index + 16),rules);
      if (snapshot) {
        if (!actions.length) return { rules,items };
        const [freshRules,freshItems] = await Promise.all([ctx.planner.list('agendaRules'),ctx.store.list('agenda')]);
        return { rules:freshRules,items:freshItems };
      }
      return;
    } catch (error) {
      if (attempt || !/outro dispositivo|outra sessão/.test(error.message)) throw error;
    }
  }
}

export function agendaRulePatch(rules, rule, changes, today, effective = today) {
  const root = rule.root ?? rule.id;
  if (!valid(effective) || effective < today) throw new UserError('Escolha hoje ou uma data futura para aplicar a regra.');
  const validFrom = effective > rule.start ? effective : rule.start;
  const current = rules.find(row => (row.root ?? row.id) === root && row.validFrom === validFrom);
  const { id, ...fields } = rule;
  const version = { ...fields, ...changes, root, validFrom };
  if (version.protected && (!version.end || ordinal(version.end) - ordinal(validFrom) > 366)) {
    throw new UserError('Mantenha uma data final de até um ano para a série reservada.');
  }
  if (!version.name || version.name.length > 150) throw new UserError('Informe um título de até 150 caracteres.');
  const validated = agendaRule({ titulo: version.name, inicio: toInstant(version.start + 'T12:00', version.zone) },
    version.zone, version);
  Object.assign(version, { frequency: validated.frequency, weekdays: validated.weekdays, interval: validated.interval,
    end: validated.end, count: validated.count });
  if (version.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(version.time)) throw new UserError('Informe um horário válido.');
  return { kind: 'agendaRules', id: current?.id ?? crypto.randomUUID(), before: current ?? null, fields: version,
    validate: (_, list) => {
      if (!current && list('agendaRules').some(row => (row.root ?? row.id) === root && row.validFrom === validFrom)) {
        throw new UserError('A série mudou em outra sessão. Atualize a Agenda.');
      }
    } };
}

export function recentAgendaRules(rows) {
  const byId = new Map();
  for (const row of rows) {
    if (!valid(row.start) || !valid(row.validFrom)) continue;
    const root = row.root ?? row.id;
    if (!byId.has(root) || byId.get(root).validFrom <= row.validFrom) byId.set(root, row);
  }
  return [...byId.values()];
}

export function validateAgendaRuleCreation(row, list) {
  if (recentAgendaRules(list('agendaRules')).some(other => other.id !== row.id && (
      (other.root ?? other.id) === (row.root ?? row.id) || !row.root && !other.archived && normalize(other.name) === normalize(row.name) &&
      other.start === row.start && other.time === row.time))) {
    throw new UserError('Já existe uma regra para esta série ou para este título e início.');
  }
}

export function adoptFiniteSeries(agenda, series, options, today, zone) {
  const rows = agenda.filter(row => row.serie_id === series).sort((a,b) => a.serie_ocorrencia.localeCompare(b.serie_ocorrencia));
  if (!rows.length) throw new UserError('A série anterior está indisponível.');
  const [first] = rows;
  const example = rows.find(row => !row.serie_excecao) ?? first;
  const [, time] = localDateTime(example.inicio, zone).split('T');
  const start = toInstant(first.serie_ocorrencia + 'T' + time, zone);
  const fields = agendaRule({ ...example, inicio: start,
    fim: example.fim ? new Date(Date.parse(start) + Date.parse(example.fim) - Date.parse(example.inicio)).toISOString() : null }, zone, options);
  return { ...fields, root: series, validFrom: today > first.serie_ocorrencia ? today : first.serie_ocorrencia };
}
