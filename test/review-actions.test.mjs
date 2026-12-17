import assert from 'node:assert/strict';
import test from 'node:test';
import {createPlanner} from '../src/planner/store.js';
import {prepareBatch,executeBatch} from '../src/planner/aurora-executor.js';
import {conditionalDeadline} from '../src/planner/deadline-options.js';
import {prepareReviewActions} from '../src/planner/review-actions.js';

function fixture() {
  const map = new Map();
  const planner = createPlanner({getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value)},async()=> 'conta-ficticia',null);
  return {planner,today:'2027-01-08',zone:'America/Sao_Paulo',enabledModules:['evolucao','projetos','agenda']};
}

test('acontecimento externo libera prazo apenas após confirmação explícita da ocorrência',async()=>{
  const ctx = fixture();
  const prepare = text => prepareBatch(ctx,text);
  const run = async text => executeBatch(ctx.planner,await prepare(text));
  await run('Registrar acontecimento: Prova simulada | Fazer a prova | 2027-01-04 | 2027-01-06');
  const [row] = await ctx.planner.list('rituais');
  const deadline = {deadlineKind:'condicional',deadlineTrigger:'external:'+row.id,deadlineOffset:2};
  assert.equal(conditionalDeadline(deadline,[],[row]).waiting,true);
  await assert.rejects(run('Registrar acontecimento: Prova simulada | Fazer a prova'),/já existe/i);
  await assert.rejects(prepare('Confirmar acontecimento: Prova simulada | 2027-01-09'),/até hoje/);
  const plan = await prepare('Confirmar acontecimento: Prova simulada | 2027-01-07');
  await assert.rejects(executeBatch(ctx.planner,plan),/Confirme/);
  await executeBatch(ctx.planner,plan,true);
  assert.equal(conditionalDeadline(deadline,[],await ctx.planner.list('rituais')).date,'2027-01-09');
  assert.match((await run('Quais são os acontecimentos externos?')).reads[0],/Não há/);
});

test('propostas unem tarefa e prioridade existentes no histórico, sem persistir antes de confirmação',async()=>{
  const ctx = fixture();
  const task = await ctx.planner.save('tasks',{name:'Ler roteiro',state:'aberta'});
  const source = 'semana · 2027-01-04';
  const proposal = [{type:'prioridade',name:'Ler roteiro',date:'2027-01-09',dependency:task.id},
    {type:'tarefa',name:'Preparar revisão',date:'2027-01-09'}];
  const plan = await prepareReviewActions(ctx,proposal,source);
  assert.deepEqual(await ctx.planner.list('personalInbox'),[]);
  await assert.rejects(executeBatch(ctx.planner,plan),/Confirme/);
  await executeBatch(ctx.planner,plan,true);
  assert.deepEqual((await ctx.planner.list('rituais'))[0].priorityTasks,[task.id]);
  assert.equal((await ctx.planner.list('personalInbox'))[0].reviewSource,source);
  await assert.rejects(prepareReviewActions(ctx,proposal,source),/já foi escolhida/);
  await ctx.planner.undoAurora(plan.id);
  assert.deepEqual(await ctx.planner.list('personalInbox'),[]);
});

test('propostas revisadas em outra sessão abortam o lote e conflitos de Agenda impedem confirmação',async()=>{
  const ctx = fixture();
  const source = 'mes · 2027-01-01';
  const proposal = [{type:'tarefa',name:'Preparar pauta',date:'2027-01-09'}];
  const plan = await prepareReviewActions(ctx,proposal,source);
  await ctx.planner.save('personalInbox',{name:'Outra captura',date:'2027-01-09'});
  await assert.rejects(executeBatch(ctx.planner,plan,true),/mudou/);
  assert.equal((await ctx.planner.list('personalInbox')).length,1);
  const agendaCtx = {...ctx,planner:{list:kind=>ctx.planner.list(kind),canCommitMixed:true},store:{list:async()=>[
    {inicio:'2027-01-09T17:00:00Z',fim:'2027-01-09T18:00:00Z',status:'agendado'},
  ]}};
  await assert.rejects(prepareReviewActions(agendaCtx,[{type:'agenda',name:'Planejar próximos passos',date:'2027-01-09',time:'14:30',minutes:45}],source),/compromisso/);
});
