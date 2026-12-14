import { desiredReminderDeliveries } from '../../server/reminder-delivery.mjs';
import assert from 'node:assert/strict';
import { saveLife, syncLifeEvent } from '../../src/life/operations.js';
import { celebrateEntry } from '../../src/planner/wellbeing.js';
import { prepareBatch, executeBatch } from '../../src/planner/aurora-executor.js';
import { sealBackup, openBackup } from '../../src/planner/encrypted-backup.js';

export async function verifyGroupFourMonth(first, second, stranger, core, otherStore) {
  const month = '2027-10-';
  const scope = ['pessoal','espiritualidade','social','viagens','compras','desejos','documentos','agenda',
    'financeiro','metas','evolucao','casa','beleza','conquistas','lembretes'];
  const context = (day,planner = first,store = core) => ({planner,store,today:month + day,
    zone:'America/Sao_Paulo',enabledModules:scope});
  const run = async (day,command,approved = false) => executeBatch(first,await prepareBatch(context(day),command),approved);
  const add = (day,kind,fields) => saveLife(context(day),kind,{date:month + day,...fields});

  const note = await add('02','diario',{name:'Outubro fictício · reflexão',type:'reflexao',mood:'neutro',note:'Observação fictícia inicial'});
  await run('05','Editar diario: Outubro fictício · reflexão | note=Observação fictícia corrigida',true);
  await run('05','Celebrar diário no Pote: Outubro fictício · reflexão',true);
  await celebrateEntry(context('05'),note);
  const wins = (await otherStore.list('conquistas')).filter(item => item.id === note.id);
  assert.equal(wins.length,1);
  assert.ok(!JSON.stringify(wins).includes('Observação fictícia'));
  await run('06','Arquivar diario: Outubro fictício · reflexão; Reativar diario: Outubro fictício · reflexão',true)
    .then(() => assert.fail('Dois estados da mesma entrada no mesmo lote devem conflitar'),error => assert.match(error.message,/arquivada|ativa|mudou/));
  await run('07','Arquivar diario: Outubro fictício · reflexão',true);
  await run('08','Reativar diario: Outubro fictício · reflexão',true);
  assert.equal((await second.list('diario')).find(row => row.id === note.id).note,'Observação fictícia corrigida');

  const ritual = await add('08','espiritual',{name:'Outubro fictício · prática',type:'compromisso',time:'08:00',recurring:'semanal',status:'previsto'});
  await syncLifeEvent(context('08'),ritual,'Espiritualidade');
  await first.save('espiritual',{scheduled:true},ritual.id);
  await run('09','Repetir espiritual: Outubro fictício · prática',true);
  const practice = (await second.list('espiritual')).find(row => row.origin === ritual.id);
  assert.equal(practice.date,month + '15');

  const anniversary = await add('12','social',{name:'Outubro fictício · aniversário',type:'aniversario',
    date:'2000-10-17',time:'16:30',status:'previsto'});
  await syncLifeEvent(context('12'),anniversary,'Relacionamentos e vida social');
  await first.save('social',{scheduled:true},anniversary.id);
  await run('13','Reagendar social: Outubro fictício · aniversário | data=' + month + '18',true);
  const movedBirthday = (await second.list('social')).find(row => row.id === anniversary.id);
  assert.equal(movedBirthday.date,'2000-10-17');
  const birthdayAlert = {id:crypto.randomUUID(),source:'social:' + anniversary.id,time:'16:30',frequency:'anual'};
  assert.deepEqual([...desiredReminderDeliveries({reminders:[birthdayAlert],marks:[],events:[],
    dated:new Map([[birthdayAlert.source,movedBirthday]]),zone:context('17').zone,today:month + '17'}).keys()],
    ['lembrete:' + birthdayAlert.id + ':' + month + '18']);


  const trip = await add('18','destinos',{name:'Outubro fictício · viagem',city:'Destino fictício',state:'planejado',budget:300});
  const document = await add('18','documentos',{name:'Outubro fictício · documento',category:'Viagem',related:'destinos:' + trip.id});
  const expiring = await add('18','documentos',{name:'Outubro fictício · validade',person:'Pessoa fictícia',expires:month + '29'});
  await run('18','Lembrar validade do documento: Outubro fictício · validade | 09:00',true);
  const alert = (await second.list('reminders')).find(row => row.source === 'documentos:' + expiring.id);
  const dated = new Map([[alert.source,expiring]]);
  const delivered = () => desiredReminderDeliveries({reminders:[alert],marks:[],events:[],dated,zone:context('28').zone,today:month + '28'});
  assert.deepEqual([...delivered().keys()],['lembrete:' + alert.id + ':' + month + '29']);
  await run('28','Arquivar documentos: Outubro fictício · validade',true);
  dated.set(alert.source,(await second.list('documentos')).find(item => item.id === expiring.id));
  assert.equal(delivered().size,0);
  await add('22','roteiros',{name:'Outubro fictício · trajeto',type:'roteiro',trip:'destinos:' + trip.id,
    status:'previsto',value:75,document:'documentos:' + document.id});
  const budget = await run('22','Consultar destinos: Outubro fictício · viagem');
  assert.ok(budget.reads.some(line => /Previsões.*75,00/.test(line)));
  await run('24','Arquivar documentos: Outubro fictício · documento',true);
  assert.equal((await second.list('roteiros')).find(row => row.trip === 'destinos:' + trip.id).document,'documentos:' + document.id);
  await run('25','Reativar documentos: Outubro fictício · documento',true);

  const wish = await add('23','desejos',{name:'Outubro fictício · compra',state:'planejado',priority:'normal',value:30,due:month + '30'});
  await run('24','Planejar compra de desejo: Outubro fictício · compra; Adicionar desejo às compras: Outubro fictício · compra',true);
  const product = await add('24','produtos',{name:wish.name,quantity:0,minimum:1});
  await run('26','Vincular reposição às compras: Outubro fictício · compra');
  const linkedProduct = (await second.list('produtos')).find(row => row.id === product.id);
  const task = await add('27','tarefasdomesticas',{name:'Outubro fictício · repor produto',type:'reposicao',status:'previsto',
    recurring:'nenhuma',restock:'compras:' + linkedProduct.shoppingId});
  await run('27','Concluir tarefa de casa: Outubro fictício · repor produto');
  assert.equal((await second.list('tarefasdomesticas')).find(row => row.id === task.id).status,'realizado');
  assert.equal((await otherStore.list('compras')).filter(row => row.nome === wish.name && !row.arquivado).length,1);
  await run('29','Concluir compras: Outubro fictício · compra');
  assert.equal((await second.list('desejos')).find(row => row.id === wish.id).state,'adquirido');
  assert.equal((await second.list('movimentacoes')).filter(row => row.origin === wish.id).length,1);

  const area = await first.save('customAreas',{name:'Outubro fictício'});
  const field = await first.save('customFields',{name:'Marcador',type:'number',area:area.id});
  await run('25','Criar área Outubro fictício: Revisar objetivos | Marcador=2 | tipo=meta | alvo=5 | progresso=2',true);
  const item = (await second.list('customEntries')).find(row => row.area === area.id);
  assert.deepEqual([item['field_' + field.id],item.kind,item.target,item.progress],[2,'meta',5,2]);
  await run('26','Arquivar área Outubro fictício: Revisar objetivos',true);
  await run('27','Reativar área Outubro fictício: Revisar objetivos',true);
  assert.equal((await second.list('customEntries')).find(row => row.id === item.id).archived,false);
  await run('28','Renomear área personalizada: Outubro fictício | Outubro fictício revisto',true);
  const lookup = await run('29','Consultar área Outubro fictício revisto: Revisar objetivos');
  assert.match(lookup.reads.join(' '),/Revisar objetivos/);
  assert.equal((await second.list('customEntries')).find(row => row.id === item.id).area,area.id);


  for (const [kind,id] of [['diario',note.id],['documentos',document.id],['desejos',wish.id],['customEntries',item.id]]) {
    assert.ok(!(await stranger.list(kind)).some(row => row.id === id));
  }
  const password = 'Senha fictícia de outubro 2027';
  const encrypted = await sealBackup(JSON.stringify(await first.exportBackup()),password);
  const restored = await openBackup(encrypted,password);
  assert.equal((await second.restoreBackup(restored)).added,0);
  await assert.rejects(stranger.inspectBackup(restored),/desta conta/);
  console.log('Grupo 4: outubro fictício, sete áreas, histórico, duas sessões, backup cifrado e isolamento.');
}
