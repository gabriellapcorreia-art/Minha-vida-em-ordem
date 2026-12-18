import { ritualDay, ritualDayPatch } from './ritual-day.js';
import { agendaRule, agendaWindowActions, projectedAgenda } from './agenda-rules.js';
import { normalize, toInstant } from '../domain.js';
import { UserError } from '../errors.js';
import { validDate } from '../life/operations.js';
import { newHabitSchedule } from './habit-schedule.js';
import { goalModes, taskDependency } from './rules.js';

const format = 'mvo-planejamento';
const collectionByType = {meta:'goals',projeto:'projects',tarefa:'tasks',orçamento:'orcamentos',acontecimento:'rituais',avaliacao:'rituais',prioridade:'rituais'};
const keyPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const maxEntries = 600;
const maxLegacy = 800;
const versions = ['minima','habitual','completa'];

function fail(message) {
  throw new UserError(message);
}
function object(value, keys) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype ||
      Object.keys(value).some(key => !keys.includes(key))) fail('O arquivo tem campos fora do formato de planejamento.');
  return value;
}
function string(value, max = 150, allowBlank = false) {
  if (typeof value !== 'string' || value.length > max || (!allowBlank && !value.trim())) fail('Confira os textos e títulos do planejamento.');
  return value.trim();
}
function array(value, max) {
  if (!Array.isArray(value) || value.length > max) fail('Confira a quantidade de itens no planejamento.');
  return value;
}
function yearDay(value, year) {
  if (!validDate(value) || !value.startsWith(year + '-')) fail('Confira as datas: elas devem pertencer ao ano do planejamento.');
  return value;
}
function scopeKey(value) {
  if (typeof value !== 'string' || !keyPattern.test(value)) fail('Use identificadores únicos com letras minúsculas, números e hífens.');
  return value;
}

export async function preparePlanningImport(ctx, raw) {
  if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > 256 * 1024) fail('Escolha um JSON de até 256 KB.');
  let data;
  try { data = JSON.parse(raw); } catch { fail('O arquivo não é um JSON válido.'); }
  object(data,['format','version','year','key','vision','priorities','areas','january','rules','review','metrics','routines','routineDefaults','holidays','records']);
  if (data.format !== format || data.version !== 1 || !Number.isInteger(data.year) || data.year < 2000 || data.year > 2100) fail('Use um arquivo de planejamento no formato 1.');
  const packageKey = scopeKey(data.key);
  const year = data.year;
  const vision = string(data.vision,4000);
  const priorities = array(data.priorities,5).map(value => string(value));
  const areaKeys = new Set();
  let reservedArea;
  const areas = array(data.areas,60).map(area => {
    object(area,['key','name','summary','reserved']);
    const key = scopeKey(area.key);
    if (areaKeys.has(key)) fail('Uma área aparece mais de uma vez.');
    areaKeys.add(key);
    const name = string(area.name);
    const summary = string(area.summary ?? '',2000,true);
    if (area.reserved !== undefined && typeof area.reserved !== 'boolean') fail('Informe se a área é reservada.');
    if (area.reserved) {
      if (reservedArea || normalize(name) !== 'relacionamentos') fail('Reserve somente uma área de Relacionamentos.');
      reservedArea = {key,name,summary};
      return null;
    }
    return [key,name,summary];
  });
  const developed = areas.filter(Boolean);
  const noteList = key => array(data[key] ?? [],100).map(value=>string(value,500));
  const review = array(data.review ?? [],12).map(value => {
    if (!['semanal','mensal','trimestral','anual'].includes(value)) fail('Confira as frequências de revisão.');
    return value;
  });
  const markers = object(data.routines ?? {},['minima','habitual','completa']);
  const routineNotes = Object.entries(markers).map(([key,value])=>key + ': ' + string(value,1500));
  const defaults = object(data.routineDefaults ?? {},['util','fim','feriado']);
  if (Object.values(defaults).some(value=>!versions.includes(value))) fail('Confira as versões padrão das rotinas.');
  const holidays = [...new Set(array(data.holidays ?? [],120).map(day=>yearDay(day,year)))];
  const records = array(data.records ?? [],maxEntries);
  const ids = new Map();
  for (const row of records) {
    object(row,['key','type','name','area','description','deadline','project','dependencies','target','mode','period','dream','month','amount','category','date','time','minutes','condition','alternative','event','offset','versions','frequency','interval','weekdays','end','count','habitFrequency','task','goal','indicator','habits','unit']);
    const key = scopeKey(row.key);
    if (ids.has(key) || !['agenda','habito',...Object.keys(collectionByType)].includes(row.type)) fail('Confira os tipos e identificadores dos registros.');
    if (row.area && row.area === reservedArea?.key) fail('A área reservada não recebe registros operacionais ou indicadores.');
    if (row.area && !areaKeys.has(row.area)) fail('Uma área referenciada está ausente.');
    ids.set(key,{row,id:crypto.randomUUID()});
  }
  const ref = (key,type) => {
    const found = ids.get(key);
    if (found?.row.type !== type) fail('O planejamento aponta para um vínculo ausente ou de outro tipo.');
    return found.id;
  };
  const known = await Promise.all(['goals','projects','tasks','orcamentos','rituais'].map(async kind => [kind,await ctx.planner.list(kind)]));
  const existing = new Map(known);
  const identity = {kind:'planejamento-importado',packageKey,year};
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),byte=>byte.toString(16).padStart(2,'0')).join('');
  const applied = existing.get('rituais').find(row => row.kind === identity.kind && row.packageKey === packageKey && row.year === year);
  if (applied) {
    if (applied.importHash === hash) return {alreadyApplied:true,owner:ctx.userId,year,id:applied.importOperation};
    fail('Essa chave de pacote já foi aplicada nesta conta. Revise o arquivo antes de tentar novamente.');
  }
  const changes = [];
  const legacy = [];
  const preview = [];
  const hasAgenda = records.some(row=>row.type === 'agenda');
  const agenda = hasAgenda ? await ctx.store.list('agenda') : [];
  if (hasAgenda) known.push(['agendaRules',await ctx.planner.list('agendaRules')]);
  const agendaRules = known.find(([kind])=>kind === 'agendaRules')?.[1] ?? [];
  const habits = records.some(row=>row.type === 'habito') ? await ctx.store.list('habitos') : [];
  const activities = {};
  const duplicates = new Set();
  const priorityDays = new Map();
  const series = [];
  const taskSlots = new Map();
  const startDay = year + '-01-01';
  const endDay = year + '-12-31';
  const stagedSlots = [];
  const reserve = (fields,id,committed,projected = false) => {
    if ([...committed,...stagedSlots].some(item=>!item.arquivado && item.status !== 'cancelado' &&
        Date.parse(item.inicio) < Date.parse(fields.fim) &&
        (item.fim ? Date.parse(item.fim) > Date.parse(fields.inicio) : Date.parse(item.inicio) >= Date.parse(fields.inicio)))) {
      fail('Há um conflito de horário com o compromisso ' + fields.titulo + '.');
    }
    stagedSlots.push(fields);
    if (!projected) legacy.push({table:'agenda',id,before:null,fields:{...fields,status:'agendado',revisao_origem:0}});
  };
  for (const {row,id} of ids.values()) {
    const name = string(row.name);
    const description = string(row.description ?? '',2000,true);
    const deadline = row.deadline ? yearDay(row.deadline,year) : '';
    const project = row.project ? ref(row.project,'projeto') : '';
    const fields = {id,name,importPackage:packageKey,importYear:year,importKey:row.key,importArea:row.area ?? ''};
    const kind = collectionByType[row.type];
    const signature = row.type + ':' + normalize(name) + ':' + (row.type === 'tarefa' ? project : row.type === 'orçamento' ? row.month : row.type === 'agenda' ? row.date : row.type);
    if (duplicates.has(signature)) fail('O pacote repete um registro com o mesmo título e contexto.');
    duplicates.add(signature);
    if (kind && existing.get(kind).some(current => current.importPackage === packageKey && current.importKey === row.key && current.importYear === year ||
      normalize(current.name ?? '') === normalize(name) &&
      (kind !== 'tasks' || current.project === project) && (kind !== 'orcamentos' || current.month === row.month) &&
      (kind !== 'rituais' || row.type === 'acontecimento' && current.kind === 'acontecimento-externo' || row.type === 'avaliacao' && current.kind === 'avaliacao-planejada' && current.date === row.date))) fail('Já existe um registro com título ou origem equivalente: ' + name);
    const deadlineLink = () => {
      if (!row.event) return {deadline,deadlineKind:'fixo'};
      const offset = row.offset ?? 0;
      if (!Number.isInteger(offset) || offset < 0 || offset > 365 || deadline) fail('Confira o prazo condicionado ao acontecimento.');
      return {deadline:'',deadlineKind:'condicional',deadlineTrigger:'external:' + ref(row.event,'acontecimento'),deadlineOffset:offset};
    };
    if (row.type === 'meta') {
      const mode = row.mode ?? 'manual';
      const target = row.target ?? 100;
      const horizon = row.period ?? 'anual';
      const linkedHabits = [...new Set(array(row.habits ?? [],30).map(key=>ref(key,'habito')))];
      if (!Object.hasOwn(goalModes,mode) || !['manual','numerico','projetos','habitos'].includes(mode) ||
          mode === 'projetos' && !project || mode === 'habitos' && !linkedHabits.length || !Number.isFinite(target) || target <= 0 ||
          !['mensal','trimestral','anual','livre'].includes(horizon)) fail('Confira o indicador e o período da meta.');
      Object.assign(fields,deadlineLink(),{description,mode,target,horizon,createdDay:year + '-01-01',state:'ativa',dreamBoard:row.dream === true,projects:project ? [project] : [],habits:linkedHabits,unit:string(row.unit ?? '',80,true)});
    } else if (row.type === 'projeto') {
      const budget = row.amount ?? 0;
      if (!Number.isFinite(budget) || budget < 0 || budget > 1000000000) fail('Confira o orçamento previsto do projeto.');
      Object.assign(fields,deadlineLink(),{description,state:'planejado',priority:'normal',budget,createdDay:year + '-01-01'});
    } else if (row.type === 'tarefa') {
      if (!project) fail('Associe a tarefa a um projeto do pacote.');
      Object.assign(fields,{project,deadline,description,state:'aberta',priority:'normal',dependencies:array(row.dependencies ?? [],30).map(key=>ref(key,'tarefa'))});
    } else if (row.type === 'orçamento') {
      const category = string(row.category);
      if (!new RegExp('^' + year + '-(0[1-9]|1[0-2])$').test(row.month) ||
          !Number.isFinite(row.amount) || row.amount <= 0 || row.amount > 1000000000) fail('Confira o mês e o valor do orçamento.');
      if ([...existing.get(kind),...changes.filter(item=>item.kind === kind).map(item=>item.fields)]
        .some(item=>item.month === row.month && item.scope === 'pessoal' && normalize(item.category ?? '') === normalize(category))) {
        fail('Já existe um orçamento para essa categoria no mês.');
      }
      Object.assign(fields,{category,month:row.month,value:row.amount,scope:'pessoal',note:description});
    } else if (row.type === 'acontecimento') {
      Object.assign(fields,{kind:'acontecimento-externo',eventKey:normalize(name),condition:string(row.condition,500),
        expected:row.date ? yearDay(row.date,year) : '',alternative:row.alternative ? yearDay(row.alternative,year) : '',occurred:''});
    } else if (row.type === 'avaliacao') {
      if (!['semanal','mensal','trimestral','anual','unica'].includes(row.frequency ?? 'unica')) fail('Confira a frequência da avaliação.');
      Object.assign(fields,{kind:'avaliacao-planejada',date:yearDay(row.date,year),
        frequency:row.frequency ?? 'unica',goal:row.goal ? ref(row.goal,'meta') : '',
        project,indicator:string(row.indicator ?? '',500,true),description});
    } else if (row.type === 'prioridade') {
      const date = yearDay(row.date,year);
      const task = ref(row.task,'tarefa');
      const current = priorityDays.get(date) ?? [];
      if (ritualDay(existing.get(kind),date)?.priorityTasks?.length ||
          current.length >= 3 || current.includes(task)) fail('Confira as prioridades duplicadas ou o limite de três por dia.');
      priorityDays.set(date,[...current,task]);
    } else if (row.type === 'habito') {
      if (habits.some(item=>normalize(item.nome ?? '') === normalize(name))) fail('Já existe um hábito com esse nome: ' + name);
      const selected = [...new Set(array(row.versions ?? [],3))];
      if (selected.some(value=>!versions.includes(value))) fail('Confira as versões de rotina do hábito.');
      const conditional = row.frequency === 'condicional';
      if (conditional !== Boolean(row.event)) fail('O hábito condicional precisa apontar para um acontecimento.');
      const frequency = conditional ? row.habitFrequency ?? 'diaria' : row.frequency ?? 'diaria';
      const mode = frequency === 'personalizada' ? 'intervalo' : frequency;
      const effective = row.date ? yearDay(row.date,year) : startDay;
      const days = array(row.weekdays ?? [],7);
      if (days.some(day=>!Number.isInteger(day) || day < 0 || day > 6) || mode !== 'dias' && days.length) fail('Confira os dias da semana do hábito.');
      const programacao = newHabitSchedule([], {frequency:mode,interval:row.interval,
        ...Object.fromEntries(days.map(day=>['dia_' + day,true]))}, effective, effective,{startsLater:true});
      if (conditional) programacao[0].waitingEvent = ref(row.event,'acontecimento');
      if (selected.length) activities['habit:' + id] = selected;
      legacy.push({table:'habitos',id,before:null,fields:{nome:name,categoria:'Planejamento',periodo:'manha',
        frequencia:mode,fase:'implementacao',ativo:true,programacao}});
    } else {
      const day = yearDay(row.date,year);
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time ?? '') || !Number.isInteger(row.minutes) || row.minutes < 5 || row.minutes > 720) fail('Confira o horário e a duração do compromisso.');
      const inicio = toInstant(day + 'T' + row.time,ctx.zone);
      const fim = new Date(Date.parse(inicio) + row.minutes * 60000).toISOString();
      const event = {titulo:name,descricao:('Planejamento anual · ' + packageKey + ' · ' + description).trim(),
        categoria:'Planejamento',inicio,fim};
      if (!row.frequency) {
        const linkedTask = row.task ? ref(row.task,'tarefa') : null;
        if (linkedTask) {
          if (taskSlots.has(linkedTask)) fail('Vincule apenas um compromisso avulso a cada tarefa.');
          taskSlots.set(linkedTask,{day,time:row.time});
        }
        reserve(event,linkedTask ?? id,await projectedAgenda(agendaRules,agenda,day,day));
      } else {
        if (row.task) fail('Uma série recorrente não pode apontar para uma única tarefa.');
        const frequency = {quinzenal:'semanal',trimestral:'mensal',personalizada:'diaria'}[row.frequency] ?? row.frequency;
        const interval = (row.interval ?? 1) * ({quinzenal:2,trimestral:3}[row.frequency] ?? 1);
        const rule = {id,protected:true,...agendaRule(event,ctx.zone,{frequency,interval,count:row.count,
          weekdays:array(row.weekdays ?? [],7),end:row.end ? yearDay(row.end,year) : endDay})};
        series.push(rule);
        changes.push({kind:'agendaRules',id,before:null,fields:rule});
      }
    }
    if (kind && row.type !== 'prioridade') changes.push({kind,id,before:null,fields});
    preview.push({type:row.type,name,when:row.date ?? row.deadline ?? row.month ?? ''});
  }
  if (series.length) {
    for (let month = 1; month <= 12; month++) {
      const from = year + '-' + String(month).padStart(2,'0') + '-01';
      const through = new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
      const committed = await projectedAgenda(agendaRules,agenda,from,through);
      for (const occurrence of await agendaWindowActions(series,[],from,through)) reserve(occurrence.fields,occurrence.id,committed,true);
    }
  }
  for (const [date,priorityTasks] of priorityDays) changes.push(ritualDayPatch(existing.get('rituais'),date,{priorityTasks}));
  for (const entry of changes.filter(item=>item.fields.kind === 'acontecimento-externo')) {
    entry.fields.waitingHabits = legacy.filter(item=>item.table === 'habitos' &&
      item.fields.programacao[0].waitingEvent === entry.id).map(item=>item.id);
  }
  const tasks = changes.filter(item=>item.kind === 'tasks').map(item=>item.fields);
  for (const row of tasks) {
    const slot = taskSlots.get(row.id);
    if (slot) {
      if (row.deadline && row.deadline !== slot.day) fail('O prazo de uma tarefa diverge do compromisso vinculado.');
      Object.assign(row,{deadline:slot.day,agendaTime:slot.time,agendaPending:false});
    }
    taskDependency(row,tasks);
  }
  if (series.length && (!ctx.planner.canCommitMixed || !ctx.enabledModules.includes('agenda'))) fail('Ative a Agenda na versão autenticada para importar séries.');
  if (legacy.length > maxLegacy || legacy.length && (!ctx.planner.canCommitMixed ||
      legacy.some(step=>!ctx.enabledModules.includes(step.table)))) {
    fail('Agenda e hábitos exigem ambiente autenticado, módulos ativos e até 800 registros combinados por pacote.');
  }
  if (Object.keys(activities).length || Object.keys(defaults).length || holidays.length) {
    if (existing.get('rituais').some(row=>row.kind === 'rotina-adaptavel')) fail('O pacote mudaria uma rotina já configurada. Retire as versões dos hábitos e configure-as depois.');
    const id = crypto.randomUUID();
    changes.push({kind:'rituais',id,identity:{kind:'rotina-adaptavel'},before:null,
      fields:{id,kind:'rotina-adaptavel',settings:{activities,defaults,holidays}}});
  }
  const id = crypto.randomUUID();
  const operation = crypto.randomUUID();
  changes.push({kind:'rituais',id,identity,before:null,fields:{id,...identity,importOperation:operation,importHash:hash,vision,priorities,
    reservedArea:reservedArea?.name ?? '',reservedAreaSummary:reservedArea?.summary ?? '',areaNotes:developed.map(parts=>parts.join(' · ')),january:noteList('january'),rules:noteList('rules'),metrics:noteList('metrics'),
    review,routineNotes}});
  return {id:operation,owner:ctx.userId,year,vision,priorities,areas:developed,reservedArea:reservedArea?.name,preview,changes,legacy,
    agenda,habits,projectedOccurrences:stagedSlots.length,checks:known.map(([kind,rows])=>({kind,filter:{},rows}))};
}

export async function applyPlanningImport(ctx, plan, confirmed) {
  if (!confirmed || !ctx.userId || ctx.userId !== plan.owner) fail('Confirme a importação na conta que gerou a prévia.');
  if (plan.alreadyApplied) return {applied:0,duplicate:true};
  const fresh = await ctx.planner.list('rituais');
  if (fresh.some(row=>row.importOperation === plan.id)) return {applied:0,duplicate:true};
  for (const [table,snapshot] of [['agenda',plan.agenda],['habitos',plan.habits]]) {
    if (plan.legacy.some(step=>step.table === table) && JSON.stringify(await ctx.store.list(table)) !== JSON.stringify(snapshot)) {
      fail('Os registros mudaram após a prévia. Gere uma nova antes de confirmar.');
    }
  }
  return ctx.planner.commitAurora(plan.id,plan.changes,plan.legacy,plan.checks,undefined,plan.owner);
}
