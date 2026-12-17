import { editorialCard, localDay } from '../life/highlights.js';
import { periodSwitch } from '../ui.js';
import { UserError } from '../errors.js';
import { normalize, toInstant } from '../domain.js';
import { card, el, list, entry, editor, editForm, line, area, select, options, required } from './fields.js';

const types = { formacao: 'Formação', curso: 'Curso', certificado: 'Certificado', experiencia: 'Experiência profissional',
  competencia: 'Competência', qualificacao: 'Qualificação', curriculo: 'Currículo', objetivo: 'Objetivo de carreira',
  candidatura: 'Candidatura', entrevista: 'Entrevista', retorno: 'Retorno profissional', oportunidade: 'Oportunidade' };
const states = { rascunho: 'Rascunho', andamento: 'Em andamento', enviado: 'Envio registrado', retorno: 'Aguardando retorno',
  concluido: 'Concluído', recusado: 'Encerrado sem avanço', arquivado: 'Arquivado' };
const links = {
  documento: ['documentos','documentos','Documento privado','document'],
  meta: ['goals','metas','Meta','goal'],
  estudo: ['topics','estudos','Assunto de Estudos','topic'],
};
const processes = new Set(['candidatura','oportunidade']);
const followUps = new Set(['entrevista','retorno']);
const timeline = (rows, id) => rows.filter(row => row.parentCareerId === id).sort((a,b) =>
  (a.appointmentDay || a.date || '').localeCompare(b.appointmentDay || b.date || '') || a.name.localeCompare(b.name));

const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10) === value;
const validTime = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '');

async function scheduleCareer(ctx, plan, before, day, time) {
  if (!ctx.enabledModules.includes('agenda') || !ctx.planner.canCommitMixed) throw new UserError('Ative a Agenda autenticada.');
  if (!validDay(day) || day < ctx.today || !validTime(time)) throw new UserError('Informe data e hora válidas a partir de hoje.');
  const agenda = await ctx.store.list('agenda');
  const event = before.agendaId ? agenda.find(row => row.id === before.agendaId) : null;
  if (before.agendaId && (!event || event.arquivado || event.status !== 'agendado')) {
    throw new UserError('O compromisso vinculado precisa estar ativo para reagendar.');
  }
  const id = before.agendaId ?? crypto.randomUUID();
  const inicio = toInstant(day + 'T' + time, ctx.zone);
  const fim = event?.fim ? new Date(Date.parse(inicio) + Date.parse(event.fim) - Date.parse(event.inicio)).toISOString() : null;
  plan.legacy.push({ table:'agenda', id, before:event, fields:{ titulo:'Carreira · ' + before.name,
    categoria:'Carreira', inicio, ...(fim && { fim }) } });
  plan.requiresConfirmation = true;
  plan.steps.push(before.name + ' · ' + [before.appointmentDay, before.appointmentTime].filter(Boolean).join(' ') +
    (event ? ' → ' : ' · ') + day + ' às ' + time);
  return { agendaId:id, appointmentDay:day, appointmentTime:time, appointmentStatus:'agendado' };
}

async function cancelCareerAppointment(ctx, plan, row) {
  if (!ctx.enabledModules.includes('agenda') || !ctx.planner.canCommitMixed) throw new UserError('Ative a Agenda autenticada.');
  const event = (await ctx.store.list('agenda')).find(item => item.id === row.agendaId);
  if (!event || event.status !== 'agendado' || event.arquivado) throw new UserError('O compromisso vinculado não está ativo.');
  plan.legacy.push({table:'agenda',id:event.id,before:event,fields:{status:'cancelado'}});
  plan.requiresConfirmation = true;
  return { appointmentStatus:'cancelado' };
}

async function careerReminder(ctx, plan, before, time) {
  if (!ctx.enabledModules.includes('lembretes')) throw new UserError('Ative Lembretes.');
  if (!before.deadline || before.deadline < ctx.today || !validTime(time)) throw new UserError('Informe primeiro um prazo futuro e um horário válido.');
  const source = 'career:' + before.id;
  const previous = (await ctx.planner.list('reminders')).find(row => row.source === source);
  plan.changes.push({ kind:'reminders', id:previous?.id ?? crypto.randomUUID(), before:previous ?? null,
    fields:{ name:'Prazo de carreira · ' + before.name, date:before.deadline, time, source, frequency:'nenhuma', archived:false },
    validate:(row,list) => {
      if (list('reminders').some(item => item.id !== row.id && item.source === source)) throw new UserError('Já existe um lembrete para esse prazo.');
    } });
  plan.requiresConfirmation = true;
  (plan.checks ??= []).push({kind:'careerRecords', before});
}

async function refreshCareerReminder(ctx, plan, before, fields) {
  if (!before || !Object.hasOwn(fields,'deadline') && !Object.hasOwn(fields,'name') && fields.state !== 'arquivado') return;
  const reminder = (await ctx.planner.list('reminders')).find(row => row.source === 'career:' + before.id);
  if (!reminder) return;
  const deadline = fields.deadline ?? before.deadline;
  const active = fields.state !== 'arquivado' && validDay(deadline) && deadline >= ctx.today && !reminder.archived;
  plan.changes.push({kind:'reminders',id:reminder.id,before:reminder,
    fields:{ name:'Prazo de carreira · ' + (fields.name ?? before.name), date:deadline || reminder.date, archived:!active }});
}

export function validateCareer(item, list) {
  if (!Object.hasOwn(types, item.type) || !Object.hasOwn(states, item.state)) throw new UserError('Confira categoria e situação.');
  if (!item.name || item.name.length > 150) throw new UserError('Informe um título válido.');
  for (const value of [item.date, item.deadline].filter(Boolean)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0,10) !== value) throw new UserError('Informe uma data válida.');
  }
  for (const [kind,,label,field] of Object.values(links)) {
    if (item[field] && !list(kind).some(row => row.id === item[field])) throw new UserError(label + ' indisponível.');
  }
  const records = list('careerRecords');
  if (item.parentCareerId && (!followUps.has(item.type) || !records.some(row => row.id !== item.id &&
      row.id === item.parentCareerId && processes.has(row.type)))) {
    throw new UserError('Associe uma entrevista ou retorno a uma candidatura ou oportunidade.');
  }
  if (!processes.has(item.type) && records.some(row => row.parentCareerId === item.id)) {
    throw new UserError('O processo tem acompanhamentos. Preserve a categoria de candidatura ou oportunidade.');
  }
  if (list('careerRecords').some(row => row.id !== item.id && row.type === item.type && normalize(row.name) === normalize(item.name))) {
    throw new UserError('Já existe um registro nessa categoria com esse título.');
  }
}

export async function prepareCareer(ctx, action, plan) {
  const rows = await ctx.planner.list('careerRecords');
  const [first, second, third] = action.parts;
  const add = action.operation === 'cadastrar';
  const found = !add && rows.filter(row => normalize(row.name) === normalize(first));
  if (!add && found.length !== 1) throw new UserError('Informe o título exato de um registro de carreira.');
  const before = add ? null : found[0];
  if (action.operation === 'consultar') {
    (plan.reads ??= []).push([before.name, types[before.type], states[before.state], before.deadline && 'prazo ' + before.deadline,
      before.organization, before.appointmentDay && 'Agenda ' + before.appointmentDay + ' ' + before.appointmentTime].filter(Boolean).join(' · '));
    for (const item of timeline(rows,before.id)) {
      plan.reads.push([item.name,types[item.type],states[item.state],localDay(item.appointmentDay || item.date),item.appointmentTime].filter(Boolean).join(' · '));
    }
    return;
  }
  let fields;
  if (add) fields = { name: second, type: normalize(first), state: 'rascunho', organization: third ?? '', date: ctx.today };
  else if (action.operation === 'arquivar') {
    fields = { state: 'arquivado' };
    plan.requiresConfirmation = true;
  } else if (action.operation === 'corrigir') {
    fields = { name: second };
  } else if (action.operation === 'vincular' && third && normalize(second ?? '') === 'processo') {
    const parents = rows.filter(row => processes.has(row.type) && row.state !== 'arquivado' && normalize(row.name) === normalize(third));
    if (parents.length !== 1) throw new UserError('Informe uma única candidatura ou oportunidade ativa.');
    fields = { parentCareerId:parents[0].id };
  } else if (action.operation === 'vincular') {
    const [kind,route,label,field] = links[third ? normalize(second ?? '') : 'documento'] ?? [];
    if (!kind || !ctx.enabledModules.includes(route)) throw new UserError('Ative a área do vínculo e informe documento, meta ou estudo.');
    const found = (await ctx.planner.list(kind)).filter(row => normalize(row.name) === normalize((third ?? second) || ''));
    if (found.length !== 1) throw new UserError('Informe o título exato de um único registro para ' + label + '.');
    fields = { [field]:found[0].id };
  } else if (action.operation === 'agendar') {
    fields = await scheduleCareer(ctx, plan, before, second, third);
  } else if (action.operation === 'cancelar compromisso de') {
    fields = await cancelCareerAppointment(ctx,plan,before);
  } else if (action.operation === 'lembrar prazo de') {
    await careerReminder(ctx, plan, before, second);
    plan.steps.push('Lembrete de prazo · ' + before.name + ' · ' + before.deadline + ' às ' + second);
    return;
  } else if (action.operation === 'definir prazo de') {
    if (!validDay(second)) throw new UserError('Informe um prazo válido.');
    fields = { deadline:second };
    plan.requiresConfirmation = true;
  } else {
    fields = { state: normalize(second ?? '') };
  }
  await refreshCareerReminder(ctx, plan, before, fields);
  plan.changes.push({ kind: 'careerRecords', id: before?.id ?? crypto.randomUUID(), before, fields, validate: validateCareer });
  plan.steps.push(action.operation + ' carreira · ' + (before?.name ?? second));
}

export async function careerView(ctx) {
  const sources = await Promise.all(Object.values(links).map(async ([kind,route,label,field]) =>
    [label,field,options(ctx.enabledModules.includes(route) ? await ctx.planner.list(kind) : [])]));
  const rows = await ctx.planner.list('careerRecords');
  const processOptions = options(rows.filter(row => processes.has(row.type) && row.state !== 'arquivado'));
  const parentField = row => {
    const choices = new Map(processOptions);
    if (row?.parentCareerId && !choices.has(row.parentCareerId)) choices.set(row.parentCareerId,'Processo arquivado');
    if (row) choices.delete(row.id);
    return choices.size ? select('Candidatura ou oportunidade vinculada','parentCareerId',choices,'Sem processo vinculado') : '';
  };
  const form = line('Título de carreira', 'name', 'text', 'required maxlength="150"') +
    select('Categoria de carreira', 'type', types) + select('Situação de carreira', 'state', states) +
    line('Organização', 'organization', 'text', 'maxlength="150"') + line('Data do registro', 'date', 'date') +
    line('Prazo de carreira', 'deadline', 'date') + area('Notas de carreira', 'note');
  async function save(data, row) {
    const fields = { ...data, name: required(data.name) };
    if (!row) await ctx.planner.save('careerRecords', fields, undefined, validateCareer);
    else {
      const plan = { changes:[{ kind:'careerRecords', id:row.id, before:row, fields, validate:validateCareer }] };
      await refreshCareerReminder(ctx, plan, row, fields);
      await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes);
    }
    await ctx.saved('Registro de carreira salvo.');
  }
  const active = rows.filter(row => !['arquivado','concluido','recusado'].includes(row.state));
  const deadlines = active.filter(row => row.deadline >= ctx.today).sort((a,b) => a.deadline.localeCompare(b.deadline)).slice(0,3);
  const focus = deadlines.length ? list(deadlines,'',row => {
    const item = entry();
    const title = el('button',row.name,'quiet');
    title.type = 'button';
    title.onclick = () => {
      filter.select('todos');
      show('todos');
      const detail = document.getElementById('career-entry-' + row.id);
      detail?.focus();
    };
    item.append(title,el('time',localDay(row.deadline)));
    return item;
  }) : el('p','Nenhum prazo de carreira próximo foi registrado.','muted');
  const ordered = [...rows].sort((a,b) => (b.date ?? '').localeCompare(a.date ?? '') || a.name.localeCompare(b.name,'pt-BR'));
  const categories = new Map([
    ['todos',null],['formacao',new Set(['formacao','curso','certificado','qualificacao'])],
    ['trajetoria',new Set(['experiencia','competencia','curriculo','objetivo'])],
    ['processos',new Set([...processes,...followUps])],
  ]);
  const results = list(ordered, 'Adicione uma formação, uma oportunidade ou uma experiência.', row => {
    const node = entry(row.name);
    node.classList.add('career-milestone');
    node.id = 'career-entry-' + row.id;
    node.tabIndex = -1;
    if (row.date) node.prepend(el('time',localDay(row.date)));
    node.append(el('p', [types[row.type], states[row.state], row.organization, localDay(row.deadline)].filter(Boolean).join(' · ')),
      el('p', row.note), editForm('Editar carreira', form + parentField(row), 'Salvar carreira', row, data => save(data, row)));
    for (const [label,field,choices] of sources) {
      const linked = choices.get(row[field]);
      if (linked) node.append(el('p', label + ' · ' + linked));
      if (choices.size) node.append(editForm('Vincular ' + label.toLowerCase(), select(label + ' de carreira', field, choices, 'Sem vínculo'),
        'Salvar vínculo', row, async data => {
          await ctx.planner.commitAurora(crypto.randomUUID(),[{kind:'careerRecords',id:row.id,before:row,fields:data,validate:validateCareer}]);
          await ctx.saved('Vínculo salvo.');
        }));
    }
    const parent = rows.find(item => item.id === row.parentCareerId);
    if (parent) node.append(el('p','Processo · ' + parent.name));
    const followUp = timeline(rows,row.id);
    if (followUp.length) node.append(el('h4','Linha do tempo de carreira'),list(followUp,'',item => {
      const detail = entry();
      detail.append(el('p',[item.name,types[item.type],states[item.state],localDay(item.appointmentDay || item.date),item.appointmentTime].filter(Boolean).join(' · ')));
      return detail;
    }));
    if (row.appointmentDay) node.append(el('p','Agenda · ' + localDay(row.appointmentDay) + ' às ' + row.appointmentTime + (row.appointmentStatus === 'cancelado' ? ' · Cancelado' : '')));
    if (ctx.enabledModules.includes('agenda') && ctx.planner.canCommitMixed && row.state !== 'arquivado' && row.appointmentStatus !== 'cancelado') {
      node.append(editForm('Agendar acompanhamento', line('Data do compromisso','day','date','required') +
        line('Horário de carreira','time','time','required'), 'Confirmar compromisso de carreira',
      {day:row.appointmentDay ?? ctx.today,time:row.appointmentTime}, async data => {
        const plan = {changes:[],legacy:[],steps:[]};
        const fields = await scheduleCareer(ctx,plan,row,data.day,data.time);
        await ctx.planner.commitAurora(crypto.randomUUID(),
          [{kind:'careerRecords',id:row.id,before:row,fields,validate:validateCareer}],plan.legacy);
        await ctx.saved('Compromisso de carreira salvo.');
      }));
      if (row.agendaId) node.append(editForm('Cancelar acompanhamento','','Confirmar cancelamento de carreira',{},async () => {
        const plan = {legacy:[]};
        const fields = await cancelCareerAppointment(ctx,plan,row);
        await ctx.planner.commitAurora(crypto.randomUUID(),
          [{kind:'careerRecords',id:row.id,before:row,fields,validate:validateCareer}],plan.legacy);
        await ctx.saved('Compromisso de carreira cancelado.');
      }));
    }
    if (row.deadline && row.state !== 'arquivado' && ctx.enabledModules.includes('lembretes')) {
      node.append(editForm('Lembrete do prazo',line('Horário do lembrete de carreira','time','time','required'),
        'Salvar lembrete de carreira',{},async data => {
          const plan = {changes:[]};
          await careerReminder(ctx,plan,row,data.time);
          await ctx.planner.commitAurora(crypto.randomUUID(),plan.changes,[],plan.checks);
          await ctx.saved('Lembrete de carreira salvo.');
        }));
    }
    return node;
  },'entries career-timeline');
  const empty = el('p','Nenhum registro corresponde ao filtro.','muted');
  empty.setAttribute('role','status');
  empty.hidden = true;
  const nodes = results.tagName === 'UL' ? [...results.children] : [];
  function show(key) {
      const allowed = categories.get(key);
      nodes.forEach((node,index) => { node.hidden = Boolean(allowed && !allowed.has(ordered[index].type)); });
      results.hidden = !nodes.some(node => !node.hidden) && key !== 'todos';
      empty.hidden = !results.hidden;
  }
  const filter = periodSwitch([['todos','Tudo'],['formacao','Formação'],['trajetoria','Trajetória'],['processos','Oportunidades']],
    'Filtrar trajetória profissional','todos',show);
  return editorialCard('Formação e carreira','estudos',el('h3','Próximos prazos'),focus,filter.group,results,empty,
    editForm('Adicionar registro de carreira',form + parentField(), 'Cadastrar registro de carreira', { date: ctx.today }, data => save(data)));
}
