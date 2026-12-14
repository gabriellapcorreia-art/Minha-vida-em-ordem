import { validateCustomEntry } from './custom-areas.js';
import { tripSummary, tripSummaryLines } from '../life/trip-summary.js';
import { archivePrivateRecord, diaryAudit } from '../life/private-diary.js';
import { materializeAgenda } from './agenda-rules.js';
import { UserError } from '../errors.js';
import { localDateTime, nextDay, normalize, toInstant } from '../domain.js';
import { groups, templates } from '../life/catalog.js';
import { familyAudit, familyHabit, familyOccurrencePlan, spiritualOccurrence, houseReference, lifeAgendaPatch, linkedLifeCategories, lifeFields, lifeCorrection, preserveManualWishState, validateHouseEdit, validateLifeRecord } from '../life/operations.js';

const catalog = new Map(Object.entries(groups).flatMap(([route, group]) =>
  Object.entries(group.entities).filter(([kind]) => !['extratos','intestino'].includes(kind)).map(([kind, [label]]) => [kind, { route, label }])));

export function parseRecordCommand(text) {
  const meal = /^(?:regist(?:re|rar) (?:uma )?refei[çc][ãa]o|comi)\s*:?\s+([^|]+?)(?:\s+às\s+(\d{2}:\d{2}))?$/iu.exec(text.trim());
  if (meal) return {type:'records',verb:'criar',kinds:['refeicoes'],
    detail:'Refeição | data=hoje | food=' + meal[1].trim() + (meal[2] ? ' | time=' + meal[2] : '')};
  const match = text.match(/^(consultar|mostrar|criar|adicionar|editar|corrigir|concluir|finalizar|reagendar|adiar|cancelar|arquivar|reativar|repetir)\s+(?:em\s+)?(área\s+|area\s+)?([^:]+?)(?:\s*:\s*(.+))?$/iu);
  if (!match) return null;
  const target = normalize(match[3]);
  const candidates = [...catalog].filter(([kind, meta]) => [normalize(kind), normalize(meta.label)].includes(target));
  if (!match[2] && !candidates.length) return null;
  const verb = { mostrar: 'consultar', adicionar: 'criar', corrigir: 'editar', finalizar: 'concluir', adiar: 'reagendar' };
  return { type: 'records', verb: verb[normalize(match[1])] ?? normalize(match[1]), area: match[2] && match[3].trim(),
    kinds: candidates.map(([kind]) => kind), detail: match[4] };
}

function unique(rows, name) {
  const matches = rows.filter(row => normalize(row.name) === normalize(name ?? ''));
  if (matches.length !== 1) throw new UserError('Informe o título exato de um único registro.');
  return matches[0];
}

function dateValue(value, today) {
  const relative = { hoje: 0, amanha: 1, 'depois de amanha': 2 };
  const offset = relative[normalize(value)];
  if (offset !== undefined) {
    for (let i = 0; i < offset; i++) today = nextDay(today);
    return today;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value) return value;
  throw new UserError('Informe hoje, amanhã, depois de amanhã ou a data no formato AAAA-MM-DD.');
}

function inputs(detail) {
  const [name, ...pairs] = (detail ?? '').split('|').map(part => part.trim());
  const fields = Object.create(null);
  for (const pair of pairs) {
    const [key, ...tail] = pair.split('=');
    const label = normalize(key.trim());
    if (!label || !tail.length || Object.hasOwn(fields, label)) throw new UserError('Use campo=valor, sem campos repetidos.');
    fields[label] = tail.join('=').trim();
  }
  return { name, fields };
}

export function parseAgendaChange(text) {
  const match = text.match(/^(concluir|finalizar|cancelar|reagendar|adiar|renomear|arquivar|reativar|reabrir)\s+compromisso\s*:\s*(.+)$/iu);
  return match && { verb: normalize(match[1]), detail: match[2] };
}

export async function prepareAgendaChange(ctx, action, { linked = false, care = [] } = {}) {
  if (!ctx.enabledModules.includes('agenda')) throw new UserError('A Agenda está desativada.');
  const { name, fields } = inputs(action.detail);
  const occurrence = fields.ocorrencia && dateValue(fields.ocorrencia, ctx.today);
  await materializeAgenda(ctx, occurrence && occurrence >= ctx.today ? { from: occurrence } : {});
  const [agenda, tasks, life] = await Promise.all([ctx.store.list('agenda'), ctx.planner.list('tasks'),
    Promise.all([...catalog.keys()].filter(kind => templates[kind][1].date).map(kind => ctx.planner.list(kind)))]);
  delete fields.ocorrencia;
  const event = unique(agenda.filter(row => (!action.reference || row.id === action.reference) &&
    (!occurrence || row.serie_ocorrencia === occurrence || !row.serie_id && localDateTime(row.inicio, ctx.zone).slice(0, 10) === occurrence)).map(row => ({ ...row, name: row.titulo })), name);
  const task = tasks.find(row => row.id === event.id);
  if (task && !linked || life.flat().some(row => row.id === event.id && row.scheduled) && !care.some(row => row.id === event.id)) {
    throw new UserError('Altere o compromisso no módulo de origem para preservar o vínculo.');
  }
  let patch = null;
  if (['arquivar','reativar'].includes(action.verb) && !task && !Object.keys(fields).length) {
    patch = { arquivado: action.verb === 'arquivar' };
  } else if (['concluir','finalizar','cancelar','reabrir'].includes(action.verb) && !Object.keys(fields).length) {
    patch = { status: action.verb === 'cancelar' ? 'cancelado' : action.verb === 'reabrir' ? 'agendado' : 'concluido' };
  } else if (action.verb === 'renomear' && Object.keys(fields).length === 1 && fields.titulo?.length <= 150 && fields.titulo) {
    patch = { titulo: fields.titulo };
  } else if (['adiar','reagendar'].includes(action.verb) && fields.data && Object.keys(fields).every(key => ['data','hora'].includes(key))) {
    const day = dateValue(fields.data, ctx.today);
    const time = fields.hora ?? localDateTime(event.inicio, ctx.zone).slice(11);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new UserError('Informe hora=HH:MM.');
    const start = toInstant(day + 'T' + time, ctx.zone);
    const duration = event.fim ? Date.parse(event.fim) - Date.parse(event.inicio) : null;
    patch = { inicio: start, fim: duration === null ? null : new Date(Date.parse(start) + duration).toISOString(),
      dia_inteiro: !fields.hora && event.dia_inteiro };
  }
  if (!patch) throw new UserError('Confira os campos da alteração.');
  if (event.serie_id) patch.serie_excecao = true;
  return { event, patch, task };
}

export async function applyAgendaChange(ctx, { event, patch }) {
  const { name, ...expected } = event;
  const current = (await ctx.store.list('agenda')).find(row => row.id === event.id);
  if (!current || Object.keys(expected).some(key => !Object.is(expected[key], current[key]))) {
    throw new UserError('O compromisso mudou em outro dispositivo. Revise e tente novamente.');
  }
  await ctx.store.update('agenda', event.id, patch);
  return 'Compromisso atualizado.';
}

export async function prepareRecordCommand(ctx, action, plan) {
  if (!action.area && action.kinds.length !== 1) throw new UserError('Use o identificador da coleção para evitar ambiguidade.');
  const kind = action.area ? 'customEntries' : action.kinds[0];
  const meta = catalog.get(kind);
  if (meta && !ctx.enabledModules.includes(meta.route)) throw new UserError('Este módulo está desativado.');
  const scope = action.area && unique(await ctx.planner.list('customAreas'), action.area);
  const { name, fields } = inputs(action.detail);
  const kids = kind === 'familia';
  const child = kids && fields.filho && unique(await ctx.planner.list('dependentes'), fields.filho);
  if (kids) delete fields.filho;
  if (kids && !child) throw new UserError('Identifique o espaço com filho=nome.');
  const privateArchive = ['diario','documentos','customEntries'].includes(kind);
  const rows = (await ctx.planner.list(kind)).filter(row => (!scope || row.area === scope.id) && (!child || row.child === 'dependentes:' + child.id));
  if (action.verb === 'consultar') {
    if (Object.keys(fields).length) throw new UserError('A consulta aceita apenas título e escopo.');
    const selected = name ? [unique(rows, name)] : privateArchive ? rows.filter(row => !row.archived) : rows;
    if (kind === 'destinos' && name) {
      const [trip] = selected;
      const [entries,movements] = await Promise.all([ctx.planner.list('roteiros'),
        ctx.enabledModules.includes('financeiro') ? ctx.planner.list('movimentacoes') : []]);
      (plan.reads ??= []).push(trip.name,...tripSummaryLines(tripSummary(trip,entries,movements)));
      return;
    }
    if (kind === 'diario' && name) {
      const [entry] = selected;
      (plan.reads ??= []).push([entry.name,entry.date,entry.archived ? 'Arquivada' : '',entry.note].filter(Boolean).join(' · '));
      return;
    }
    plan.reads ??= [];
    plan.reads.push((scope?.name ?? meta.label) + ' · ' + selected.length + ' registro(s)' +
      (selected.length ? ' · ' + selected.slice(0, 5).map(row => row.name).join(', ') : ''));
    return;
  }
  const house = kind === 'tarefasdomesticas';
  const occurrence = (kids || house || ['cuidados','espiritual'].includes(kind)) && fields.ocorrencia && dateValue(fields.ocorrencia,ctx.today);
  if (occurrence) delete fields.ocorrencia;
  const old = action.verb === 'criar' ? null : unique(occurrence ? rows.filter(row => row.date === occurrence) : rows,name);
  if (privateArchive && ['arquivar','reativar'].includes(action.verb)) {
    if (Object.keys(fields).length) throw new UserError('Informe apenas o título da entrada.');
    plan.changes.push(...archivePrivateRecord(kind,old,action.verb === 'arquivar',ctx.today));
    plan.requiresConfirmation = true;
    plan.steps.push(action.verb + ' entrada privada · ' + old.name);
    return;
  }
  if (kind === 'tratamentos') throw new UserError('Use a tela do módulo para modificar tratamentos ou anexos.');
  if ((kids || kind === 'espiritual') && action.verb === 'repetir') {
    const next = kids ? await familyOccurrencePlan(ctx,old) : await spiritualOccurrence(ctx,old);
    plan.changes.push(...next.changes);
    plan.legacy.push(...next.legacy);
    plan.requiresConfirmation = true;
    plan.steps.push('Registrar próxima ocorrência · ' + next.date);
    return;
  }

  if (!name || name.length > 150) throw new UserError('Informe um título de até 150 caracteres.');
  if ((old?.scheduled && !kids && !house && !['atendimentos','cuidados'].includes(kind) && !Object.hasOwn(linkedLifeCategories,kind)) || (!kids && !house && !['cuidados','espiritual'].includes(kind) && old?.origin) || (kind !== 'espiritual' && old?.source)) throw new UserError('Altere o registro pela tela para manter os vínculos sincronizados.');
  const status = templates[kind]?.[1].status?.options;
  const values = old ? {} : { name };
  const dates = scope ? ['day'] : ['date','due','deadline'].filter(field => templates[kind]?.[1][field]);
  if (action.verb === 'reagendar') {
    if (dates.length !== 1 || !fields.data) throw new UserError('Informe data=amanhã ou uma data explícita.');
    const rescheduleBirthday = kind === 'social' && old?.type === 'aniversario';
    values[rescheduleBirthday ? 'agendaOverride' : dates[0]] = dateValue(fields.data, ctx.today);
    delete fields.data;
  }
  if (['cancelar','concluir','arquivar'].includes(action.verb)) {
    if (scope && action.verb === 'concluir') values.done = true;
    else if (kind === 'destinos' || kind === 'desejos') {
      const state = kind === 'destinos'
        ? {concluir:'realizado',cancelar:'cancelado'}[action.verb]
        : {concluir:'adquirido',arquivar:'arquivado'}[action.verb];
      if (!state) throw new UserError('Este tipo de registro não tem essa situação.');
      values.state = state;
    }
    else {
      const state = {concluir:'realizado',cancelar:'cancelado',arquivar:'arquivado'}[action.verb];
      if (!status?.[state]) throw new UserError('Este tipo de registro não tem essa situação.');
      values.status = state;
    }
  }
  const schema = templates[kind]?.[1] ?? Object.fromEntries(
    (await ctx.planner.list('customFields')).filter(field => field.area === scope.id).map(field => ['field_' + field.id, { label: field.name, type: field.type }]));
  const allowed = { ...schema, name: { label: 'título' }, ...(scope && { note:{label:'anotações'},day:{label:'data',type:'date'},kind:{label:'tipo'},
    category:{label:'categoria'},target:{label:'alvo',type:'number'},progress:{label:'progresso',type:'number'} }) };
  for (const [label, value] of Object.entries(fields)) {
    const keys = Object.keys(allowed).filter(key => key.toLowerCase() === label || normalize(allowed[key].label) === label);
    if (!['editar','criar'].includes(action.verb) || keys.length !== 1 || allowed[keys[0]].type === 'file') {
      throw new UserError('Confira o campo ' + label + '.');
    }
    const key = keys[0], definition = allowed[key];
    if (definition.type === 'number' && (!value || !Number.isFinite(Number(value.replace(',', '.'))))) throw new UserError('Informe um número válido.');
    if (house && ['habit','restock'].includes(key)) {
      values[key] = await houseReference(ctx,key,value);
      continue;
    }
    if ((kids || kind === 'cuidados') && key === 'habit') {
      values.habit = await familyHabit(ctx,value);
      continue;
    }
    if ((kids || ['utilizacoes','atendimentos','cuidados','social','roteiros','destinos','documentos'].includes(kind)) && definition.collections && value && !value.includes(':')) {
      const found = (await Promise.all(definition.collections.filter(kind => ctx.enabledModules.includes(catalog.get(kind)?.route))
        .map(async kind => (await ctx.planner.list(kind)).filter(row => normalize(row.name) === normalize(value))
          .map(row => kind + ':' + row.id)))).flat();
      if (found.length !== 1) throw new UserError('Indique um único registro privado para ' + definition.label + '.');
      [values[key]] = found;
      continue;
    }
    values[key] = definition.type === 'date' ? dateValue(value, ctx.today)
      : definition.type === 'number' ? Number(value.replace(',', '.')) : value.slice(0, 2000);
  }
  if (!Object.keys(values).length) throw new UserError('Informe os campos a corrigir.');
  if (values.name !== undefined && (!values.name.trim() || values.name.length > 150)) throw new UserError('Confira o título.');
  if (child) values.child = 'dependentes:' + child.id;
  const validated = scope ? { ...(!old && { area: scope.id, kind: 'registro', done: false }), ...values }
    : await lifeFields(kind, { ...old, ...values });
  preserveManualWishState(kind,old,validated);
  if (values.agendaOverride) validated.agendaOverride = values.agendaOverride;
  if ((house || ['atendimentos','cuidados'].includes(kind)) && old?.scheduled) {
    plan.legacy.push(await lifeAgendaPatch(ctx,old,validated,house ? 'Organização da casa' : kind === 'cuidados' ? 'Beleza e autocuidado' : 'Saúde'));
  }
  if (Object.hasOwn(linkedLifeCategories,kind) && old?.scheduled) plan.legacy.push(await lifeAgendaPatch(ctx,old,validated,linkedLifeCategories[kind]));
  if (kids && old?.scheduled) plan.legacy.push(await lifeAgendaPatch(ctx,old,validated,'Filhos'));
  plan.requiresConfirmation = true;
  plan.steps.push(action.verb + ' ' + name + (scope ? ' · ' + scope.name : ''));
  if (kind === 'diario' && old) plan.changes.push(diaryAudit(old,'edit',ctx.today));
  if (kids && old) plan.changes.push(familyAudit(old,ctx.today));
  if (old && ['cuidados','utilizacoes','atendimentos','sintomas'].includes(kind)) plan.changes.push(lifeCorrection(kind,old,ctx.today));
  plan.changes.push({ kind, id: old?.id ?? crypto.randomUUID(), before: old, fields: validated, validate: (row, list) => {
    if (scope) {
      if (!list('customAreas').some(area => area.id === scope.id)) throw new UserError('Área indisponível.');
      validateCustomEntry(row);
    }
    if (child && !list('dependentes').some(profile => profile.id === child.id)) throw new UserError('Espaço indisponível.');
    if (house) validateHouseEdit(row,old,list(kind));
    if (!scope) validateLifeRecord(kind, row, list);
    if (!old && list(kind).some(other => other.area === row.area && other.child === row.child && normalize(other.name) === normalize(row.name) &&
      Object.entries(validated).every(([key, value]) => key === 'name' || Object.is(other[key], value)))) {
      throw new UserError('Já existe um registro igual.');
    }
  } });
}
