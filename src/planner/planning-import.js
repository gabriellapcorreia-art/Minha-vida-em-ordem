import { ritualDay, ritualDayPatch } from './ritual-day.js';
import { agendaRule, agendaWindowActions, projectedAgenda } from './agenda-rules.js';
import { normalize, toInstant } from '../domain.js';
import { UserError } from '../errors.js';
import { validDate } from '../life/operations.js';
import { reminderFrequencies } from './reminder-rules.js';
import { newHabitSchedule } from './habit-schedule.js';
import { goalModes, taskDependency } from './rules.js';

const format = 'mvo-planejamento';
const collectionByType = {meta:'goals',projeto:'projects',tarefa:'tasks',orçamento:'orcamentos',acontecimento:'rituais',avaliacao:'rituais',prioridade:'rituais',checklist:'checklists',itemChecklist:'checklistItems',lembrete:'reminders',destino:'destinos',fundo:'reservas',leitura:'books',ambiente:'ambientes',familiar:'dependentes',pratica:'espiritual',cuidado:'cuidados',curso:'courses',carreira:'careerRecords'};
const recordFields = {
  destino: '',
  vinculoMeta: 'origin project',
  fundo: 'amount description',
  leitura: 'description',
  ambiente: 'description',
  familiar: 'description',
  pratica: 'date time frequency description',
  cuidado: 'date time frequency description',
  curso: 'description',
  carreira: 'description',
  meta: 'description deadline project target mode period dream event offset habits unit',
  projeto: 'description deadline amount event offset planningStatus',
  tarefa: 'description deadline project dependencies',
  orçamento: 'description category month amount',
  acontecimento: 'condition date alternative',
  avaliacao: 'description date frequency goal project indicator',
  prioridade: 'date task',
  habito: 'date period time versions frequency event habitFrequency interval weekdays standby end',
  agenda: 'description date time minutes task frequency interval weekdays end count',
  checklist: '',
  itemChecklist: 'list habit agenda deadline',
  lembrete: 'date time frequency end agenda',
};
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
  object(data,['format','version','year','key','vision','priorities','areas','january','rules','review','metrics','routines','routineDefaults','holidays','months','sourceNotes','records','complementOf']);
  if (data.format !== format || data.version !== 1 || !Number.isInteger(data.year) || data.year < 2000 || data.year > 2100) fail('Use um arquivo de planejamento no formato 1.');
  const packageKey = scopeKey(data.key);
  const year = data.year;
  const complementOf = data.complementOf === undefined ? '' : scopeKey(data.complementOf);
  const vision = string(data.vision,4000);
  const priorities = array(data.priorities,5).map(value => string(value));
  const areaKeys = new Set();
  let reservedArea;
  const areas = array(data.areas,60).map(area => {
    object(area,['key','name','summary','reserved','privateNotes']);
    const key = scopeKey(area.key);
    if (areaKeys.has(key)) fail('Uma área aparece mais de uma vez.');
    areaKeys.add(key);
    const name = string(area.name);
    const summary = string(area.summary ?? '',2000,true);
    if (area.reserved !== undefined && typeof area.reserved !== 'boolean') fail('Informe se a área é reservada.');
    if (area.reserved) {
      if (reservedArea || normalize(name) !== 'relacionamentos') fail('Reserve somente uma área de Relacionamentos.');
      reservedArea = {key,name,summary,notes:array(area.privateNotes ?? [],30).map(note => string(note,12000))};
      return null;
    }
    if (area.privateNotes !== undefined) fail('Use notas reservadas somente na área privada.');
    return [key,name,summary];
  });
  const developed = areas.filter(Boolean);
  const noteList = key => array(data[key] ?? [],100).map(value=>string(value,500));
  const sourceNotes = array(data.sourceNotes ?? [],150).map(note => string(note,12000));
  const months = Object.entries(object(data.months ?? {},Array.from({length:12},(_,i) => String(i+1).padStart(2,'0'))))
    .sort(([a],[b]) => a.localeCompare(b))
    .map(([month,notes]) => ({month,notes:array(notes,100).map(note => string(note,500))}));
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
    if (!row || !Object.hasOwn(recordFields,row.type)) fail('Confira o tipo de cada registro.');
    const allowed = ['key','type','name','area',...recordFields[row.type].split(' ').filter(Boolean)];
    const extra = Object.keys(row).find(field => !allowed.includes(field));
    if (extra) fail('O campo ' + extra + ' não se aplica ao registro ' + (row.key ?? row.type) + '.');
    object(row,allowed);
    const key = scopeKey(row.key);
    if (ids.has(key)) fail('O identificador ' + key + ' aparece mais de uma vez.');
    if (row.area && row.area === reservedArea?.key) fail('A área reservada não recebe registros operacionais ou indicadores.');
    if (row.area && !areaKeys.has(row.area)) fail('Uma área referenciada está ausente.');
    ids.set(key,{row,id:crypto.randomUUID()});
  }
  const ref = (key,type) => {
    if (complementOf && type === 'projeto' && typeof key === 'string' && key.startsWith('origem:')) {
      const project = existing.get('projects').find(item=>item.importPackage === complementOf && item.importYear === year && item.importKey === key.slice(7));
      if (!project) fail('Um projeto de origem não foi encontrado nesta conta.');
      return project.id;
    }
    const found = ids.get(key);
    if (found?.row.type !== type) fail('O planejamento aponta para um vínculo ausente ou de outro tipo.');
    return found.id;
  };
  const extraKinds = [...new Set(records.map(row => collectionByType[row.type]).filter(kind =>
    ['checklists','checklistItems','reminders','destinos','reservas','books','ambientes','dependentes','espiritual','cuidados','courses','careerRecords'].includes(kind)))];
  const known = await Promise.all(['goals','projects','tasks','orcamentos','rituais',...extraKinds].map(async kind => [kind,await ctx.planner.list(kind)]));
  const existing = new Map(known);
  if (complementOf && !existing.get('rituais').some(row => row.kind === 'planejamento-importado' && row.packageKey === complementOf && row.year === year && !row.complementOf)) fail('O planejamento original precisa estar nesta conta.');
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
  if (complementOf) {
    for (const entry of ids.values()) {
      if (entry.row.type !== 'habito') continue;
      const matches = habits.filter(item=>normalize(item.nome ?? '') === normalize(entry.row.name ?? ''));
      if (matches.length === 1) entry.id = matches[0].id;
      if (matches.length > 1) fail('Um hábito do complemento tem mais de um registro com o mesmo nome.');
    }
  }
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
        (fields.fim ? Date.parse(item.inicio) < Date.parse(fields.fim) : Date.parse(item.inicio) <= Date.parse(fields.inicio)) &&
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
    const signature = row.type + ':' + normalize(name) + ':' + (row.type === 'tarefa' ? project : row.type === 'orçamento' ? row.month : row.type === 'agenda' ? row.date : row.type === 'itemChecklist' ? row.list : row.type === 'projeto' ? row.area ?? '' : row.type);
    if (duplicates.has(signature)) fail('O pacote repete um registro com o mesmo título e contexto.');
    duplicates.add(signature);
    if (complementOf && kind === 'orcamentos' && existing.get(kind).some(current=>current.month === row.month &&
      current.scope === 'pessoal' && normalize(current.category ?? '') === normalize(row.category ?? ''))) continue;
    if (complementOf && kind && ['destinos','reservas','books','ambientes','dependentes','espiritual','cuidados','courses','careerRecords','tasks','rituais'].includes(kind) &&
      existing.get(kind).some(current => normalize(current.name ?? current.title ?? current.city ?? '') === normalize(name) &&
        (kind !== 'tasks' || current.project === project) &&
        (kind !== 'rituais' || row.type === 'avaliacao' && current.kind === 'avaliacao-planejada' && current.date === row.date))) continue;
    if (kind && existing.get(kind).some(current => current.importPackage === packageKey && current.importKey === row.key && current.importYear === year ||
      normalize(current.name ?? '') === normalize(name) && kind !== 'checklistItems' &&
      (kind !== 'projects' || !current.importArea || !row.area || current.importArea === row.area) &&
      (kind !== 'tasks' || current.project === project) && (kind !== 'orcamentos' || current.month === row.month) &&
      (kind !== 'rituais' || row.type === 'acontecimento' && current.kind === 'acontecimento-externo' || row.type === 'avaliacao' && current.kind === 'avaliacao-planejada' && current.date === (row.date ?? '')))) fail('Já existe um registro com título ou origem equivalente: ' + name);
    const deadlineLink = () => {
      if (!row.event) return {deadline,deadlineKind:'fixo'};
      const offset = row.offset ?? 0;
      if (!Number.isInteger(offset) || offset < 0 || offset > 365 || deadline) fail('Confira o prazo condicionado ao acontecimento.');
      return {deadline:'',deadlineKind:'condicional',deadlineTrigger:'external:' + ref(row.event,'acontecimento'),deadlineOffset:offset};
    };
    if (row.type === 'vinculoMeta') {
      if (!complementOf || !project) fail('Associe a meta do plano original a um projeto.');
      const goal = existing.get('goals').find(item=>item.importPackage === complementOf && item.importYear === year && item.importKey === scopeKey(row.origin));
      if (!goal) fail('Uma meta do plano original não foi encontrada.');
      const patch = changes.find(item=>item.kind === 'goals' && item.id === goal.id);
      const projects = [...new Set([...(patch?.fields.projects ?? goal.projects ?? []),project])];
      if (projects.length === (patch?.fields.projects ?? goal.projects ?? []).length) continue;
      if (patch) patch.fields.projects = projects;
      else changes.push({kind:'goals',id:goal.id,before:goal,fields:{projects}});
    } else if (row.type === 'destino') {
      const matches = existing.get('goals').filter(goal => goal.importPackage === complementOf &&
        goal.importArea === row.area && normalize(goal.name ?? '').replace(/^\d+\\?\.\s*/, '') === normalize(name));
      Object.assign(fields,{city:name,state:'desejado',...(matches.length === 1 ? {goal:'metas:' + matches[0].id} : {})});
    } else if (['fundo','leitura','ambiente','familiar','pratica','cuidado','curso','carreira'].includes(row.type)) {
      if (!complementOf) fail('Use esta modalidade em um complemento do planejamento.');
      if (row.type === 'fundo') {
        if (row.amount !== undefined && (!Number.isFinite(row.amount) || row.amount <= 0 || row.amount > 1000000000)) fail('Confira o valor-alvo do fundo.');
        Object.assign(fields,{type:row.amount === undefined ? 'reserva' : 'meta',scope:'pessoal',...(row.amount !== undefined ? {total:row.amount} : {})});
      }
      if (row.type === 'leitura') Object.assign(fields,{kind:'livro',state:'desejado',current:0});
      if (row.type === 'carreira') Object.assign(fields,{type:'oportunidade',state:'rascunho'});
      if (row.type === 'familiar') Object.assign(fields,{relation:'Filha'});
      if (['pratica','cuidado'].includes(row.type)) {
        const recurring = row.frequency ?? 'nenhuma';
        if (!['nenhuma','diaria','semanal','mensal','anual'].includes(recurring) || row.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)) fail('Confira a programação.');
        Object.assign(fields,{type:row.type === 'pratica' ? 'pratica' : 'banho',
          date:yearDay(row.date,year),time:row.time ?? '',recurring,status:'previsto'});
      }
      if (description) fields.note = description;
    } else if (row.type === 'meta') {
      const mode = row.mode ?? 'manual';
      const target = row.target ?? 100;
      const horizon = row.period ?? 'anual';
      const linkedHabits = [...new Set(array(row.habits ?? [],30).map(key=>ref(key,'habito')))];
      if (!Object.hasOwn(goalModes,mode) || !['manual','numerico','projetos','habitos'].includes(mode) ||
          mode === 'numerico' && row.target === undefined || mode === 'projetos' && !project || mode === 'habitos' && !linkedHabits.length || !Number.isFinite(target) || target <= 0 ||
          !['mensal','trimestral','anual','livre'].includes(horizon)) fail('Confira o indicador e o período da meta.');
      Object.assign(fields,deadlineLink(),{description,mode,target,horizon,createdDay:year + '-01-01',state:'ativa',dreamBoard:row.dream === true,projects:project ? [project] : [],habits:linkedHabits,unit:string(row.unit ?? '',80,true)});
    } else if (row.type === 'projeto') {
      const budget = row.amount;
      if (budget !== undefined && (!Number.isFinite(budget) || budget < 0 || budget > 1000000000)) fail('Confira o orçamento previsto do projeto.');
      const status = row.planningStatus;
      const states = {ativo:'em_andamento',programado:'planejado',condicional:'ideia',pausado:'pausado',manutencao:'planejado',sem_programacao:'ideia'};
      if (status !== undefined && !Object.hasOwn(states,status)) fail('Confira a situação declarada do projeto.');
      const state = status ? states[status] : 'planejado';
      Object.assign(fields,deadlineLink(),{description,state,priority:'normal',...(status ? {importPlanningStatus:status} : {}),...(budget !== undefined ? {budget} : {}),createdDay:year + '-01-01'});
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
      Object.assign(fields,{kind:'avaliacao-planejada',date:row.date === undefined ? '' : yearDay(row.date,year),
        frequency:row.frequency ?? 'unica',goal:row.goal ? ref(row.goal,'meta') : '',
        project,indicator:string(row.indicator ?? '',500,true),description});
    } else if (row.type === 'prioridade') {
      const date = yearDay(row.date,year);
      const task = ref(row.task,'tarefa');
      const current = priorityDays.get(date) ?? [];
      if (ritualDay(existing.get(kind),date)?.priorityTasks?.length ||
          current.length >= 3 || current.includes(task)) fail('Confira as prioridades duplicadas ou o limite de três por dia.');
      priorityDays.set(date,[...current,task]);
    } else if (row.type === 'checklist') {
      if (!ctx.enabledModules.includes('checklists')) fail('Ative Checklists antes de importar listas.');
      Object.assign(fields,{name:string(name,100),archived:false});
    } else if (row.type === 'itemChecklist') {
      if (!row.list || row.habit && row.agenda || deadline && (row.habit || row.agenda)) {
        fail('Confira a lista, o prazo e o vínculo do item ' + name + '.');
      }
      const list = ref(row.list,'checklist');
      const reference = row.habit ? ref(row.habit,'habito') : row.agenda ? ref(row.agenda,'agenda') : '';
      if (row.agenda && ids.get(row.agenda).row.frequency) fail('Vincule o item de checklist a um compromisso avulso.');
      const itemKind = row.habit ? 'habit' : row.agenda ? 'event' : 'manual';
      if (reference && changes.some(item => item.kind === kind && item.fields.list === list && item.fields.reference === reference)) {
        fail('O checklist repete o mesmo registro vinculado.');
      }
      Object.assign(fields,{list,kind:itemKind,reference,due:deadline,archived:false});
    } else if (row.type === 'lembrete') {
      if (!ctx.enabledModules.includes('lembretes')) fail('Ative Lembretes antes de importar avisos.');
      const linked = row.agenda ? ids.get(row.agenda)?.row : null;
      if (row.agenda) ref(row.agenda,'agenda');
      if (linked && ['date','time','frequency','end'].some(field => Object.hasOwn(row,field))) {
        fail('O lembrete vinculado usa data, hora e recorrência da Agenda.');
      }
      const date = yearDay(linked?.date ?? row.date,year);
      const time = linked?.time ?? row.time ?? '';
      const frequency = row.frequency ?? 'nenhuma';
      const end = row.end ? yearDay(row.end,year) : '';
      if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !Object.hasOwn(reminderFrequencies,frequency) ||
          end && (end < date || frequency === 'nenhuma')) fail('Confira a hora e a recorrência do lembrete ' + name + '.');
      const source = linked ? (linked.frequency ? 'serie:' : 'agenda:') + ids.get(row.agenda).id : '';
      if (source && changes.some(item => item.kind === kind && item.fields.source === source)) fail('Já existe um lembrete para esse compromisso no pacote.');
      Object.assign(fields,{date,time,frequency,end,source,archived:false});
    } else if (row.type === 'habito') {
      if (row.standby !== undefined && typeof row.standby !== 'boolean') fail('Confira o estado inicial do hábito.');
      const matches = habits.filter(item=>normalize(item.nome ?? '') === normalize(name));
      const previous = complementOf && matches.length === 1 && matches[0].categoria === 'Planejamento' ? matches[0] : null;
      if (matches.length && !previous) {
        if (complementOf) continue;
        fail('Já existe um hábito com esse nome: ' + name);
      }
      const selected = [...new Set(array(row.versions ?? [],3))];
      if (selected.some(value=>!versions.includes(value))) fail('Confira as versões de rotina do hábito.');
      const conditional = row.frequency === 'condicional';
      if (conditional !== Boolean(row.event) || !conditional && row.habitFrequency !== undefined) fail('O hábito condicional precisa apontar para um acontecimento.');
      const frequency = conditional ? row.habitFrequency ?? 'diaria' : row.frequency ?? 'diaria';
      const mode = frequency === 'personalizada' ? 'intervalo' : frequency;
      const effective = row.date ? yearDay(row.date,year) : startDay;
      const days = array(row.weekdays ?? [],7);
      if (days.some(day=>!Number.isInteger(day) || day < 0 || day > 6) || mode !== 'dias' && days.length) fail('Confira os dias da semana do hábito.');
      const unspecified = row.standby && !row.frequency;
      const programacao = unspecified ? [] : newHabitSchedule([], {frequency:mode,interval:row.interval,
        ...Object.fromEntries(days.map(day=>['dia_' + day,true]))}, effective, effective,{startsLater:true});
      if (row.end !== undefined) {
        const until = yearDay(row.end,year);
        if (unspecified || !row.date || conditional || until < effective) fail('Confira o fim da janela do hábito.');
        programacao[0].until = until;
      }
      if (conditional) programacao[0].waitingEvent = ref(row.event,'acontecimento');
      if (selected.length) activities['habit:' + (previous?.id ?? id)] = selected;
      if (row.period !== undefined && !['manha','tarde','noite','livre'].includes(row.period) ||
          row.time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)) fail('Confira o período e o horário do hábito ' + name + '.');
      if (previous) {
        if (!previous.programacao?.length && row.date && row.frequency && !row.standby) {
          legacy.push({table:'habitos',id:previous.id,before:previous,fields:{frequencia:mode,
            ativo:true,programacao,...(row.period !== undefined ? {periodo:row.period} : {}),
            ...(row.time !== undefined ? {horario:row.time} : {})}});
        }
      } else legacy.push({table:'habitos',id,before:null,fields:{nome:name,categoria:'Planejamento',periodo:row.period ?? 'livre',
        ...(row.time !== undefined ? {horario:row.time} : {}),
        frequencia:unspecified ? null : mode,fase:'implementacao',ativo:!row.standby,
        ...(row.standby ? {lembrete:false} : {}),programacao}});
    } else {
      const day = yearDay(row.date,year);
      const allDay = complementOf && row.time === undefined && row.minutes === undefined;
      const time = allDay ? '00:00' : row.time;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time ?? '') || row.minutes !== undefined && (!Number.isInteger(row.minutes) || row.minutes < 5 || row.minutes > 720)) fail('Confira o horário e a duração do compromisso.');
      const inicio = toInstant(day + 'T' + time,ctx.zone);
      if (row.minutes === undefined && !complementOf) fail('Confira a duração do compromisso.');
      if (allDay && row.task) fail('Use horário explícito para vincular um compromisso a uma tarefa.');
      const fim = row.minutes === undefined ? null : new Date(Date.parse(inicio) + row.minutes * 60000).toISOString();
      if (complementOf && (await projectedAgenda(agendaRules,agenda,day,day)).some(item => !item.arquivado && item.status !== 'cancelado' && Date.parse(item.inicio) === Date.parse(inicio) && normalize(item.titulo) === normalize(name))) continue;
      const event = {titulo:name,descricao:('Planejamento anual · ' + packageKey + ' · ' + description).trim(),
        categoria:'Planejamento',inicio,fim,...(allDay ? {dia_inteiro:true} : {})};
      if (!row.frequency) {
        if (['interval','weekdays','end','count'].some(key => Object.hasOwn(row,key))) fail('Informe a frequência da série ' + name + '.');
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
    preview.push({key:row.key,type:row.type,name,area:row.area,standby:row.standby,planningStatus:row.planningStatus,when:row.date ?? row.deadline ?? row.month ?? ''});
  }
  if (series.length) {
    for (let month = 1; month <= 12; month++) {
      const from = year + '-' + String(month).padStart(2,'0') + '-01';
      const through = new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
      const committed = await projectedAgenda(agendaRules,agenda,from,through);
      for (const occurrence of await agendaWindowActions(series,[],from,through)) reserve(occurrence.fields,occurrence.id,committed,true);
    }
  }
  const agendaIds = new Map([...ids.values()].filter(({row}) => row.type === 'agenda' && row.task)
    .map(({row,id}) => [id,ref(row.task,'tarefa')]));
  for (const item of changes) {
    if (item.kind === 'checklistItems' && item.fields.kind === 'event') {
      item.fields.reference = agendaIds.get(item.fields.reference) ?? item.fields.reference;
    }
    if (item.kind === 'reminders' && item.fields.source.startsWith('agenda:')) {
      const id = item.fields.source.slice('agenda:'.length);
      if (agendaIds.has(id)) item.fields.source = 'agenda:' + agendaIds.get(id);
    }
  }
  for (const [date,priorityTasks] of priorityDays) changes.push(ritualDayPatch(existing.get('rituais'),date,{priorityTasks}));
  for (const entry of changes.filter(item=>item.fields.kind === 'acontecimento-externo')) {
    entry.fields.waitingHabits = legacy.filter(item=>item.table === 'habitos' &&
      item.fields.programacao?.[0]?.waitingEvent === entry.id).map(item=>item.id);
  }
  const tasks = changes.filter(item=>item.kind === 'tasks').map(item=>item.fields);
  for (const row of tasks) {
    const slot = taskSlots.get(row.id);
    if (slot) {
      if (row.deadline && row.deadline !== slot.day) fail('O prazo de uma tarefa diverge do compromisso vinculado.');
      Object.assign(row,{deadline:slot.day,agendaTime:slot.time,agendaPending:false});
    }
    taskDependency(row,[...existing.get('tasks'),...tasks]);
  }
  if (series.length && (!ctx.planner.canCommitMixed || !ctx.enabledModules.includes('agenda'))) fail('Ative a Agenda na versão autenticada para importar séries.');
  if (legacy.length > maxLegacy || legacy.length && (!ctx.planner.canCommitMixed ||
      legacy.some(step=>!ctx.enabledModules.includes(step.table)))) {
    fail('Agenda e hábitos exigem ambiente autenticado, módulos ativos e até 800 registros combinados por pacote.');
  }
  if (Object.keys(activities).length || Object.keys(defaults).length || holidays.length) {
    const current = existing.get('rituais').find(row=>row.kind === 'rotina-adaptavel');
    if (current && !complementOf) fail('O pacote mudaria uma rotina já configurada. Retire as versões dos hábitos e configure-as depois.');
    const id = current?.id ?? crypto.randomUUID();
    const settings = {activities:{...activities,...current?.settings?.activities},
      defaults:{...defaults,...current?.settings?.defaults},holidays:[...new Set([...holidays,...current?.settings?.holidays ?? []])]};
    changes.push({kind:'rituais',id,identity:{kind:'rotina-adaptavel'},before:current ?? null,
      fields:{id,kind:'rotina-adaptavel',settings}});
  }
  const id = crypto.randomUUID();
  const operation = crypto.randomUUID();
  changes.push({kind:'rituais',id,identity,before:null,fields:{id,...identity,...(complementOf ? {complementOf} : {}),importOperation:operation,importHash:hash,vision,priorities,
    reservedArea:reservedArea?.name ?? '',reservedAreaSummary:reservedArea?.summary ?? '',reservedNotes:reservedArea?.notes ?? [],areaNotes:developed.map(parts=>parts.join(' · ')),january:noteList('january'),rules:noteList('rules'),metrics:noteList('metrics'),
    review,routineNotes,months,sourceNotes,recordAreas:Object.fromEntries(preview.flatMap(item =>
      item.area ? [[item.key,{area:item.area,name:item.name,type:item.type}]] : []))}});
  return {id:operation,owner:ctx.userId,year,vision,priorities,months,sourceNotes,areas:developed,reservedArea:reservedArea?.name,reservedNotes:reservedArea?.notes ?? [],preview,changes,legacy,
    agenda,hasAgenda,habits,projectedOccurrences:stagedSlots.length,checks:known.map(([kind,rows])=>({kind,filter:{},rows}))};
}

export async function applyPlanningImport(ctx, plan, confirmed) {
  if (!confirmed || !ctx.userId || ctx.userId !== plan.owner) fail('Confirme a importação na conta que gerou a prévia.');
  if (plan.alreadyApplied) return {applied:0,duplicate:true};
  const fresh = await ctx.planner.list('rituais');
  if (fresh.some(row=>row.importOperation === plan.id)) return {applied:0,duplicate:true};
  for (const [table,snapshot] of [['agenda',plan.agenda],['habitos',plan.habits]]) {
    if ((table === 'agenda' ? plan.hasAgenda : plan.legacy.some(step=>step.table === table)) &&
        JSON.stringify(await ctx.store.list(table)) !== JSON.stringify(snapshot)) {
      fail('Os registros mudaram após a prévia. Gere uma nova antes de confirmar.');
    }
  }
  return ctx.planner.commitAurora(plan.id,plan.changes,plan.legacy,plan.checks,undefined,plan.owner);
}
