import { periodSwitch, run } from '../ui.js';
import { editorialCard, localDay, statTiles } from './highlights.js';
import { UserError } from '../errors.js';
import { nextDay, normalize } from '../domain.js';
import { periodStart } from '../planner/evolution.js';
import { editor, editForm, area, line, select, el } from '../planner/fields.js';

const states = { normal:'Evacuação registrada', dificuldade:'Evacuação com dificuldade', ausencia:'Sem evacuação confirmada' };
const labels = {...states,neutro:'Sem informação'};

function bowelCharacter(state) {
  const namespace = 'http://www.w3.org/2000/svg';
  const graphic = document.createElementNS(namespace,'svg');
  graphic.setAttribute('viewBox','0 0 32 32');
  graphic.setAttribute('aria-hidden','true');
  graphic.classList.add('bowel-character','bowel-character-' + state);
  const path = (data,style) => {
    const node = document.createElementNS(namespace,'path');
    node.setAttribute('d',data);
    node.classList.add(style);
    graphic.append(node);
  };
  if (state === 'neutro') return graphic;
  path('M9 27c-7 0-8-8-3-10-2-4 2-7 6-7-1-3 3-4 5-7 0 3 5 4 5 8 4 0 6 3 5 6 5 2 4 10-3 10Z','bowel-body');
  path(state === 'dificuldade' ? 'm10 16 3 2-3 1m12-3-3 2 3 1m-8 4h4' :
    state === 'ausencia' ? 'M11 17v1m10-1v1m-8 6q3-4 6 0' : 'M9 17q2-3 4 0m6 0q2-3 4 0m-10 4q3 5 6 0','bowel-face');
  if (state === 'dificuldade') path('M27 8q-5 6-1 6 4 0 1-6Z','bowel-drop');
  if (state === 'normal') path('M7 20h1m16 0h1','bowel-cheeks');
  if (state === 'ausencia') path('M8 14l4-2m8 0 4 2','bowel-face');
  path('M6 22q0 3 4 3','bowel-highlight');
  return graphic;
}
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
  const days = count => count + (count === 1 ? ' dia' : ' dias');
  const events = summary.occurrences + (summary.occurrences === 1 ? ' ocorrência' : ' ocorrências');
  return days(summary.daysWithEvents) + ' com evacuação · ' + events + ' · ' +
    days(summary.absences) + ' sem evacuação confirmada · ' + days(summary.gaps) + ' sem informação';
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
    [workouts.filter(row => inside(row) && row.status === 'realizado').length,'treino realizado','treinos realizados'],
    [uses.filter(row => inside(row) && row.outcome === 'utilizado').length,'utilização registrada de medicamento ou suplemento','utilizações registradas de medicamento ou suplemento'],
    [symptoms.filter(row => inside(row) && row.type === 'sintoma').length,'registro de sintomas','registros de sintomas'],
    [meals.filter(inside).length,'registro de alimentação','registros de alimentação'],
  ].flatMap(value => Array.isArray(value) ? value[0] ? [value[0] + ' ' + value[value[0] === 1 ? 1 : 2]] : [] : [value]);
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
  if (action.verb === 'streak') {
    const count = consecutive(rows,ctx.today);
    reply(count + (count === 1 ? ' dia consecutivo confirmado' : ' dias consecutivos confirmados') + ' até hoje. Dias sem registro interrompem a sequência.');
    return;
  }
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
  const [rows, related, preferenceRows, reminders] = await Promise.all([
    ctx.planner.list('intestino'), concurrentRecords(ctx), ctx.planner.list('experience'),
    ctx.enabledModules.includes('lembretes') ? ctx.planner.list('reminders') : [],
  ]);
  const [preferences] = preferenceRows;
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
  let referenceDay = ctx.today;
  const periods = periodSwitch([['dia','Dia'],['semana','Semana'],['mes','Mês']],'Período do calendário intestinal','mes',
    period => draw(referenceDay,period));
  function draw(day,period) {
    if (!validDay(day) || day > ctx.today) throw new UserError('Escolha uma data até hoje.');
    referenceDay = day;
    periods.select(period);
    const start = periodStart(day,period);
    const summary = bowelSummary(rows,start,day);
    const grid = el('div',null,'bowel-grid');
    grid.setAttribute('role','group');
    grid.setAttribute('aria-label','Dias do calendário intestinal');
    const detail = el('div',null,'bowel-day-detail');
    const controls = new Map();
    function show(item) {
      for (const [date,button] of controls) button.setAttribute('aria-pressed',String(date === item.day));
      detail.replaceChildren(el('strong',localDay(item.day)),
        el('p',labels[item.state] + (item.count ? ' · ' + item.count : '')));
      for (const row of item.records) detail.append(editForm('Corrigir ocorrência' + (row.time ? ' às ' + row.time : ''),
        fields,'Salvar correção intestinal',row,data => save(data,row)),
        editForm('Arquivar ocorrência','','Confirmar arquivo intestinal',{},async () => {
          await ctx.planner.commitAurora(crypto.randomUUID(),[bowelPatch({archived:true},row),correction(row,ctx.today)]);
          await ctx.saved('Ocorrência arquivada.');
        }));
    }
    if (period !== 'dia') {
      for (const label of ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']) grid.append(el('span',label,'bowel-weekday'));
      for (let offset = (new Date(start + 'T12:00Z').getUTCDay()+6)%7; offset > 0; offset--) grid.append(el('span'));
    }
    const visualDays = [...summary.days];
    const cursor = new Date(day + 'T12:00Z');
    const monthEnd = new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+1,0,12)).toISOString().slice(0,10);
    const weekEnd = new Date(Date.parse(start) + 6 * 86400000).toISOString().slice(0,10);
    const end = period === 'mes' ? monthEnd : period === 'semana' ? weekEnd : day;
    for (let date = nextDay(day); date <= end; date = nextDay(date)) {
      visualDays.push({day:date,state:'futuro'});
    }
    for (const item of visualDays) {
      const button = el('button',null,'quiet');
      button.type = 'button';
      button.dataset.state = item.state;
      button.disabled = item.state === 'futuro';
      button.setAttribute('aria-label',localDay(item.day) + ', ' + (button.disabled ? 'Fora do período consultado' : labels[item.state]));
      button.append(el('span',String(Number(item.day.slice(-2)))));
      if (!button.disabled) {
        button.append(bowelCharacter(item.state));
        button.onclick = () => show(item);
        controls.set(item.day,button);
      }
      grid.append(button);
    }
    const legend = el('ul',null,'bowel-legend');
    for (const [state,label] of Object.entries(labels)) {
      const item = el('li');
      item.append(bowelCharacter(state),el('span',label));
      legend.append(item);
    }
    const streak = consecutive(rows,day);
    calendar.replaceChildren(statTiles([['Dias com evacuação',summary.daysWithEvents],['Dias sem informação',summary.gaps]]),
      periods.group,grid,legend,detail,
      el('p',streak + (streak === 1 ? ' dia consecutivo' : ' dias consecutivos') + ' com ausência confirmada.','muted'),
      el('p',concurrentSummary(related,start,day)));
    show(summary.days.at(-1));
  }
  draw(ctx.today,'mes');
  const shortcut = [editor('<label><input type="checkbox" name="shortcut"> Mostrar atalho discreto no início</label>',
    'Salvar preferência do atalho',{shortcut:ctx.profile?.preferencias?.bowelShortcut ?? preferences?.bowelShortcut},async data => {
      const [profile] = await ctx.store.list('perfil');
      const updated = await ctx.store.profile({preferencias:{...profile?.preferencias,bowelShortcut:Boolean(data.shortcut)}});
      await ctx.profileSaved(updated);
    })];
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
  const registration = editForm('Registrar ocorrência',fields,'Guardar registro intestinal',{day:ctx.today,state:'normal'},data => save(data));
  const quick = el('div',null,'bowel-quick');
  for (const [state,label] of Object.entries({normal:'Tudo certo',dificuldade:'Com esforço',ausencia:'Não consegui'})) {
    const button = el('button',null,'quiet');
    button.type = 'button';
    button.setAttribute('aria-label',label + ' · ' + states[state]);
    button.append(bowelCharacter(state),el('span',label));
    button.onclick = () => run(button,async () => {
      const others = [...quick.querySelectorAll('button')].filter(control=>control !== button);
      others.forEach(control=>{ control.disabled = true; });
      try { await save({day:ctx.today,state}); }
      finally { others.forEach(control=>{ control.disabled = false; }); }
    });
    quick.append(button);
  }
  const section = editorialCard('Saúde Intestinal','saude',el('p','Toque em um personagem para registrar hoje. Use o formulário para incluir detalhes.'),quick,registration,calendar,guide,
    editor(line('Data de referência','day','date','required max="' + ctx.today + '"') +
      select('Período intestinal','period',{dia:'Dia',semana:'Semana até a data',mes:'Mês até a data'}),'Consultar calendário intestinal',
    {day:ctx.today,period:'mes'},data => draw(data.day,data.period)),...shortcut,...optIn,
    el('p','Procure orientação de saúde se os sintomas persistirem ou preocuparem. Sangue, dor intensa ou piora acentuada merecem avaliação prontamente.'));
  section.classList.add('health-bowel');
  return section;
}
