import assert from 'node:assert/strict';
import { prepareBatch, executeBatch } from '../../src/planner/aurora-executor.js';
import { applyPlan } from '../../src/planner/aurora-plan.js';
import { sealBackup, openBackup } from '../../src/planner/encrypted-backup.js';
import { palettes, styles } from '../../src/planner/experience.js';

export async function verifyAllGroupsMonth(first,second,stranger,core,otherStore) {
  const month = '2027-10-';
  const modules = ['agenda','habitos','checklists','lembretes','fitness','metas','projetos','conquistas','casa',
    'financeiro','filhos','pessoal','espiritualidade','social','viagens','compras','desejos','documentos'];
  const context = (day,planner = first,store = core) => ({today:month + day,planner,store,zone:'America/Sao_Paulo',enabledModules:modules});
  const run = async (day,command,planner = first,store = core) => executeBatch(planner,await prepareBatch(context(day,planner,store),command),true);
  await run('02','Criar checklist: Consolidação fictícia; Criar meta: Meta fictícia integrada | alvo=10; Criar projeto: Projeto fictício integrado');
  const habit = await core.add('habitos',{nome:'Hábito fictício de consolidação',created_at:month + '02T03:00:00Z'});
  await run('02','Vincular checklist: Consolidação fictícia | hábito | Hábito fictício de consolidação');
  await run('03','Adicionar checklist: Consolidação fictícia | Água; Criar tarefa: Projeto fictício integrado | Revisar semana | prazo=2027-10-09; Lembrete: Revisar semana hoje às 17h');
  await run('03','Marcar série: Encontro fictício integrado | hoje às 14:00 | semanal | 4');
  await run('04','Concluir checklist: Consolidação fictícia; Bebi 250 ml; Progresso meta: Meta fictícia integrada | valor=3; Registrar reflexão: Texto fictício conjunto');
  await run('08','Corrigir hidratação: 250 ml para 400 ml | 2027-10-04',second,otherStore);
  await run('10','Progresso meta: Meta fictícia integrada | valor=8',second,otherStore);
  await run('21','Bebi 200 ml; Gastei doze reais e cinquenta centavos com item fictício da casa; Registrar conquista: Marco fictício integrado | 2027-10-21 | Projeto');
  assert.ok((await second.list('movimentacoes')).some(row => row.name === 'item fictício da casa' && row.value === 12.5));
  const summary = async (day,period) => applyPlan(context(day,second,otherStore),{type:'balanco',period});
  assert.match(await summary('04','diario'),/400 ml registrados/);
  assert.match(await summary('24','semanal'),/200 ml registrados/);
  const monthly = await summary('31','mensal');
  assert.match(monthly,/600 ml registrados/);
  assert.match(monthly,/2 lançamento\(s\) de progresso/);
  assert.ok((await second.list('diario')).some(row => row.note === 'Texto fictício conjunto'));
  assert.ok((await core.list('conquistas')).some(row => row.titulo === 'Marco fictício integrado'));

  assert.ok((await otherStore.list('habitos_registros')).some(row => row.habito_id === habit.id && row.status === 'concluido'));
  const childA = await first.save('dependentes',{name:'Dependente fictício da consolidação A'});
  const childB = await first.save('dependentes',{name:'Dependente fictício da consolidação B'});
  await run('18','Criar familia: Registro fictício consolidado | filho=Dependente fictício da consolidação A | type=desenvolvimento | data=hoje | frequência=nenhuma | situação=realizado');
  const linked = (await second.list('familia')).filter(row => row.name === 'Registro fictício consolidado');
  assert.deepEqual(linked.map(row => row.child),['dependentes:' + childA.id]);
  assert.ok(!(await stranger.list('dependentes')).some(row => [childA.id,childB.id].includes(row.id)));

  const [personal] = await first.list('experience');
  const foreign = await stranger.list('experience');
  const palette = Object.keys(palettes).find(value => value !== personal.palette);
  const style = Object.keys(styles).find(value => value !== personal.style);
  await first.save('experience',{palette,style,enabled:[...new Set([...personal.enabled,'pessoal'])]},personal.id);
  assert.deepEqual((await second.list('experience')).find(row => row.id === personal.id).palette,palette);
  assert.deepEqual(await stranger.list('experience'),foreign);
  await first.save('experience',{palette:personal.palette,style:personal.style,enabled:personal.enabled},personal.id);

  for (const [kind,name] of [['goals','Meta fictícia integrada'],['projects','Projeto fictício integrado'],
    ['destinos','Outubro fictício · viagem'],['desejos','Outubro fictício · compra']]) {
    assert.ok((await second.list(kind)).some(row => row.name === name));
    assert.ok(!(await stranger.list(kind)).some(row => row.name === name));
  }
  const password = 'Senha fictícia de consolidação 2027';
  const payload = await openBackup(await sealBackup(JSON.stringify(await first.exportBackup()),password),password);
  assert.equal((await second.restoreBackup(payload)).added,0);
  await assert.rejects(stranger.inspectBackup(payload),/desta conta/);
  console.log('Consolidação dos quatro grupos: outubro, operações conjuntas, correção retroativa, períodos e personalização em duas sessões.');
}
