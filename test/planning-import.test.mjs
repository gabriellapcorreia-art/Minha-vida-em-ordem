import assert from 'node:assert/strict';
import test from 'node:test';
import {createPlanner} from '../src/planner/store.js';
import {applyPlanningImport,preparePlanningImport} from '../src/planner/planning-import.js';
import {conditionalDeadline} from '../src/planner/deadline-options.js';

const input = {
  format:'mvo-planejamento',version:1,year:2027,key:'roteiro-ficticio',vision:'Reservar tempo para aprender.',
  priorities:['Aprender','Descansar','Organizar','Movimentar','Planejar'],
  areas:Array.from({length:13},(_,i)=>({key:'area-' + i,name:'Área fictícia ' + i,summary:'Intenção'})),
  january:['Organizar horários'],rules:['Usar uma origem por ação'],review:['semanal','mensal'],
  metrics:['Sessões registradas'],routines:{minima:'Leitura',habitual:'Leitura e revisão',completa:'Estudo'},
  records:[
    {key:'prova',type:'acontecimento',name:'Prova fictícia',condition:'Comparecer',date:'2027-01-18'},
    {key:'curso',type:'projeto',name:'Curso fictício',event:'prova',offset:1},
    {key:'primeiro',type:'tarefa',name:'Inscrição fictícia',project:'curso'},
    {key:'segundo',type:'tarefa',name:'Revisão fictícia',project:'curso',dependencies:['primeiro']},
    {key:'meta',type:'meta',name:'Aprender algo novo',mode:'projetos',project:'curso',dream:true,area:'area-1'},
    {key:'orc',type:'orçamento',name:'Planejamento de janeiro',category:'Cursos',month:'2027-01',amount:200},
  ],
};
const json = value => JSON.stringify(value);

function fixture() {
  const storage = new Map();
  let owner = 'ficticia-a';
  const planner = createPlanner({getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}, async()=>owner);
  return {planner,userId:owner,enabledModules:[],changeOwner:value=>{ owner = value; }};
}

test('planejamento anual pré-visualiza 13 áreas, mantém vínculos e reverte o lote sem somar progresso',async()=>{
  const ctx = fixture();
  const plan = await preparePlanningImport(ctx,json(input));
  assert.equal(plan.areas.length,13);
  assert.equal(plan.preview.length,6);
  assert.deepEqual(await ctx.planner.list('goals'),[]);
  await assert.rejects(applyPlanningImport(ctx,plan,false),/Confirme/);
  await applyPlanningImport(ctx,plan,true);
  const [goal] = await ctx.planner.list('goals');
  const [project] = await ctx.planner.list('projects');
  const [first,second] = await ctx.planner.list('tasks');
  assert.deepEqual(goal.projects,[project.id]);
  assert.equal(goal.dreamBoard,true);
  assert.deepEqual(second.dependencies,[first.id]);
  assert.equal(conditionalDeadline(project,[],await ctx.planner.list('rituais')).waiting,true);
  assert.equal((await preparePlanningImport(ctx,json(input))).alreadyApplied,true);
  await assert.rejects(preparePlanningImport(ctx,json({...input,vision:'Outra visão'})),/já foi aplicada/);
  await ctx.planner.undoAurora(plan.id);
  assert.deepEqual(await ctx.planner.list('projects'),[]);
  assert.deepEqual(await ctx.planner.list('orcamentos'),[]);
});

test('planejamento recusa troca de sessão e dados concorrentes ou cíclicos',async()=>{
  const ctx = fixture();
  const plan = await preparePlanningImport(ctx,json(input));
  ctx.changeOwner('ficticia-b');
  await assert.rejects(applyPlanningImport(ctx,plan,true),/sessão mudou/);
  assert.deepEqual(await ctx.planner.list('rituais'),[]);
  ctx.changeOwner(ctx.userId);
  await ctx.planner.save('goals',{name:'Meta de outra sessão'});
  await assert.rejects(applyPlanningImport(ctx,plan,true),/mudou/);
  const cycle = structuredClone(input);
  cycle.records[2].dependencies = ['segundo'];
  await assert.rejects(preparePlanningImport(ctx,json(cycle)),/sem ciclos/);
});

test('reversão do planejamento preserva registros que passaram a usar uma origem importada',async()=>{
  const ctx = fixture();
  const plan = await preparePlanningImport(ctx,json(input));
  await applyPlanningImport(ctx,plan,true);
  const [project] = await ctx.planner.list('projects');
  await ctx.planner.save('tasks',{name:'Nova ação',project:project.id});
  await assert.rejects(ctx.planner.undoAurora(plan.id),/Outros registros/);
  assert.equal((await ctx.planner.list('projects')).length,1);
});

test('reversão aceita a representação equivalente de hora do PostgREST e recusa hora alterada',async()=>{
  const owner = 'ficticia-postgrest';
  let records = {};
  let original;
  const repository = {
    read: async()=>({records:structuredClone(records),revision:1}),
    readLegacy: async()=>structuredClone(original),
    commitMixed: async (_owner,_revision,_operation,next,actions)=>{
      records = next;
      const fields = actions[0].fields;
      original = {...original,...fields,...(fields.inicio && {inicio:fields.inicio.replace('.000Z','+00:00')})};
      return true;
    },
  };
  const planner = createPlanner(null,async()=>owner,null,repository);
  const ctx = {userId:owner,planner,store:{list:async()=>[]},zone:'America/Sao_Paulo',enabledModules:['agenda']};
  const agenda = {key:'agenda',type:'agenda',name:'Compromisso fictício',date:'2027-03-10',time:'09:00',minutes:30};
  const plan = await preparePlanningImport(ctx,json({...input,records:[agenda]}));
  await applyPlanningImport(ctx,plan,true);
  const time = original.inicio;
  original.inicio = '2027-03-10T15:00:00+00:00';
  await assert.rejects(planner.undoAurora(plan.id),/alterações posteriores/);
  original.inicio = time;
  await planner.undoAurora(plan.id);
  assert.equal(original.arquivado,true);
});

test('resposta perdida reenvia o lote segmentado com a mesma identidade',async()=>{
  const {supabaseRepository} = await import('../src/planner/supabase-repository.js');
  const sent = [];
  const persisted = new Set();
  const client = {rpc:async (name,args)=>{
    sent.push([name,args]);
    if (!persisted.has(args.operation_id)) {
      persisted.add(args.operation_id);
      return {error:{message:'Conexão interrompida após gravar'}};
    }
    return {error:null,data:2};
  }};
  const actions = Array.from({length:17},()=>({id:crypto.randomUUID(),table:'agenda',before:null,fields:{titulo:'Fictício'}}));
  assert.equal(await supabaseRepository(client).commitMixed('titular',0,'operacao',{},actions),true);
  assert.equal(persisted.size,1);
  assert.deepEqual(sent[0],sent[1]);
  assert.equal(sent[0][0],'mvo_commit_annual_plan');
});

test('cadências mensal, trimestral e anual conservam o dia de referência e ajustam o fim do mês',async()=>{
  const {habitScheduled,newHabitSchedule} = await import('../src/planner/habit-schedule.js');
  const schedule = mode=>({programacao:newHabitSchedule([],{frequency:mode},'2028-01-31')});
  const zone = 'America/Sao_Paulo';
  assert.equal(habitScheduled(schedule('mensal'),'2028-02-29',zone),true);
  assert.equal(habitScheduled(schedule('trimestral'),'2028-02-29',zone),false);
  assert.equal(habitScheduled(schedule('trimestral'),'2028-04-30',zone),true);
  assert.equal(habitScheduled(schedule('anual'),'2029-01-31',zone),true);
  const pending = {programacao:[{...schedule('trimestral').programacao[0],waitingEvent:'a',startsLater:true}]};
  assert.equal(habitScheduled(pending,'2028-04-30',zone),false);
});

test('resultado de avaliação usa a data da série, conserva a origem e a Aurora distingue falta de registro',async()=>{
  const {evaluationResultPatch,evaluationAnswer,evaluationQuery} = await import('../src/planner/evaluation-results.js');
  const row = {kind:'avaliacao-planejada',id:'a',name:'Avaliação trimestral',date:'2027-01-31',frequency:'trimestral',importYear:2027,goal:'meta',project:'projeto',indicator:'Sessões'};
  assert.match(evaluationAnswer([row],null,'2027-01-31'),/sem resultado/);
  assert.throws(()=>evaluationResultPatch(row,[],'2027-02-01',{state:'registrada',result:'2'},'2027-03-01'),/prevista/);
  const patch = evaluationResultPatch(row,[],'2027-01-31',{state:'registrada',baseline:'2 sessões',result:'4 sessões',nextStep:'Manter a rotina'},'2027-02-01');
  assert.equal(patch.fields.goal,'meta');
  assert.equal(patch.fields.project,'projeto');
  assert.equal(evaluationQuery('Consultar avaliações do planejamento: trimestral').name,'trimestral');
  assert.match(evaluationAnswer([row,patch.fields],'trimestral','2027-02-01'),/4 sessões/);
  assert.match(evaluationAnswer([row,{...patch.fields,state:'dispensada',result:''}],null,'2027-02-01'),/Dispensada/);
});

test('Aurora compõe prioridades e rotina no mesmo dia sem capturar a avaliação importada',async()=>{
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const ctx = {...fixture(),today:'2027-01-08',enabledModules:['projetos','checklists']};
  await ctx.planner.save('rituais',{kind:'avaliacao-planejada',date:ctx.today,name:'Primeira revisão'});
  await ctx.planner.save('tasks',{name:'Preparar o curso',state:'aberta'});
  const plan = await prepareBatch(ctx,'Hoje quero fazer minha rotina mínima; Priorize Preparar o curso hoje; Quais são minhas prioridades de hoje?');
  assert.equal(plan.changes.length,1);
  assert.match(plan.reads.join(' '),/Preparar o curso/);
  await executeBatch(ctx.planner,plan);
  const rows = await ctx.planner.list('rituais');
  assert.equal(rows.length,2);
  assert.equal(rows.find(row=>row.kind === 'dia').adaptableRoutine.version,'minima');
  assert.equal(rows.find(row=>row.kind === 'avaliacao-planejada').priorityTasks,undefined);
  const move = await prepareBatch(ctx,'Mova Preparar o curso de hoje para amanhã');
  await assert.rejects(executeBatch(ctx.planner,move),/Confirme/);
  await executeBatch(ctx.planner,move,true);
  const updated = await ctx.planner.list('rituais');
  assert.deepEqual(updated.find(row=>row.kind === 'dia' && row.date === ctx.today).priorityTasks,[]);
  assert.equal(updated.find(row=>row.date === '2027-01-09').priorityTasks.length,1);
});

test('meta importada conta a conclusão do próprio hábito sem duplicar a atividade',async()=>{
  const {goalProgress} = await import('../src/planner/rules.js');
  const ctx = {...fixture(),enabledModules:['habitos'],store:{list:async()=>[]}};
  ctx.planner.canCommitMixed = true;
  const records = [
    {key:'leitura',type:'habito',name:'Leitura sintética',frequency:'diaria'},
    {key:'ler',type:'meta',name:'Leitura constante',mode:'habitos',habits:['leitura'],target:10},
  ];
  const plan = await preparePlanningImport(ctx,json({...input,records}));
  const goal = plan.changes.find(row=>row.kind === 'goals').fields;
  const habit = plan.legacy[0];
  const completion = {habito_id:habit.id,data:'2027-02-01',status:'concluido'};
  assert.equal(goal.habits[0],habit.id);
  assert.equal(goalProgress(goal,{logs:[],tasks:[],records:[completion,completion],habits:[habit],today:'2027-02-01'}).value,1);
});

test('Aurora consulta somente a visão, as prioridades e janeiro importados na conta',async()=>{
  const {prepareBatch} = await import('../src/planner/aurora-executor.js');
  const ctx = {...fixture(),today:'2027-01-08'};
  const command = 'Resuma meu planejamento de 2027';
  assert.match((await prepareBatch(ctx,command)).reads[0],/Nenhum planejamento/);
  const plan = await preparePlanningImport(ctx,json(input));
  await applyPlanningImport(ctx,plan,true);
  assert.match((await prepareBatch(ctx,command)).reads[0],/Reservar tempo para aprender.*Prioridades centrais.*Janeiro/s);
  ctx.changeOwner('ficticia-b');
  assert.match((await prepareBatch(ctx,command)).reads[0],/Nenhum planejamento/);
});

test('Aurora confirma registro e correção de avaliação sem perder reflexão nem histórico',async()=>{
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const ctx = {...fixture(),today:'2027-01-08',enabledModules:['evolucao']};
  const schedule = await ctx.planner.save('rituais',{kind:'avaliacao-planejada',name:'Revisão fictícia',
    date:ctx.today,frequency:'unica',importYear:2027,indicator:'Sessões de estudo'});
  const plan = await prepareBatch(ctx,'Registrar resultado da avaliação: Revisão fictícia | hoje | Três sessões');
  await assert.rejects(executeBatch(ctx.planner,plan),/Confirme/);
  await executeBatch(ctx.planner,plan,true);
  const stored = (await ctx.planner.list('rituais')).find(row=>row.evaluation === schedule.id);
  await ctx.planner.save('rituais',{reflection:'Rever o horário'},stored.id);
  await assert.rejects(prepareBatch(ctx,'Registrar resultado da avaliação: Revisão fictícia | hoje | Quatro sessões'),/Já existe/);
  const correction = await prepareBatch(ctx,'Corrigir resultado da avaliação: Revisão fictícia | hoje | Quatro sessões');
  await executeBatch(ctx.planner,correction,true);
  const corrected = (await ctx.planner.list('rituais')).find(row=>row.evaluation === schedule.id);
  assert.deepEqual([corrected.id,corrected.result,corrected.reflection],[stored.id,'Quatro sessões','Rever o horário']);
  await ctx.planner.undoAurora(correction.id);
  assert.equal((await ctx.planner.list('rituais')).find(row=>row.id === stored.id).result,'Três sessões');
});

test('área reservada fica fora do total desenvolvido e de registros operacionais',async()=>{
  const seed = {...input,areas:[...input.areas,{key:'relacionamentos',name:'Relacionamentos',reserved:true}]};
  const ctx = fixture();
  const plan = await preparePlanningImport(ctx,json(seed));
  assert.equal(plan.areas.length,13);
  assert.equal(plan.reservedArea,'Relacionamentos');
  assert.equal(plan.changes.find(row=>row.fields.kind === 'planejamento-importado').fields.areaNotes.length,13);
  seed.records = [...seed.records,{key:'meta-reservada',type:'meta',name:'Meta reservada',area:'relacionamentos'}];
  await assert.rejects(preparePlanningImport(ctx,json(seed)),/área reservada/);
});

test('planejamento preserva notas mensais, checklists e lembretes com aprovação explícita', async () => {
  const ctx = fixture();
  ctx.enabledModules = ['checklists','lembretes'];
  const packageData = {
    ...input, months: { '03':['Rever as leituras fictícias.'] }, records: [
      { key:'lista',type:'checklist',name:'Lista fictícia',area:'area-0' },
      { key:'item',type:'itemChecklist',name:'Separar fichas fictícias',list:'lista',deadline:'2027-03-02' },
      { key:'lembrete',type:'lembrete',name:'Revisão fictícia',date:'2027-03-03',time:'18:00',frequency:'mensal',end:'2027-06-03' },
    ],
  };
  const plan = await preparePlanningImport(ctx,json(packageData));
  assert.deepEqual(plan.months,[{month:'03',notes:['Rever as leituras fictícias.']}]);
  assert.deepEqual(await ctx.planner.list('reminders'),[]);
  await applyPlanningImport(ctx,plan,true);
  const [checklist] = await ctx.planner.list('checklists');
  const [item] = await ctx.planner.list('checklistItems');
  const [reminder] = await ctx.planner.list('reminders');
  assert.equal(item.list,checklist.id);
  assert.equal(item.due,'2027-03-02');
  assert.equal(reminder.end,'2027-06-03');
  await ctx.planner.save('experience',{agendaColors:{Trabalho:'#623858'}});
  const backup = await ctx.planner.exportBackup();
  assert.ok(await ctx.planner.inspectBackup(json(backup)));
  const imported = backup.records.rituais.find(row => row.kind === 'planejamento-importado');
  imported.months[0].notes = [{ invalid:true }];
  await assert.rejects(ctx.planner.inspectBackup(json(backup)),/Formato interno/);
  assert.equal((await preparePlanningImport(ctx,json(packageData))).alreadyApplied,true);
  ctx.changeOwner('ficticia-b');
  assert.deepEqual(await ctx.planner.list('checklistItems'),[]);
  ctx.changeOwner(ctx.userId);
  await ctx.planner.undoAurora(plan.id);
  assert.deepEqual(await ctx.planner.list('reminders'),[]);
});

test('planejamento recusa campo sem destino e meta numérica sem alvo', async () => {
  const ctx = fixture();
  const broken = structuredClone(input);
  broken.records[0].minutes = 30;
  await assert.rejects(preparePlanningImport(ctx,json(broken)),/minutes.*prova/);
  await assert.rejects(preparePlanningImport(ctx,json({...input,records:[
    {key:'meta',type:'meta',name:'Contagem fictícia',mode:'numerico'},
  ]})),/indicador/);
  assert.deepEqual(await ctx.planner.list('rituais'),[]);
});

test('vínculo de checklist e lembrete usa o ID definitivo de compromisso associado a tarefa', async () => {
  const ctx = fixture();
  ctx.enabledModules = ['agenda','lembretes','checklists'];
  ctx.zone = 'America/Sao_Paulo';
  ctx.store = {list:async () => []};
  ctx.planner.canCommitMixed = true;
  const plan = await preparePlanningImport(ctx,json({...input,records:[
    {key:'projeto',type:'projeto',name:'Projeto fictício'},
    {key:'tarefa',type:'tarefa',name:'Tarefa fictícia',project:'projeto'},
    {key:'agenda',type:'agenda',name:'Compromisso fictício',date:'2027-04-01',time:'14:00',minutes:20,task:'tarefa'},
    {key:'lista',type:'checklist',name:'Lista fictícia'},
    {key:'item',type:'itemChecklist',name:'Item fictício',agenda:'agenda',list:'lista'},
    {key:'aviso',type:'lembrete',name:'Aviso fictício',agenda:'agenda'},
  ]}));
  const task = plan.changes.find(row => row.kind === 'tasks').id;
  assert.equal(plan.legacy[0].id,task);
  assert.equal(plan.changes.find(row => row.kind === 'checklistItems').fields.reference,task);
  assert.equal(plan.changes.find(row => row.kind === 'reminders').fields.source,'agenda:' + task);
});

test('catálogo recuperado preserva projetos homônimos de áreas diferentes e hábitos não programados', async () => {
  const ctx = fixture();
  ctx.enabledModules = ['habitos'];
  ctx.planner.canCommitMixed = true;
  ctx.store = {list:async () => []};
  const catalog = {...input, sourceNotes:['Capítulo fictício\nContexto sem data.'],records:[
    {key:'projeto-a',type:'projeto',name:'Título fictício',area:'area-0',planningStatus:'sem_programacao'},
    {key:'projeto-b',type:'projeto',name:'Título fictício',area:'area-1',planningStatus:'condicional'},
    {key:'habito',type:'habito',name:'Hábito fictício',area:'area-0',standby:true},
  ]};
  const plan = await preparePlanningImport(ctx,json(catalog));
  assert.equal(plan.changes.filter(row => row.kind === 'projects').length,2);
  assert.equal(plan.changes.find(row => row.kind === 'projects').fields.state,'ideia');
  assert.deepEqual(plan.legacy[0].fields.programacao,[]);
  assert.equal(plan.legacy[0].fields.frequencia,null);
  assert.equal(plan.legacy[0].fields.ativo,false);
  assert.equal(plan.legacy[0].fields.lembrete,false);
  assert.deepEqual(plan.sourceNotes,catalog.sourceNotes);
});

test('preserva notas individuais fora dos indicadores e limita a fase programada de um hábito', async () => {
  const {habitScheduled} = await import('../src/planner/habit-schedule.js');
  const ctx = fixture();
  ctx.enabledModules = ['habitos'];
  ctx.zone = 'America/Sao_Paulo';
  ctx.planner.canCommitMixed = true;
  ctx.store = {list:async () => []};
  const plan = await preparePlanningImport(ctx,json({
    ...input,areas:[{key:'rel',name:'Relacionamentos',reserved:true,privateNotes:['Avaliação fictícia\nCritério individual.']}],
    records:[{key:'rotina',type:'habito',name:'Ação fictícia',frequency:'diaria',date:'2027-01-06',end:'2027-01-12'}],
  }));
  assert.equal(plan.areas.length,0);
  assert.deepEqual(plan.reservedNotes,['Avaliação fictícia\nCritério individual.']);
  const [action] = plan.legacy;
  assert.equal(habitScheduled(action.fields,'2027-01-05',ctx.zone),false);
  assert.equal(habitScheduled(action.fields,'2027-01-12',ctx.zone),true);
  assert.equal(habitScheduled(action.fields,'2027-01-13',ctx.zone),false);
});

test('complemento exige a origem nesta conta e acrescenta só destinos novos como desejos',async()=>{
  const ctx = fixture();
  const supplement = {...input,key:'complemento-ficticio',complementOf:input.key,
    records:[
      {key:'porto',type:'destino',name:'Destino fictício existente',area:'area-1'},
      {key:'ilha',type:'destino',name:'Destino fictício novo',area:'area-1'},
    ]};
  await assert.rejects(preparePlanningImport(ctx,json(supplement)),/original precisa/);
  await applyPlanningImport(ctx,await preparePlanningImport(ctx,json(input)),true);
  await ctx.planner.save('destinos',{name:'Destino fictício existente',city:'Destino fictício existente',state:'reservado'});
  const preview = await preparePlanningImport(ctx,json(supplement));
  assert.equal(preview.preview.length,1);
  await applyPlanningImport(ctx,preview,true);
  const rows = await ctx.planner.list('destinos');
  assert.equal(rows.length,2);
  assert.equal(rows.find(row=>row.importKey === 'ilha').state,'desejado');
  assert.equal(rows.find(row=>row.importKey === 'ilha').date,undefined);
  assert.equal((await preparePlanningImport(ctx,json(supplement))).alreadyApplied,true);
  ctx.changeOwner('ficticia-b');
  assert.deepEqual(await ctx.planner.list('destinos'),[]);
});

test('complemento operacional atualiza hábito da origem, vincula meta, cria tarefa e preserva previsões',async()=>{
  const originalHabit = {id:crypto.randomUUID(),nome:'Hábito fictício',categoria:'Planejamento',ativo:false,programacao:[]};
  let records = {};
  const planner = createPlanner(null,async()=> 'ficticia-a',null,{
    read:async()=>({records:structuredClone(records),revision:1}),
    commit:async (_owner,_revision,_operation,next)=>{records = next; return true;},
    commitMixed:async (_owner,_revision,_operation,next)=>{records = next; return true;},
  });
  const ctx = {planner,userId:'ficticia-a',zone:'America/Sao_Paulo',enabledModules:['agenda','habitos','checklists'],
    store:{list:async kind=>kind === 'habitos' ? [originalHabit] : []}};
  const original = await preparePlanningImport(ctx,json({...input,routines:{}}));
  await applyPlanningImport(ctx,original,true);
  const supplement = {...input,key:'consolidado-ficticio',complementOf:input.key,routines:{},records:[
    {key:'h',type:'habito',name:'Hábito fictício',area:'area-1',date:'2027-01-15',frequency:'diaria',versions:['minima','habitual','completa']},
    {key:'t',type:'tarefa',name:'Próximo passo fictício',project:'origem:curso'},
    {key:'v',type:'vinculoMeta',name:'Vínculo fictício',origin:'meta',project:'origem:curso'},
    {key:'l',type:'checklist',name:'Rotina fictícia'},
    {key:'i',type:'itemChecklist',name:'Hábito fictício',list:'l',habit:'h'},
    {key:'f',type:'fundo',name:'Fundo fictício',amount:321},
    {key:'a',type:'agenda',name:'Dia importante fictício',date:'2027-01-23'},
    {key:'s',type:'agenda',name:'Horário fictício',date:'2027-01-03',time:'17:00',frequency:'semanal',weekdays:[0]},
  ]};
  const plan = await preparePlanningImport(ctx,json(supplement));
  assert.equal(plan.legacy.find(row=>row.table === 'habitos').id,originalHabit.id);
  assert.equal(plan.legacy.find(row=>row.table === 'habitos').fields.programacao[0].from,'2027-01-15');
  assert.equal(plan.legacy.find(row=>row.table === 'agenda').fields.dia_inteiro,true);
  assert.equal(plan.changes.find(row=>row.kind === 'checklistItems').fields.reference,originalHabit.id);
  assert.equal(plan.changes.find(row=>row.kind === 'reservas').fields.total,321);
  assert.equal(plan.changes.find(row=>row.kind === 'reservas').fields.current,undefined);
  assert.ok(plan.changes.find(row=>row.kind === 'agendaRules'));
});

test('revisão arquiva referências de importação e preserva preferências existentes com reversão',async()=>{
  const {preparePlanningRepair,applyPlanningRepair} = await import('../src/planner/planning-repair.js');
  const ctx = fixture();
  await ctx.planner.save('rituais',{kind:'planejamento-importado',packageKey:'planejamento-mestre-2027',year:2027});
  const original = {importPackage:'planejamento-mestre-2027',importYear:2027,state:'ativa'};
  await ctx.planner.save('goals',{...original,importKey:'anual-12-1',name:'Fonte: documento fictício'});
  await ctx.planner.save('goals',{...original,importKey:'anual-12-2',name:'1\\. **Meta fictícia**'});
  await ctx.planner.save('goals',{name:'Fonte: meta manual',state:'ativa'});
  await ctx.planner.save('experience',{nickname:'Perfil fictício'});
  const patch = await preparePlanningRepair(ctx);
  assert.deepEqual(patch.preview,{titles:1,references:1,water:true});
  await applyPlanningRepair(ctx,patch);
  assert.equal((await ctx.planner.list('goals'))[0].state,'arquivada');
  assert.equal((await ctx.planner.list('goals'))[1].name,'Meta fictícia');
  assert.equal((await ctx.planner.list('goals'))[2].state,'ativa');
  assert.equal((await ctx.planner.list('experience'))[0].waterGoal,2000);
  assert.equal(await preparePlanningRepair(ctx),null);
  await ctx.planner.undoAurora(patch.id);
  assert.equal((await ctx.planner.list('goals'))[0].state,'ativa');
  assert.equal((await ctx.planner.list('experience'))[0].waterGoal,undefined);
});

test('Agenda futura projeta a série sem materializar ou alterar registros',async()=>{
  const {materializeAgenda} = await import('../src/planner/agenda-rules.js');
  const options = {today:'2027-01-03',previewDate:'2027-01-03',enabledModules:['agenda'],
    store:{list:async()=>[]}, planner:{list:async()=>[{
      id:crypto.randomUUID(),name:'Série fictícia',start:'2027-01-03',validFrom:'2027-01-03',time:'17:00',frequency:'semanal',
      weekdays:[0],interval:1,duration:null,zone:'America/Sao_Paulo',
    }],materializeAgenda:()=>assert.fail('Prévia não pode materializar a Agenda.')}};
  const {items} = await materializeAgenda(options,{through:options.today,snapshot:true});
  assert.equal(items.length,1);
  assert.equal(items[0].titulo,'Série fictícia');
});

test('revisão cria somente previsões sem conflito e vincula a rotina ao espaço existente',async()=>{
  const {preparePlanningRepair,applyPlanningRepair} = await import('../src/planner/planning-repair.js');
  const ctx = fixture();
  const packageKey = 'integracao-operacional-2027-consolidada';
  await ctx.planner.save('rituais',{kind:'planejamento-importado',packageKey:'planejamento-mestre-2027',year:2027});
  await ctx.planner.save('rituais',{kind:'planejamento-importado',packageKey,complementOf:'planejamento-mestre-2027',year:2027});
  const child = await ctx.planner.save('dependentes',{name:'Dependente fictício',importPackage:packageKey,importKey:'espaco-filha'});
  await ctx.planner.save('treinos',{name:'Treino fictício existente',status:'realizado',date:'2027-01-04'});
  const patch = await preparePlanningRepair(ctx);
  assert.equal(patch.preview.fitness,3);
  assert.equal(patch.preview.family,1);
  assert.ok(patch.changes.filter(item=>item.kind === 'treinos').every(item=>item.fields.status === 'previsto'));
  await applyPlanningRepair(ctx,patch);
  assert.equal((await ctx.planner.list('familia'))[0].child,'dependentes:' + child.id);
  await ctx.planner.undoAurora(patch.id);
  assert.equal((await ctx.planner.list('treinos')).length,1);
  assert.deepEqual(await ctx.planner.list('familia'),[]);
});

test('programação incremental preserva cadências sem ativar hábitos e insere somente séries ausentes',async()=>{
  const {prepareScheduleRepair} = await import('../src/planner/planning-schedule-repair.js');
  const {ruleDates} = await import('../src/planner/agenda-rules.js');
  const rituals = [{kind:'planejamento-importado',packageKey:'integracao-operacional-2027-consolidada'}];
  const existing = {id:crypto.randomUUID(),name:'Expediente'};
  const habit = {id:crypto.randomUUID(),nome:'Revisar à noite semanalmente',categoria:'Planejamento',periodo:'livre',ativo:false,programacao:[]};
  const conditional = {...habit,id:crypto.randomUUID(),nome:'Caminhar semanalmente quando possível'};
  const ctx = {zone:'America/Sao_Paulo',planner:{canCommitMixed:true,list:async()=>[existing]},
    store:{list:async kind=>kind === 'habitos' ? [habit,conditional] : []}};
  const plan = await prepareScheduleRepair(ctx,rituals);
  assert.deepEqual(plan.preview,{series:2,cadences:1,periods:1});
  assert.equal(plan.legacy[0].before.ativo,false);
  assert.deepEqual(plan.legacy[0].fields,{programacao:[],frequencia:'semanal',periodo:'noite'});
  const study = plan.changes.find(row=>row.fields.planningRepairKey === 'study');
  assert.deepEqual(ruleDates(study.fields,'2027-01-01','2027-01-31'),['2027-01-04','2027-01-05','2027-01-06','2027-01-07','2027-01-08']);
});

test('Agenda oculta prefixo técnico preservando a descrição e as categorias personalizadas',async()=>{
  const {agendaPresentation} = await import('../src/planner/agenda-presentation.js');
  const item = {titulo:'Bloco de trabalho empresarial',categoria:'Planejamento',
    descricao:'Planejamento anual · exemplo-ficticio · Uma descrição útil'};
  assert.equal(agendaPresentation(item).categoria,'Empreendedorismo');
  assert.equal(agendaPresentation(item).descricao,'Uma descrição útil');
  assert.equal(agendaPresentation({...item,categoria:'Minha categoria'}).categoria,'Minha categoria');
  assert.equal(agendaPresentation({...item,descricao:'Minha nota'}).descricao,'Minha nota');
});

test('janeiro reutiliza tarefas existentes, respeita janelas e não inventa prazo',async()=>{
  const {prepareJanuaryIntegration,januaryTasks} = await import('../src/planner/january-integration.js');
  const key = 'integracao-operacional-2027-consolidada';
  const projects = [{id:crypto.randomUUID(),importPackage:'planejamento-mestre-2027',importYear:2027,importKey:'projeto-11'}];
  const existing = {id:crypto.randomUUID(),project:projects[0].id,importPackage:key,importYear:2027,importKey:'tarefa-operacional-1'};
  const ctx = {planner:{list:async kind=>({projects,tasks:[existing]})[kind] ?? []}};
  const rituais = [{kind:'planejamento-importado',packageKey:key,complementOf:'planejamento-mestre-2027'}];
  const plan = await prepareJanuaryIntegration(ctx,rituais);
  assert.equal(plan.preview.linkedSteps,1);
  assert.equal(plan.preview.studyItems,4);
  const changed=plan.changes.find(row=>row.id===existing.id);
  assert.equal(changed.before,existing);
  assert.equal(changed.fields.deadline,undefined);
  assert.equal(januaryTasks([changed.fields],'estudos','2027-01-04').length,1);
  assert.equal(januaryTasks([changed.fields],'estudos','2027-01-31').length,0);
  const conditional=plan.changes.find(row=>row.fields.planningCondition)?.fields;
  assert.ok(conditional);
  assert.equal(januaryTasks([conditional],null,'2027-01-15').length,0);
});

test('skincare preserva a origem e usa o mesmo hábito novo no checklist e nas versões',async()=>{
  const {prepareSkincareRepair} = await import('../src/planner/skincare-repair.js');
  const habit={id:crypto.randomUUID(),nome:'Skincare manhã com protetor e noite',categoria:'Planejamento',ativo:true,
    programacao:[{from:'2027-01-01',mode:'diaria',interval:1,days:[],startsLater:true}]};
  const checklistItem={id:crypto.randomUUID(),kind:'habit',reference:habit.id,list:crypto.randomUUID()};
  const rules=[{kind:'planejamento-importado',packageKey:'integracao-operacional-2027-consolidada'},
    {kind:'rotina-adaptavel',id:crypto.randomUUID(),settings:{activities:{['habit:'+habit.id]:['habitual','completa']}}}];
  const ctx={today:'2026-12-29',enabledModules:['habitos'],store:{list:async()=>[habit]},
    planner:{canCommitMixed:true,list:async kind=>kind==='checklistItems'?[checklistItem]:[]}};
  const patch=await prepareSkincareRepair(ctx,rules);
  assert.equal(patch.legacy[0].id,habit.id);
  assert.deepEqual(patch.legacy[0].fields.programacao,habit.programacao);
  const [morning,night]=patch.legacy.slice(1);
  assert.deepEqual([morning.fields.periodo,night.fields.periodo],['manha','noite']);
  assert.equal(morning.fields.programacao[0].from,'2027-01-01');
  assert.equal(patch.changes.find(row=>row.id===checklistItem.id).fields.archived,true);
  assert.ok(patch.changes.some(row=>row.fields.reference===morning.id));
  assert.deepEqual(patch.changes.find(row=>row.id===rules[1].id).fields.settings.activities['habit:'+night.id],['habitual','completa']);
});

test('indicadores vinculam somente a etapa equivalente e respeitam observações existentes',async()=>{
  const {prepareSourceIndicators} = await import('../src/planner/goal-source-repair.js');
  const {goalProgress} = await import('../src/planner/rules.js');
  const base={importPackage:'planejamento-mestre-2027',importYear:2027,state:'ativa',mode:'manual'};
  const goal={...base,id:crypto.randomUUID(),importKey:'meta-jan-981'};
  const conditional={...base,id:crypto.randomUUID(),importKey:'meta-jan-987'};
  const task={id:crypto.randomUUID(),importPackage:'execucao-janeiro-2027-v4',importYear:2027,importKey:'consultar-consorcio',state:'aberta'};
  const rituals=[{kind:'planejamento-importado',packageKey:base.importPackage,year:2027}];
  const plan=await prepareSourceIndicators({planner:{list:async kind=>({goals:[goal,conditional],tasks:[task],progress:[]})[kind]}},rituals,[]);
  assert.deepEqual(plan.preview,{goalIndicators:1,conditionalGoals:1});
  const goalLinked={...goal,...plan.changes.find(row=>row.id===goal.id).fields};
  assert.equal(goalProgress(goalLinked,{tasks:[task],today:'2027-01-04'}).value,0);
  const done={...task,state:'concluida',completedDay:'2027-01-05'};
  assert.equal(goalProgress(goalLinked,{tasks:[done,done],today:'2027-01-05'}).value,1);
  assert.equal(goalProgress(goalLinked,{tasks:[done],today:'2027-01-04'}).value,0);
  assert.equal(plan.changes.find(row=>row.id===conditional.id).fields.state,'pausada');
});

test('estado diário separa previsão, falta explícita, início e condição',async()=>{
  const {habitDayState} = await import('../src/planner/habit-schedule.js');
  const rule={from:'2027-01-04',startsLater:true,mode:'diaria',interval:1};
  const habit={id:'ficticio',ativo:true,programacao:[rule]};
  const ctx={day:'2027-01-04',today:'2027-01-03',zone:'America/Sao_Paulo'};
  assert.equal(habitDayState(habit,ctx),'previsto');
  assert.equal(habitDayState(habit,{...ctx,day:'2027-01-01'}),'ainda_nao_iniciado');
  assert.equal(habitDayState(habit,{...ctx,today:ctx.day,status:'nao_concluido'}),'nao_concluido');
  assert.equal(habitDayState(habit,{...ctx,today:ctx.day,excluded:['habit:ficticio']}),'dispensado');
  assert.equal(habitDayState({...habit,programacao:[{...rule,waitingEvent:'evento'}]},ctx),'aguardando_condicao');
  assert.equal(habitDayState({...habit,ativo:false,programacao:[]},ctx),'sem_programacao');
});
