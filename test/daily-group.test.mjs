import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanner } from '../src/planner/store.js';
import { prepareBatch, executeBatch } from '../src/planner/aurora-executor.js';
import { conversationContext } from '../src/planner/conversation-context.js';
import { reminderPending, agendaReminder } from '../src/planner/reminder-rules.js';

function fixture() {
  const map = new Map();
  const event = { id: crypto.randomUUID(), titulo: 'Revisão', inicio: '2027-01-05T17:00:00Z', status: 'agendado' };
  const planner = createPlanner({ getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) }, async () => 'ficticia', null);
  return { planner, enabledModules: ['fitness','lembretes','checklists','agenda'], today: '2027-01-05', zone: 'America/Sao_Paulo',
    store: { list: async () => [event] }, event };
}

test('lembrete ligado segue data e hora do compromisso e conclusão é deduplicada', async () => {
  const ctx = fixture();
  const execute = async text => executeBatch(ctx.planner, await prepareBatch(ctx, text));
  await execute('criar lembrete: Preparar | hoje | 14h');
  await execute('vincular lembrete: Preparar | Revisão');
  const [reminder] = await ctx.planner.list('reminders');
  assert.equal(agendaReminder(reminder, [ctx.event], ctx.zone).time, '14:00');
  await execute('concluir lembrete: Preparar');
  await execute('concluir lembrete: Preparar');
  const marks = await ctx.planner.list('reminderMarks');
  assert.equal(marks.length, 1);
  assert.equal(reminderPending(reminder, ctx.today, marks), false);
  ctx.event.inicio = '2027-01-06T19:00:00Z';
  const moved = agendaReminder(reminder, [ctx.event], ctx.zone);
  assert.equal(moved.date, '2027-01-06');
  assert.equal(moved.time, '16:00');
  assert.equal(reminderPending(moved, moved.date, marks), true);
  ctx.event.status = 'cancelado';
  assert.equal(agendaReminder(reminder, [ctx.event], ctx.zone).archived, true);
});

test('checklist consulta itens, vincula Agenda, corrige nome e reverte uma marca por data', async () => {
  const ctx = fixture();
  const run = async text => executeBatch(ctx.planner, await prepareBatch(ctx, text));
  await run('criar checklist: Manhã');
  await run('adicionar checklist: Manhã | Separar caderno');
  await run('vincular checklist: Manhã | agenda | Revisão');
  await run('corrigir checklist: Manhã | Separar caderno | Separar fichário');
  assert.match((await run('consultar checklist: Manhã')).reads[0], /Separar fichário/);
  const ready = await prepareBatch(ctx, 'concluir checklist: Manhã | Separar fichário');
  await executeBatch(ctx.planner, ready);
  assert.equal((await ctx.planner.list('checklistMarks')).length, 1);
  await ctx.planner.undoAurora(ready.id);
  assert.equal((await ctx.planner.list('checklistMarks')).length, 0);
});

test('correção por contexto aponta para o último registro exato e expira', async () => {
  const ctx = fixture();
  let now = 0;
  const conversation = conversationContext(() => now);
  const first = await prepareBatch(ctx, 'bebi 250 ml');
  await executeBatch(ctx.planner, first);
  const second = await prepareBatch(ctx, 'bebi 250 ml');
  await executeBatch(ctx.planner, second);
  conversation.remember(second);
  const correction = conversation.correction('corrigir para 300 ml');
  const update = await prepareBatch({ ...ctx, correctionRecordId: correction.id }, correction.command);
  await executeBatch(ctx.planner, update);
  assert.equal((await ctx.planner.list('hidratacao')).find(row => row.id === first.changes[0].id).volume, 250);
  assert.match((await executeBatch(ctx.planner, await prepareBatch(ctx, 'consultar hidratação'))).reads[0], /550 ml/);
  now += 11 * 60_000;
  assert.deepEqual(conversation.correction('era 200 ml'), { expired: true });
});

test('reativação de item preserva o histórico e bloqueia um título ativo duplicado', async () => {
  const ctx = fixture();
  const run = async text => executeBatch(ctx.planner, await prepareBatch(ctx, text), true);
  await run('criar checklist: Manhã');
  await run('adicionar checklist: Manhã | Água');
  await run('concluir checklist: Manhã | Água');
  const [original] = await ctx.planner.list('checklistItems');
  await run('arquivar checklist: Manhã | Água');
  await run('adicionar checklist: Manhã | Agua');
  await assert.rejects(run('reativar checklist: Manhã | Água'), /item ativo igual/);
  await run('corrigir checklist: Manhã | Agua | Garrafa');
  await run('reativar checklist: Manhã | Água');
  const items = await ctx.planner.list('checklistItems');
  assert.equal(items.find(row => row.id === original.id).archived, false);
  assert.deepEqual(await ctx.planner.list('checklistMarks'), [{ item: original.id, date: ctx.today, done: true }]);
});

test('reagendamento de item avulso preserva marca histórica e rejeita plano desatualizado', async () => {
  const ctx = fixture();
  const run = async text => executeBatch(ctx.planner, await prepareBatch(ctx, text), true);
  await run('criar checklist: Manhã');
  await run('adicionar checklist: Manhã | Água | hoje');
  await run('concluir checklist: Manhã | Água');
  const stale = await prepareBatch(ctx, 'reagendar checklist: Manhã | Água | amanhã');
  await run('reagendar checklist: Manhã | Água | depois de amanhã');
  await assert.rejects(executeBatch(ctx.planner, stale), /mudou/);
  assert.match((await run('consultar checklist: Manhã')).reads[0], /2027-01-07/);
  assert.equal((await ctx.planner.list('checklistMarks'))[0].date, ctx.today);
});

test('lote natural respeita exceção, prazo futuro, histórico e reabertura', async () => {
  const ctx = fixture();
  const run = async (text, options) => executeBatch(ctx.planner, await prepareBatch({ ...ctx, ...options }, text), true);
  await run('criar checklist: Manhã');
  for (const item of ['Água', 'Leitura', 'Materiais | amanhã']) await run('adicionar checklist: Manhã | ' + item);
  await assert.rejects(run('Concluí tudo, menos a leitura.'), /nome do checklist/);
  await run('Concluí tudo, menos a leitura.', { lastChecklist: 'Manhã' });
  assert.equal((await ctx.planner.list('checklistMarks')).length, 1);
  const done = await run('Fiz todo o checklist da manhã.');
  assert.equal(done.applied, 1);
  await run('reabrir checklist: Manhã | Leitura');
  assert.equal((await ctx.planner.list('checklistMarks')).filter(mark => mark.done).length, 1);
  const stale = await prepareBatch(ctx, 'concluir checklist: Manhã');
  await run('reagendar checklist: Manhã | Leitura | amanhã');
  await assert.rejects(executeBatch(ctx.planner, stale), /mudou/);
});

test('série semanal preserva hora civil e edição ignora passado, histórico e exceções', async () => {
  const { seriesOccurrences, seriesTitleUpdates } = await import('../src/planner/agenda-series.js');
  const zone = 'America/New_York';
  const actions = seriesOccurrences({ titulo: 'Reunião', inicio: '2027-03-07T14:00:00Z' }, zone, 'semanal', 4);
  assert.deepEqual(actions.map(row => row.fields.inicio), ['2027-03-07T14:00:00.000Z', '2027-03-14T13:00:00.000Z', '2027-03-21T13:00:00.000Z', '2027-03-28T13:00:00.000Z']);
  const rows = actions.map((action, index) => ({ id: action.id, ...action.fields, status: index === 1 ? 'concluido' : 'agendado',
    serie_excecao: index === 2 }));
  assert.deepEqual(seriesTitleUpdates(rows, rows[0].serie_id, 'Atualizada', '2027-03-14').map(row => row.id), [rows[3].id]);
});

test('semana fictícia preserva regras históricas e distingue dias programados', async () => {
  const { habitScheduled, newHabitSchedule } = await import('../src/planner/habit-schedule.js');
  const zone = 'America/Sao_Paulo';
  const week = ['2027-01-04','2027-01-05','2027-01-06','2027-01-07','2027-01-08','2027-01-09','2027-01-10'];
  const created_at = week[0] + 'T15:00Z';
  const first = newHabitSchedule([], { frequency: 'alternada' }, week[0]);
  const changed = newHabitSchedule(first, { frequency: 'dias', dia_4: 'on', dia_6: 'on' }, week[3], week[0]);
  assert.deepEqual(week.map(day => habitScheduled({ created_at, programacao: changed }, day, zone)),
    [true,false,true,true,false,true,false]);
  const interval = newHabitSchedule([], { frequency: 'intervalo', interval: 3 }, week[0]);
  assert.deepEqual(week.filter(day => habitScheduled({ created_at, programacao: interval }, day, zone)), [week[0],week[3],week[6]]);
  const weekly = newHabitSchedule([], { frequency: 'semanal' }, week[0]);
  assert.deepEqual(week.filter(day => habitScheduled({ created_at, programacao: weekly }, day, zone)), [week[0]]);
});

test('ocorrências de lembretes têm identidade por dia e respeitam adiamento, cancelamento e conclusão', async () => {
  const { desiredReminderDeliveries } = await import('../server/reminder-delivery.mjs');
  const id = crypto.randomUUID();
  const reminder = { id, date: '2027-01-05', time: '08:15', frequency: 'diaria' };
  const input = { reminders: [reminder], marks: [], events: [], zone: 'America/Sao_Paulo', today: '2027-01-05' };
  const first = desiredReminderDeliveries(input);
  const key = 'lembrete:' + id + ':2027-01-05';
  assert.equal(first.get(key).toISOString(), '2027-01-05T11:15:00.000Z');
  reminder.time = '10:00';
  assert.equal(desiredReminderDeliveries(input).get(key).toISOString(), '2027-01-05T13:00:00.000Z');
  input.marks.push({ reminder: id, date: input.today, skipped: true });
  assert.equal(desiredReminderDeliveries(input).has(key), false);
  input.marks[0] = { reminder: id, date: input.today, done: true };
  assert.equal(desiredReminderDeliveries(input).size, 1);
});

test('uma semana de registros fictícios produz saldos de hidratação e hábitos sem preencher lacunas', async () => {
  const { applyPlan } = await import('../src/planner/aurora-plan.js');
  const ctx = fixture();
  const week = ['2027-01-04','2027-01-05','2027-01-06','2027-01-07','2027-01-08','2027-01-09','2027-01-10'];
  const records = [];
  ctx.enabledModules.push('habitos');
  ctx.store.list = async kind => kind === 'habitos_registros' ? records : kind === 'agenda' ? [ctx.event] : [];
  const run = async (day, text) => executeBatch(ctx.planner, await prepareBatch({ ...ctx, today: day }, text), true);
  await run(week[0], 'criar checklist: Manhã; criar checklist: Noite');
  await run(week[0], 'adicionar checklist: Manhã | Abrir agenda; adicionar checklist: Noite | Preparar roupa');
  for (const [index, day] of week.entries()) {
    if (index < 5) await run(day, 'concluir checklist: Manhã; bebi 250 ml');
    if (index % 2 === 0) await run(day, 'concluir checklist: Noite');
    if (index === 3) {
      await run(day, 'reagendar checklist: Manhã | Abrir agenda | amanhã');
      records.push({ data: day, status: 'nao_concluido' });
    }
    if (index === 4) records.push({ data: day, status: 'concluido' });
  }
  await run(week[6], 'corrigir hidratação: 250 ml para 350 ml | 2027-01-06');
  const daily = await applyPlan({ ...ctx, today: week[6] }, { type: 'resumo_hoje' });
  const weekly = await applyPlan({ ...ctx, today: week[6] }, { type: 'balanco', period: 'semanal' });
  assert.match(daily, /0 ml registrados · Hábitos sem registro/);
  assert.match(weekly, /1 hábito concluído · 1 não realizado.*1350 ml registrados/);
});

test('reagendar e arquivar série conserva ocorrência civil e não toca exceção individual', async () => {
  const { seriesUpdates } = await import('../src/planner/agenda-series.js');
  const rows = [{ id: 'a', serie_id: 'x', serie_ocorrencia: '2027-01-06', status: 'agendado',
    inicio: '2027-01-06T17:00:00.000Z', fim: '2027-01-06T18:00:00.000Z' },
    { id: 'b', serie_id: 'x', serie_ocorrencia: '2027-01-07', status: 'agendado', serie_excecao: true }];
  const options = ['2027-01-05','America/Sao_Paulo'];
  const shifted = seriesUpdates(rows, 'x', { time: '16:00' }, ...options);
  assert.deepEqual(shifted.map(row => [row.id, row.fields.inicio, row.fields.fim]),
    [['a','2027-01-06T19:00:00.000Z','2027-01-06T20:00:00.000Z']]);
  assert.deepEqual(seriesUpdates(rows, 'x', { archived: true }, ...options).map(row => row.id), ['a']);
});

test('implantação futura, quinzenal e mensal preservam o calendário do mesmo hábito',async () => {
  const {habitScheduled,newHabitSchedule} = await import('../src/planner/habit-schedule.js');
  const zone = 'America/Sao_Paulo';
  const created_at = '2027-01-15T12:00:00Z';
  const start = newHabitSchedule([], {frequency:'quinzenal'}, '2027-02-01','2027-01-15',{startsLater:true});
  const habit = {created_at,programacao:start};
  assert.equal(habitScheduled(habit,'2027-01-31',zone),false);
  assert.equal(habitScheduled(habit,'2027-02-01',zone),true);
  assert.equal(habitScheduled(habit,'2027-02-08',zone),false);
  assert.equal(habitScheduled(habit,'2027-02-15',zone),true);
  const changed = {...habit,programacao:newHabitSchedule(start,{frequency:'mensal'},'2027-03-31','2027-01-15')};
  assert.equal(habitScheduled(changed,'2027-02-15',zone),true);
  assert.equal(habitScheduled(changed,'2027-04-29',zone),false);
  assert.equal(habitScheduled(changed,'2027-04-30',zone),true);
  assert.equal(habitScheduled(changed,'2027-05-31',zone),true);
});

test('versões por tipo de dia não apagam realização nem confundem dispensa com falta',async () => {
  const {chooseRoutine,routineState} = await import('../src/planner/routine-versions.js');
  const {habitSummary} = await import('../src/planner/evolution.js');
  const day = '2027-01-01';
  const settings = {kind:'rotina-adaptavel',settings:{holidays:[day],defaults:{feriado:'minima',fim:'habitual'},
    activities:{'habit:a':['completa']}}};
  const selected = chooseRoutine([settings],day,day);
  assert.equal(selected.version,'minima');
  assert.equal(routineState(selected,'habit:a','concluido'),'concluido');
  assert.equal(routineState(selected,'habit:a','nao_concluido'),'nao_concluido');
  assert.equal(routineState(selected,'habit:a',undefined),'dispensado');
  assert.equal(routineState(selected,'event:obrigatorio',undefined),'previsto');
  assert.equal(chooseRoutine([settings],'2027-01-02','2027-01-02').version,'habitual');
  const rows = [settings,{date:day,adaptableRoutine:selected}];
  const report = habitSummary([{id:'a'}],[],day,day,'America/Sao_Paulo',{rows,today:day});
  assert.deepEqual(report,{concluido:0,nao_concluido:0,nao_programado:0,nao_registrado:0,dispensado:1});
  assert.equal(habitSummary([{id:'a'}],[{habito_id:'a',data:day,status:'concluido'}],day,day,'America/Sao_Paulo',{rows,today:day}).concluido,1);
});

test('prazo condicional não vira data fixa e avaliação compara só a mesma dimensão',async () => {
  const {deadlineFields} = await import('../src/planner/deadline-options.js');
  const {assessmentComparison} = await import('../src/planner/self-assessment.js');
  assert.throws(() => deadlineFields({deadlineKind:'condicional',deadline:'2027-01-10'}),/acontecimento/);
  assert.equal(deadlineFields({deadlineKind:'condicional',deadline:'2027-01-10',deadlineCondition:'Após confirmação'}).deadline,'');
  const item = {id:'3',dimension:'Autoconfiança',effective:'2027-03-01',rating:4};
  assert.equal(assessmentComparison([
    {id:'1',dimension:'Disciplina',effective:'2027-02-20',rating:8},
    {id:'2',dimension:'Autoconfianca',effective:'2027-02-01',rating:3},item,
  ],item).id,'2');
});

test('backup aceita versões e reflexões válidas sem aceitar propriedades internas arbitrárias',async () => {
  const {readBackup,mergeBackup} = await import('../src/planner/backup.js');
  const owner = 'conta-ficticia';
  const settings = {id:crypto.randomUUID(),kind:'rotina-adaptavel',settings:{defaults:{util:'habitual'},
    activities:{'habit:a':['completa']},holidays:[]}};
  const day = {id:crypto.randomUUID(),date:'2027-01-01',adaptableRoutine:{version:'minima',excluded:['habit:a']},
    weeklyReflection:{reflection:'Reflexão fictícia',next:''}};
  const encode = rows => JSON.stringify({format:'mvo-planner',version:1,owner,records:{rituais:rows}});
  const kinds = new Set(['rituais']);
  const records = readBackup(encode([settings,day]),owner,kinds);
  assert.equal(mergeBackup({rituais:[{...settings,id:crypto.randomUUID()}]},records).added,1);
  assert.throws(() => readBackup(encode([{...day,adaptableRoutine:{version:'minima',excluded:['incorreto']}}]),owner,kinds));
  assert.throws(() => readBackup(encode([settings,day]),'conta-diferente',kinds));
});

test('Aurora troca a versão hoje e amanhã, consulta pendências e não ignora a Agenda',async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const {createPlanner} = await import('../src/planner/store.js');
  const storage = new Map();
  const planner = createPlanner({getItem:key => storage.get(key),setItem:(key,val) => storage.set(key,val)},async () => 'ficticia');
  const today = '2027-01-05';
  const store = {list:async kind => kind === 'habitos' ? [{id:'h',nome:'Exercício fictício'}] :
    kind === 'agenda' ? [{id:'a',titulo:'Consulta fictícia',inicio:today + 'T18:00:00Z',status:'agendado'}] : []};
  const ctx = {planner,today,zone:'America/Sao_Paulo',store,enabledModules:['checklists','habitos','agenda']};
  await planner.save('rituais',{kind:'rotina-adaptavel',settings:{defaults:{},holidays:[],activities:{'habit:h':['completa']}}});
  for (const text of ['Hoje quero fazer apenas minha rotina mínima.','Amanhã quero seguir minha rotina completa.']) {
    await executeBatch(planner,await prepareBatch(ctx,text));
  }
  const rows = await planner.list('rituais');
  assert.equal(rows.find(row => row.date === today).adaptableRoutine.version,'minima');
  assert.equal(rows.find(row => row.date === '2027-01-06').adaptableRoutine.version,'completa');
  const query = await prepareBatch(ctx,'O que ainda preciso fazer hoje?');
  assert.match(query.reads.join(' '),/Consulta fictícia/);
  assert.doesNotMatch(query.reads.join(' '),/Exercício fictício/);
  const preview = await prepareBatch(ctx,'Hoje não consegui fazer tudo. Reorganize minhas pendências.');
  assert.equal(preview.changes.length,0);
  assert.match(preview.reads.join(' '),/preservados/);
});

test('prazo relativo só aparece após uma conclusão com data',async () => {
  const {conditionalDeadline,deadlineFields,validateDeadlineTrigger} = await import('../src/planner/deadline-options.js');
  const row = deadlineFields({deadlineKind:'condicional',deadlineTrigger:'a',deadlineOffset:'3'});
  assert.equal(conditionalDeadline(row,[{id:'a',name:'Etapa',state:'aberta'}]).waiting,true);
  assert.equal(conditionalDeadline(row,[{id:'a',name:'Etapa',state:'concluida'}]).waiting,true);
  assert.equal(conditionalDeadline(row,[{id:'a',name:'Etapa',state:'concluida',completedDay:'2027-01-30'}]).date,'2027-02-02');
  assert.throws(() => validateDeadlineTrigger(row,[{id:'a',project:'origem'}],'origem'));
});

test('frase de autocuidado e leitura prepara um único lote com as duas origens',async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const {createPlanner} = await import('../src/planner/store.js');
  const storage = new Map();
  const planner = createPlanner({getItem:key => storage.get(key),setItem:(key,val) => storage.set(key,val)},async () => 'ficticia');
  const today = '2027-01-05';
  const care = await planner.save('cuidados',{name:'Skincare',type:'skincare',date:today,status:'previsto'});
  const book = await planner.save('books',{name:'Leitura fictícia',kind:'livro',state:'leitura',pages:100,current:3});
  const ctx = {planner,today,zone:'America/Sao_Paulo',enabledModules:['beleza','biblioteca']};
  const plan = await prepareBatch(ctx,'Já fiz meu skincare e li dez páginas.');
  await executeBatch(planner,plan);
  assert.equal((await planner.list('cuidados')).find(row => row.id === care.id).status,'realizado');
  assert.equal((await planner.list('books')).find(row => row.id === book.id).current,13);
});
