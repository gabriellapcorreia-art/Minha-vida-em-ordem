import { projectedAgenda } from './agenda-rules.js';
import { normalize, toInstant } from '../domain.js';
import { UserError } from '../errors.js';
import { validDate } from '../life/operations.js';
import { goalModes, taskDependency } from './rules.js';

const format = 'mvo-planejamento';
const collectionByType = {meta:'goals',projeto:'projects',tarefa:'tasks',orçamento:'orcamentos',acontecimento:'rituais'};
const keyPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const maxEntries = 160;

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
  object(data,['format','version','year','key','vision','priorities','areas','january','rules','review','metrics','routines','records']);
  if (data.format !== format || data.version !== 1 || !Number.isInteger(data.year) || data.year < 2000 || data.year > 2100) fail('Use um arquivo de planejamento no formato 1.');
  const packageKey = scopeKey(data.key);
  const year = data.year;
  const vision = string(data.vision,4000);
  const priorities = array(data.priorities,5).map(value => string(value));
  const areaKeys = new Set();
  const areas = array(data.areas,60).map(area => {
    object(area,['key','name','summary']);
    const key = scopeKey(area.key);
    if (areaKeys.has(key)) fail('Uma área aparece mais de uma vez.');
    areaKeys.add(key);
    return [key,string(area.name),string(area.summary ?? '',2000,true)];
  });
  const noteList = key => array(data[key] ?? [],100).map(value=>string(value,500));
  const review = array(data.review ?? [],12).map(value => {
    if (!['semanal','mensal','trimestral','anual'].includes(value)) fail('Confira as frequências de revisão.');
    return value;
  });
  const markers = object(data.routines ?? {},['minima','habitual','completa']);
  const routineNotes = Object.entries(markers).map(([key,value])=>key + ': ' + string(value,1500));
  const records = array(data.records ?? [],maxEntries);
  const ids = new Map();
  for (const row of records) {
    object(row,['key','type','name','area','description','deadline','project','dependencies','target','mode','period','dream','month','amount','category','date','time','minutes','condition','alternative','event','offset','versions','frequency']);
    const key = scopeKey(row.key);
    if (ids.has(key) || !['agenda','habito',...Object.keys(collectionByType)].includes(row.type)) fail('Confira os tipos e identificadores dos registros.');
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
  if (existing.get('rituais').some(row => row.kind === identity.kind && row.packageKey === packageKey && row.year === year)) {
    fail('Esse pacote já foi aplicado nesta conta.');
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
      (kind !== 'rituais' || current.kind === 'acontecimento-externo'))) fail('Já existe um registro com título ou origem equivalente: ' + name);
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
      if (!Object.hasOwn(goalModes,mode) || !['manual','numerico','projetos'].includes(mode) ||
          mode === 'projetos' && !project || !Number.isFinite(target) || target <= 0 ||
          !['mensal','trimestral','anual','livre'].includes(horizon)) fail('Confira o indicador e o período da meta.');
      Object.assign(fields,deadlineLink(),{description,mode,target,horizon,createdDay:year + '-01-01',state:'ativa',dreamBoard:row.dream === true,projects:project ? [project] : []});
    } else if (row.type === 'projeto') {
      Object.assign(fields,deadlineLink(),{description,state:'planejado',priority:'normal',budget:0,createdDay:year + '-01-01'});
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
    } else if (row.type === 'habito') {
      if (habits.some(item=>normalize(item.nome ?? '') === normalize(name))) fail('Já existe um hábito com esse nome: ' + name);
      const versions = [...new Set(array(row.versions ?? [],3))];
      if (versions.some(value=>!['minima','habitual','completa'].includes(value))) fail('Confira as versões de rotina do hábito.');
      const frequency = row.frequency ?? 'diaria';
      if (frequency !== 'diaria') fail('Neste formato, configure outras frequências após a importação.');
      if (versions.length) activities['habit:' + id] = versions;
      legacy.push({table:'habitos',id,before:null,fields:{nome:name,categoria:'Planejamento',periodo:'manha',
        frequencia:frequency,fase:'implementacao',ativo:true}});
    } else {
      const day = yearDay(row.date,year);
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time ?? '') || !Number.isInteger(row.minutes) || row.minutes < 5 || row.minutes > 720) fail('Confira o horário e a duração do compromisso.');
      const inicio = toInstant(day + 'T' + row.time,ctx.zone);
      const fim = new Date(Date.parse(inicio) + row.minutes * 60000).toISOString();
      const occurrences = await projectedAgenda(agendaRules,agenda,day,day);
      if ([...agenda,...occurrences,...legacy.filter(step=>step.table === 'agenda').map(step=>step.fields)].some(item=>!item.arquivado && item.status !== 'cancelado' &&
          Date.parse(item.inicio) < Date.parse(fim) && (item.fim ? Date.parse(item.fim) > Date.parse(inicio) : Date.parse(item.inicio) >= Date.parse(inicio)))) {
        fail('Há um conflito de horário com o compromisso ' + name + '.');
      }
      legacy.push({table:'agenda',id,before:null,fields:{titulo:name,descricao:description,categoria:'Planejamento',
        inicio,fim,status:'agendado',revisao_origem:0}});
    }
    if (kind) changes.push({kind,id,before:null,fields});
    preview.push({type:row.type,name,when:row.date ?? row.deadline ?? row.month ?? ''});
  }
  const tasks = changes.filter(item=>item.kind === 'tasks').map(item=>item.fields);
  for (const row of tasks) taskDependency(row,tasks);
  if (legacy.length > 16 || legacy.length && (!ctx.planner.canCommitMixed ||
      legacy.some(step=>!ctx.enabledModules.includes(step.table)))) {
    fail('Agenda e hábitos exigem ambiente autenticado, módulos ativos e até 16 registros combinados por pacote.');
  }
  if (Object.keys(activities).length) {
    if (existing.get('rituais').some(row=>row.kind === 'rotina-adaptavel')) fail('O pacote mudaria uma rotina já configurada. Retire as versões dos hábitos e configure-as depois.');
    const id = crypto.randomUUID();
    changes.push({kind:'rituais',id,identity:{kind:'rotina-adaptavel'},before:null,
      fields:{id,kind:'rotina-adaptavel',settings:{activities,defaults:{},holidays:[]}}});
  }
  const id = crypto.randomUUID();
  const operation = crypto.randomUUID();
  changes.push({kind:'rituais',id,identity,before:null,fields:{id,...identity,importOperation:operation,vision,priorities,
    areaNotes:areas.map(parts=>parts.join(' · ')),january:noteList('january'),rules:noteList('rules'),metrics:noteList('metrics'),
    review,routineNotes}});
  return {id:operation,owner:ctx.userId,year,vision,priorities,areas,preview,changes,legacy,
    agenda,habits,checks:known.map(([kind,rows])=>({kind,filter:{},rows}))};
}

export async function applyPlanningImport(ctx, plan, confirmed) {
  if (!confirmed || !ctx.userId || ctx.userId !== plan.owner) fail('Confirme a importação na conta que gerou a prévia.');
  for (const [table,snapshot] of [['agenda',plan.agenda],['habitos',plan.habits]]) {
    if (plan.legacy.some(step=>step.table === table) && JSON.stringify(await ctx.store.list(table)) !== JSON.stringify(snapshot)) {
      fail('Os registros mudaram após a prévia. Gere uma nova antes de confirmar.');
    }
  }
  return ctx.planner.commitAurora(plan.id,plan.changes,plan.legacy,plan.checks,undefined,plan.owner);
}
