import assert from 'node:assert/strict';
import { saveLife, syncLifeEvent } from '../../src/life/operations.js';
import { prepareBatch, executeBatch } from '../../src/planner/aurora-executor.js';

export async function verifyFamilyCycles(ctx,second,stranger,otherStore) {
  const {planner,store} = ctx;
  const child = await saveLife(ctx,'dependentes',{name:'Acompanhamento fictício A'});
  const otherChild = await saveLife(ctx,'dependentes',{name:'Acompanhamento fictício B'});
  const firstDoc = await saveLife(ctx,'documentos',{name:'Documento familiar fictício inicial'});
  const secondDoc = await saveLife(ctx,'documentos',{name:'Documento familiar fictício retificado'});
  const medical = await saveLife(ctx,'atendimentos',{name:'Consulta fictícia para vínculo',date:'2027-07-01',
    type:'consulta',specialty:'Clínica',status:'previsto'});
  const vitamin = await saveLife(ctx,'tratamentos',{name:'Vitamina fictícia para vínculo',date:'2027-07-01',
    type:'suplemento',instruction:'Transcrição fictícia',recurring:'nenhuma'});
  const expense = await saveLife(ctx,'movimentacoes',{name:'Despesa fictícia para vínculo',date:'2027-07-01',
    type:'despesa',value:5,status:'realizado',recurring:'nenhuma'});
  const reserve = await saveLife(ctx,'reservas',{name:'Reserva fictícia para vínculo',type:'reserva'});
  const run = async command => executeBatch(planner,await prepareBatch(ctx,command),true);
  const types = ['escolar','saude','vitamina','despesa','previdencia','desenvolvimento','tarefa','conexao'];
  for (const [index,type] of types.entries()) {
    const data = {name:'Aceitação familiar · ' + type,type,date:'2027-07-01',time:'10:30',status:'previsto',
      recurring:'semanal',document:'documentos:' + firstDoc.id,child:'dependentes:' + child.id};
    if (type === 'saude' || type === 'vitamina') data.health = type === 'saude' ? 'atendimentos:' + medical.id : 'tratamentos:' + vitamin.id;
    if (type === 'despesa' || type === 'previdencia') data.finance = type === 'despesa' ? 'movimentacoes:' + expense.id : 'reservas:' + reserve.id;
    const row = await saveLife(ctx,'familia',data);
    await saveLife(ctx,'familia',{...data,child:'dependentes:' + otherChild.id});
    const scheduled = !['despesa','previdencia'].includes(type);
    if (scheduled) {
      await syncLifeEvent(ctx,row,'Filhos');
      await planner.save('familia',{scheduled:true},row.id);
    }
    const selector = row.name + ' | filho=' + child.name;
    await run('Repetir familia: ' + selector);
    let [occurrence] = (await second.list('familia')).filter(item => item.origin === row.id);
    assert.equal(occurrence.date,'2027-07-08');
    assert.equal(occurrence.document,data.document);
    if (scheduled) {
      const event = (await store.list('agenda')).find(item => item.id === occurrence.id);
      await store.update('agenda',event.id,{fim:new Date(Date.parse(event.inicio) + 45 * 60000).toISOString()});
    }
    await run('Editar familia: ' + selector + ' | ocorrencia=2027-07-08 | document=' + secondDoc.name);
    await run('Reagendar familia: ' + selector + ' | ocorrencia=2027-07-08 | data=2027-07-09');
    await run((index % 2 ? 'Cancelar' : 'Arquivar') + ' familia: ' + selector + ' | ocorrencia=2027-07-09');
    const family = await second.list('familia');
    occurrence = family.find(item => item.id === occurrence.id);
    assert.equal(occurrence.document,'documentos:' + secondDoc.id);
    assert.equal(occurrence.health,data.health ?? '');
    assert.equal(occurrence.finance,data.finance ?? '');
    assert.equal(occurrence.status,index % 2 ? 'cancelado' : 'arquivado');
    assert.equal(family.find(item => item.name === row.name && item.child === 'dependentes:' + otherChild.id).status,'previsto');
    assert.ok(!(await stranger.list('familia')).some(item => item.id === occurrence.id));
    if (scheduled) {
      const event = (await otherStore.list('agenda')).filter(item => item.id === occurrence.id);
      assert.equal(event.length,1);
      assert.equal(event[0].status,'cancelado');
      assert.match(event[0].inicio,/^2027-07-09/);
      assert.equal(Date.parse(event[0].fim) - Date.parse(event[0].inicio),45 * 60000);
    }
  }
  console.log('Oito modalidades familiares: recorrência, vínculos, edição, reagendamento, cancelamento, arquivo e isolamento.');
}
