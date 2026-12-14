import assert from 'node:assert/strict';
import { desiredReminderDeliveries } from '../../server/reminder-delivery.mjs';
import { saveLife, syncLifeEvent } from '../../src/life/operations.js';
import { executeBatch, prepareBatch } from '../../src/planner/aurora-executor.js';

export async function verifyHealthCycle(ctx,second,stranger) {
  const {planner} = ctx;
  const save = (kind,fields) => saveLife(ctx,kind,fields);
  const run = async command => executeBatch(planner,await prepareBatch(ctx,command),true);
  const document = await save('documentos',{name:'Laudo ginecológico fictício',date:'2027-07-07',category:'Saúde'});
  const expense = await save('movimentacoes',{name:'Consulta ginecológica fictícia · despesa',date:'2027-07-07',value:90,
    type:'despesa',status:'realizado',recurring:'nenhuma'});
  const consult = await save('atendimentos',{name:'Consulta ginecológica fictícia',date:'2027-07-07',type:'ginecologia',
    specialty:'Ginecologia',status:'realizado',expense:'movimentacoes:' + expense.id,document:'documentos:' + document.id});
  const exam = await save('atendimentos',{name:'Exame ginecológico fictício',date:'2027-07-09',type:'exame',
    specialty:'Ginecologia',status:'realizado',result:'Resultado fictício registrado',document:'documentos:' + document.id});
  await run('Criar sintomas: Ciclo fictício observado | tipo=ciclo | data=2027-07-04 | end=2027-07-08');
  await run('Criar sintomas: Desconforto fictício observado | tipo=sintoma | data=2027-07-05 | intensity=3');
  await run('Editar sintomas: Ciclo fictício observado | end=2027-07-09');
  const followUp = await save('atendimentos',{name:'Retorno ginecológico fictício',date:'2027-07-29',type:'retorno',
    specialty:'Ginecologia',time:'13:10',status:'previsto'});
  await syncLifeEvent(ctx,followUp,'Saúde');
  await planner.save('atendimentos',{scheduled:true},followUp.id);
  const reminder = await planner.save('reminders',{name:'Lembrete privado fictício',date:'2027-07-29',time:'13:10',
    frequency:'nenhuma',source:'atendimentos:' + followUp.id});
  await run('Reagendar atendimentos: Retorno ginecológico fictício | data=2027-07-31');
  const read = async () => {
    const source = (await second.list('atendimentos')).find(row => row.id === followUp.id);
    return desiredReminderDeliveries({reminders:[reminder],marks:[],events:[],medical:new Map([[reminder.source,source]]),
      today:'2027-07-30',zone:ctx.zone});
  };
  assert.deepEqual([...await read()].map(([key]) => key),['lembrete:' + reminder.id + ':2027-07-31']);
  await run('Concluir atendimentos: Retorno ginecológico fictício');
  assert.equal((await read()).size,0);
  assert.equal((await second.list('atendimentos')).find(row => row.id === consult.id).expense,'movimentacoes:' + expense.id);
  assert.equal((await second.list('atendimentos')).find(row => row.id === exam.id).document,'documentos:' + document.id);
  const cycle = (await second.list('sintomas')).find(row => row.name === 'Ciclo fictício observado');
  assert.equal(cycle.end,'2027-07-09');
  assert.ok((await second.list('auroraHistory')).some(row => row.target === cycle.id && row.previous?.end === '2027-07-08'));
  assert.ok(!(await stranger.list('sintomas')).some(row => row.name === 'Ciclo fictício observado'));
}
