import { verifyFamilyCycles } from './family-cycle.mjs';
import { verifyHealthCycle } from './health-cycle.mjs';
import assert from 'node:assert/strict';
import { saveLife, syncLifeEvent } from '../../src/life/operations.js';
import { prepareBatch, executeBatch } from '../../src/planner/aurora-executor.js';
import { applyPlan, interpretPlan } from '../../src/planner/aurora-plan.js';
import { sealBackup, openBackup } from '../../src/planner/encrypted-backup.js';

export async function verifyLifeMonth(first, second, stranger, core, otherStore) {
  const month = '2027-07-';
  const modules = ['financeiro','filhos','saude','fitness','beleza','casa','agenda','habitos','compras','documentos','metas'];
  const context = (day, planner = first, store = core) => ({
    planner, store, today:month + day, enabledModules:modules, zone:'America/Sao_Paulo',
  });
  const run = async (day, command, approved = false) => executeBatch(first,await prepareBatch(context(day),command),approved);
  const add = (day,kind,fields) => saveLife(context(day),kind,{date:month + day,...fields});
  const child = await add('01','dependentes',{name:'Cenário mensal · dependente'});
  const document = await add('02','documentos',{name:'Cenário mensal · documento escolar'});
  const school = await add('04','familia',{name:'Cenário mensal · escola',type:'escolar',status:'previsto',recurring:'semanal',
    child:'dependentes:' + child.id,document:'documentos:' + document.id});
  await syncLifeEvent(context('04'),school,'Filhos');
  await first.save('familia',{scheduled:true},school.id);
  await run('04','repetir familia: Cenário mensal · escola | filho=Cenário mensal · dependente',true);
  const [schoolNext] = (await second.list('familia')).filter(row => row.origin === school.id);
  await run('10','reagendar familia: Cenário mensal · escola | filho=Cenário mensal · dependente | ocorrencia=' + schoolNext.date + ' | data=' + month + '12',true);
  assert.equal((await second.list('familia')).find(row => row.id === schoolNext.id).date,month + '12');
  assert.equal((await otherStore.list('agenda')).filter(row => row.id === schoolNext.id).length,1);

  await run('06','Gastei R$ 38,00 com material fictício do mês.');
  const [expense] = (await second.list('movimentacoes')).filter(row => row.date === month + '06' && row.value === 38);
  assert.ok(expense);
  await add('06','familia',{name:'Cenário mensal · material',type:'despesa',status:'realizado',recurring:'nenhuma',
    child:'dependentes:' + child.id,finance:'movimentacoes:' + expense.id});
  const visit = await add('08','atendimentos',{name:'Cenário mensal · check-up',type:'checkup',specialty:'Clínica',
    status:'previsto',time:'09:30'});
  await syncLifeEvent(context('08'),visit,'Saúde');
  await first.save('atendimentos',{scheduled:true},visit.id);
  await run('07','cancelar atendimentos: Cenário mensal · check-up',true);
  assert.equal((await otherStore.list('agenda')).find(row => row.id === visit.id).status,'cancelado');

  await run('11','Bebi 300 ml de água; Comi sopa fictícia às 12:30; Ontem consegui duas vezes, mas tive dificuldade.',true);
  const bowelEntries = (await second.list('intestino')).filter(row => row.day === month + '10' && row.state === 'dificuldade');
  assert.equal(bowelEntries.length,2);
  await run('13','Corrigir intestino: ' + bowelEntries[0].id + ' | normal',true);
  assert.equal((await second.list('intestino')).find(row => row.id === bowelEntries[0].id).state,'normal');
  assert.equal((await second.list('refeicoes')).filter(row => row.date === month + '11').length,1);

  const home = await add('12','tarefasdomesticas',{name:'Cenário mensal · trocar roupa de cama',type:'cama',
    status:'previsto',recurring:'semanal'});
  await run('19','Concluir tarefa de casa: Cenário mensal · trocar roupa de cama');
  assert.equal((await second.list('tarefasdomesticas')).filter(row => row.origin === home.id && row.status === 'realizado').length,1);
  const maintenance = await add('24','tarefasdomesticas',{name:'Cenário mensal · manutenção',type:'manutencao',status:'previsto',recurring:'nenhuma'});
  await syncLifeEvent(context('22'),maintenance,'Organização da casa');
  await first.save('tarefasdomesticas',{scheduled:true},maintenance.id);
  await run('22','reagendar tarefasdomesticas: Cenário mensal · manutenção | data=' + month + '25',true);
  assert.equal((await second.list('tarefasdomesticas')).find(row => row.id === maintenance.id).date,month + '25');
  assert.equal((await otherStore.list('agenda')).filter(row => row.id === maintenance.id && row.inicio.startsWith(month + '25')).length,1);
  const care = await add('14','cuidados',{name:'Cenário mensal · nutrição',type:'nutricao',status:'realizado',recurring:'semanal'});
  await run('15','Adiar etapa capilar: Cenário mensal · nutrição | ' + month + '21 | ' + month + '22',true);
  assert.equal((await second.list('cuidados')).filter(row => row.origin === care.id && row.status === 'previsto').length,1);

  for (const [day,status] of [['20','realizado'],['24','cancelado'],['30','previsto']]) {
    await add(day,'treinos',{name:'Cenário mensal · treino ' + day,modality:'Modalidade fictícia',status});
  }
  const balanceCtx = context('31',second,otherStore);
  const summary = await applyPlan(balanceCtx,interpretPlan('Balanço mensal'));
  assert.match(summary,/1 dia\(s\) com treino realizado/);
  assert.match(summary,/Atividade Física no período anterior: sem registros/);

  for (const [kind,id] of [['dependentes',child.id],['documentos',document.id],['movimentacoes',expense.id],
    ['atendimentos',visit.id],['tarefasdomesticas',home.id],['cuidados',care.id]]) {
    assert.ok(!(await stranger.list(kind)).some(row => row.id === id));
  }
  await verifyHealthCycle(context('30'),second,stranger);
  await verifyFamilyCycles(context('30'),second,stranger,otherStore);
  const password = 'Chave de teste fictícia 2027';
  const backup = await openBackup(await sealBackup(JSON.stringify(await first.exportBackup()),password),password);
  assert.equal((await second.restoreBackup(backup)).added,0);
  await assert.rejects(stranger.inspectBackup(backup),/desta conta/);
  console.log('Mês integrado do Grupo 3: sete áreas, duas sessões, comparação, backup e isolamento.');
}
