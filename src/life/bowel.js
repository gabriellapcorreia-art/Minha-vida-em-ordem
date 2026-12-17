import { editorialCard } from './highlights.js';
import { UserError } from '../errors.js';
import { nextDay, normalize } from '../domain.js';
import { periodStart } from '../planner/evolution.js';
import { editor, editForm, area, line, select, el, list, entry } from '../planner/fields.js';

const appearance = {
  normal:['💩🙂','Evacuação registrada'],
  dificuldade:['💩😐','Evacuação com dificuldade'],
  ausencia:['💩🙁','Sem evacuação confirmada'],
  neutro:['○','Sem informação'],
};
const states = {normal:appearance.normal[1],dificuldade:appearance.dificuldade[1],ausencia:appearance.ausencia[1]};
const previous = day => new Date(Date.parse(day) - 86400000).toISOString().slice(0,10);
const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day ?? '') && Number.isFinite(Date.parse(day)) &&
  new Date(day).toISOString().slice(0,10) === day;
const active = rows => rows.filter(row => !row.archived);

export function bowelSummary(rows,start,end) {
  const entries = new Map();
  for (const row of active(rows)) {
    if (row.day < start || row.day > end) continue;
    const day = entries.get(row.day) ?? [];
    day.push(row);
    entries.set(row.day,day);
  }
  const days = [];
  let occurrences = 0;
  let streak = 0;
  for (let day = start; day <= end; day = nextDay(day)) {
    const records = entries.get(day) ?? [];
    const events = records.filter(row => row.state !== 'ausencia');
    const state = events.length ? (events.some(row => row.state === 'dificuldade') ? 'dificuldade' : 'normal') :
      records.length ? 'ausencia' : 'neutro';
    occurrences += events.length;
    streak = state === 'ausencia' ? streak + 1 : 0;
    days.push({day,state,count:events.length,records});
  }
  return {days,occurrences,streak,absences:days.filter(day => day.state === 'ausencia').length,
    gaps:days.filter(day => day.state === 'neutro').length,daysWithEvents:days.filter(day => day.count).length};
}

function summaryText(summary) {
  return summary.daysWithEvents + ' dia(s) com evacuação · ' + summary.occurrences + ' ocorrência(s) · ' +
    summary.absences + ' dia(s) sem evacuação confirmada · ' + summary.gaps + ' dia(s) sem informação';
}

function consecutive(rows,today) {
  const absent = new Set(active(rows).filter(row => row.state === 'ausencia').map(row => row.day));
  let count = 0;
  for (let day = today; absent.has(day); day = previous(day)) count++;
  return count;
}

function editFields(input,today) {
  if (!validDay(input.day) || input.day > today || !Object.hasOwn(states,input.state)) throw new UserError('Confira a data e o estado informado.');
  if (input.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new UserError('Confira o horário.');
  const bristol = input.bristol ? Number(input.bristol) : null;
  if (bristol !== null && (!Number.isInteger(bristol) || bristol < 1 || bristol > 7)) throw new UserError('Selecione um tipo de Bristol entre 1 e 7.');
  const absence = input.state === 'ausencia';
  return {day:input.day,state:input.state,time:absence ? '' : input.time || '',bristol:absence ? null : bristol,
    effort:Boolean(input.effort),pain:Boolean(input.pain),bloating:Boolean(input.bloating),
    incomplete:!absence && Boolean(input.incomplete),note:String(input.note ?? '').slice(0,500)};
}

function bowelPatch(fields,before = null) {
  return {kind:'intestino',id:before?.id ?? crypto.randomUUID(),before,fields,validate:(row,listRows) => {
    if (row.archived) return;
    const peers = active(listRows('intestino')).filter(item => item.id !== row.id && item.day === row.day);
    if (peers.some(item => (item.state === 'ausencia') !== (row.state === 'ausencia'))) {
      throw new UserError('Há registro incompatível nesse dia. Revise o registro existente antes de corrigir.');
    }
    if (row.state === 'ausencia' && peers.length || row.time && peers.some(item => item.time === row.time) ||
        row.utterance && peers.some(item => item.utterance === row.utterance && item.ordinal === row.ordinal)) {
      throw new UserError('Já existe registro correspondente. Informe um horário distinto para outra ocorrência.');
    }
  }};
}

function correction(before,today) {
  return {kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{action:'bowel_revision',target:before.id,
    effective:today,date:new Date().toISOString(),previousDay:before.day,previousState:before.state,previousTime:before.time ?? '',
    previousBristol:before.bristol ?? null,previousEffort:!!before.effort,previousPain:!!before.pain,
    previousBloating:!!before.bloating,previousIncomplete:!!before.incomplete,previousNote:before.note ?? ''}};
}

export function bowelCommand(text) {
  const command = normalize(text).replace(/^aurora[, ]+/, '').replace(/[.!?]+$/,'');
  if (/^como (esta|foi) meu intestino (neste|no) mes$/.test(command)) return {type:'bowel',verb:'month'};
  if (/^quantos dias estou sem evacuar$/.test(command)) return {type:'bowel',verb:'streak'};
  const lookup = /^corrig[ea] o registro de (hoje|ontem)$/.exec(command);
  if (lookup) return {type:'bowel',verb:'lookup',relative:lookup[1]};
  const edit = /^corrigir intestino\s*:\s*([\w-]+)\s*\|\s*(normal|dificuldade|ausencia|arquivar)$/.exec(command);
  if (edit) return {type:'bowel',verb:'edit',id:edit[1],state:edit[2]};
  if (/^(?:hoje )?nao consegui evacuar(?: hoje)?$/.test(command)) return {type:'bowel',verb:'register',state:'ausencia',count:1,command};
  if (/^(?:ontem )?(?:fiz coco|evacuei|consegui(?: duas vezes)?(?:, mas tive (?:muita )?dificuldade)?)(?: hoje| ontem)?$/.test(command)) {
    if (command.startsWith('consegui') && !command.includes('dificuldade') && !command.includes('vezes') && !command.includes('ontem')) return null;
    return {type:'bowel',verb:'register',state:command.includes('dificuldade') ? 'dificuldade' : 'normal',
      count:command.includes('duas vezes') ? 2 : 1,relative:command.includes('ontem') ? 'ontem' : 'hoje',command};
  }
  return null;
}

async function concurrentRecords(ctx) {
  const fitness = ctx.enabledModules.includes('fitness');
  const [hydration, workouts, uses, symptoms, meals] = await Promise.all([
    fitness ? ctx.planner.list('hidratacao') : [], fitness ? ctx.planner.list('treinos') : [],
    ctx.planner.list('utilizacoes'),ctx.planner.list('sintomas'),ctx.planner.list('refeicoes'),
  ]);
  return {hydration,workouts,uses,symptoms,meals};
}

function concurrentSummary({hydration,workouts,uses,symptoms,meals},from,to) {
  const inside = row => !row.archived && row.date >= from && row.date <= to;
  const water = hydration.filter(inside).reduce((sum,row) => sum + (row.volume || 0),0);
  const records = [
    ...(water ? [water + ' ml de hidratação registrada'] : []),
    [workouts.filter(row => inside(row) && row.status === 'realizado').length,'treino(s) realizado(s)'],
    [uses.filter(row => inside(row) && row.outcome === 'utilizado').length,'utilização(ões) registrada(s) de medicamento ou suplemento'],
    [symptoms.filter(row => inside(row) && row.type === 'sintoma').length,'registro(s) de sintomas'],
    [meals.filter(inside).length,'registro(s) de alimentação'],
  ].flatMap(value => Array.isArray(value) ? value[0] ? [value.join(' ')] : [] : [value]);
  return (records.length ? 'No mesmo período: ' + records.join(' · ') : 'Sem outros registros no período') +
    '. Os registros do mesmo período não estabelecem causa.';
}

export async function prepareBowel(ctx, action, plan) {
  if (!ctx.enabledModules.includes('saude')) throw new UserError('Ative Saúde para usar o registro privado.');
  const rows = await ctx.planner.list('intestino');
  const reply = value => (plan.reads ??= []).push(value);
  if (action.verb === 'month') {
    const start = periodStart(ctx.today,'mes');
    reply(summaryText(bowelSummary(rows,start,ctx.today)));
    reply(concurrentSummary(await concurrentRecords(ctx),start,ctx.today));
    return;
  }
  if (action.verb === 'streak') {reply(consecutive(rows,ctx.today) + ' dia(s) consecutivo(s) confirmados até hoje. Dias sem registro interrompem a sequência.');return;}
  const day = action.relative === 'ontem' ? previous(ctx.today) : ctx.today;
  if (action.verb === 'lookup') {
    const matches = active(rows).filter(row => row.day === day);
    reply(matches.length ? matches.map(row => states[row.state] + ' · ' + (row.time || 'sem horário') + ' · ' + row.id).join('\n') +
      '\nCorrigir intestino: identificador | normal, dificuldade, ausência ou arquivar' : 'Nenhum registro nesse dia.');
    return;
  }
  if (action.verb === 'edit') {
    const row = active(rows).find(item => item.id === action.id);
    if (!row) throw new UserError('Consulte os registros da data para identificar a ocorrência.');
    const fields = action.state === 'arquivar' ? {archived:true} : editFields({...row,state:action.state},ctx.today);
    plan.changes.push(bowelPatch(fields,row),correction(row,ctx.today));
    plan.steps.push('Corrigir registro privado · ' + row.day);
  } else {
    for (let ordinal = 1; ordinal <= action.count; ordinal++) {
      const fields = editFields({day,state:action.state},ctx.today);
      plan.changes.push(bowelPatch({...fields,utterance:action.command,ordinal}));
    }
    plan.steps.push('Registro privado · ' + day + ' · ' + states[action.state] + ' · ' + action.count);
  }
  plan.requiresConfirmation = true;
}

const bristolShapes = ['● ● ●','●●●●','━╏━╏━','━━━━━','●  ●','◕ ◔ ◕','≈ ≈ ≈'];
const bristolOptions = {1:'1 · Bolinhas separadas',2:'2 · Alongado com grumos',3:'3 · Alongado com fissuras',4:'4 · Liso e macio',
  5:'5 · Pedaços macios',6:'6 · Pastoso',7:'7 · Líquido'};
const checks = [['effort','Esforço'],['pain','Dor'],['bloating','Distensão'],['incomplete','Sensação de evacuação incompleta']]
  .map(([key,label]) => '<label><input type="checkbox" name="' + key + '"> ' + label + '</label>').join('');

export async function bowelView(ctx) {
  const [rows, related] = await Promise.all([ctx.planner.list('intestino'),concurrentRecords(ctx)]);
  const fields = line('Data do registro intestinal','day','date','required max="' + ctx.today + '"') +
    select('Estado intestinal','state',states) + line('Hora opcional','time','time') + select('Escala de Bristol','bristol',bristolOptions,'Não informar') +
    checks + area('Observação privada','note');
  const calendar = el('div',null,'bowel-timeline');
  calendar.setAttribute('aria-live','polite');
  const save = async (input,row) => {
    const changes = [bowelPatch(editFields(input,ctx.today),row)];
    if (row) changes.push(correction(row,ctx.today));
    await ctx.planner.commitAurora(crypto.randomUUID(),changes);
    await ctx.saved('Registro intestinal salvo.');
  };
  function draw(day,period) {
    if (!validDay(day) || day > ctx.today) throw new UserError('Escolha uma data até hoje.');
    const start = periodStart(day,period);
    const summary = bowelSummary(rows,start,day);
    calendar.replaceChildren(el('p',summaryText(summary)),el('p',consecutive(rows,day) + ' dia(s) consecutivo(s) com ausência confirmada'),
      list(summary.days,'',item => {
        const node = entry(item.day);
        const [icon,label] = appearance[item.state];
        const symbol = el('span',icon,'bowel-icon bowel-' + item.state);
        symbol.setAttribute('aria-hidden','true');
        node.append(symbol,el('span',' ' + label + (item.count ? ' · ' + item.count : '')));
        for (const row of item.records) node.append(editForm('Corrigir ocorrência' + (row.time ? ' às ' + row.time : ''),
          fields,'Salvar correção intestinal',row,data => save(data,row)),
          editForm('Arquivar ocorrência','','Confirmar arquivo intestinal',{},async () => {
            await ctx.planner.commitAurora(crypto.randomUUID(),[bowelPatch({archived:true},row),correction(row,ctx.today)]);
            await ctx.saved('Ocorrência arquivada.');
          }));
        return node;
      }),
      el('p',concurrentSummary(related,start,day)));
  }
  draw(ctx.today,'mes');
  const [preferences] = await ctx.planner.list('experience');
  const shortcut = [editor('<label><input type="checkbox" name="shortcut"> Mostrar atalho discreto no início</label>',
    'Salvar preferência do atalho',{shortcut:ctx.profile?.preferencias?.bowelShortcut ?? preferences?.bowelShortcut},async data => {
      const [profile] = await ctx.store.list('perfil');
      const updated = await ctx.store.profile({preferencias:{...profile?.preferencias,bowelShortcut:Boolean(data.shortcut)}});
      await ctx.profileSaved(updated);
    })];
  const reminders = ctx.enabledModules.includes('lembretes') ? await ctx.planner.list('reminders') : [];
  const source = 'personal:bowel-checkin';
  const old = reminders.find(row => row.source === source);
  const optIn = ctx.enabledModules.includes('lembretes') ? [editForm('Lembrete opcional',
    select('Frequência do registro privado','frequency',{off:'Desativado',diaria:'Diária',semanal:'Semanal'}) +
      line('Hora do lembrete privado','time','time'),'Salvar lembrete privado',
    {frequency:old && !old.archived ? old.frequency : 'off',time:old?.time},async data => {
      const off = data.frequency === 'off';
      if (off && !old) return;
      if (!off && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)) throw new UserError('Informe o horário do lembrete.');
      await ctx.planner.commitAurora(crypto.randomUUID(),[{kind:'reminders',id:old?.id ?? crypto.randomUUID(),before:old ?? null,
        fields:off ? {archived:true} : {name:'Registro pessoal',source,date:ctx.today,time:data.time,frequency:data.frequency,archived:false},
        validate:(row,listRows) => {
          if (listRows('reminders').some(item => item.source === source && item.id !== row.id)) throw new UserError('Atualize o lembrete existente.');
        }}]);
      await ctx.saved('Lembrete privado atualizado.');
    })] : [];
  const guide = el('details');
  const pictograms = Object.values(bristolOptions).map((label,index) => {
    const item = el('li');
    const shape = el('span',bristolShapes[index],'bristol-shape');
    shape.setAttribute('aria-hidden','true');
    item.append(shape,el('span',label));
    return item;
  });
  const scale = el('ol',null,'bristol-scale');
  scale.append(...pictograms);
  guide.append(el('summary','Guia visual da escala de Bristol'),scale);
  return editorialCard('Saúde Intestinal','saude',editForm('Registrar ocorrência',fields,'Guardar registro intestinal',{day:ctx.today,state:'normal'},data => save(data)),calendar,guide,
    editor(line('Data de referência','day','date','required max="' + ctx.today + '"') +
      select('Período intestinal','period',{dia:'Dia',semana:'Semana até a data',mes:'Mês até a data'}),'Consultar calendário intestinal',
    {day:ctx.today,period:'mes'},data => draw(data.day,data.period)),...shortcut,...optIn,
    el('p','Procure orientação de saúde se os sintomas persistirem ou preocuparem. Sangue, dor intensa ou piora acentuada merecem avaliação prontamente.'));
}
