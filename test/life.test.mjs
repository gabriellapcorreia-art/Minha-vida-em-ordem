import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanner } from '../src/planner/store.js';
import { advanceMonth, expensePlan, lifeFields, periodDate, saveLife } from '../src/life/operations.js';
import { cashProjection } from '../src/life/views.js';
import { syncTaskEvent } from '../src/planner/task-agenda.js';
import { executeCommand } from '../src/modules/aurora.js';

function store() {
  const data = new Map();
  return createPlanner({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }, async () => 'conta-A', null);
}

test('previsão soma parcelas e recorrências em centavos sem incluir total da fatura', () => {
  assert.deepEqual(expensePlan(1000, 3), [334, 333, 333]);
  assert.equal(advanceMonth('2027-01-31', 1), '2027-02-28');
  assert.equal(periodDate('2027-01-31', 'semanal'), '2027-02-07');
  const rows = {
    movements: [{ type: 'receita', value: 20, date: '2027-02-01', status: 'realizado' },
      { type: 'despesa', value: 10, date: '2027-02-03', status: 'previsto', invoice: 'faturas:1' }],
    obligations: [{ type: 'divida', value: 10, due: '2027-01-31', parts: 3, status: 'previsto' }],
    bills: [{ value: 5, due: '2027-01-31', recurring: 'mensal', status: 'realizado' }],
  };
  assert.deepEqual(cashProjection(rows, '2027-02'), { actual: 2000, expected: -1833, total: 167 });
});

test('referências privadas e faturas são validadas pela mesma operação da interface', async () => {
  const planner = store();
  const ctx = { planner };
  const card = await saveLife(ctx, 'cartoes', { name: 'Fictício' });
  const invoice = { name: 'Fatura fictícia', card: 'cartoes:' + card.id, month: '2027-01', status: 'previsto' };
  await saveLife(ctx, 'faturas', invoice);
  await assert.rejects(saveLife(ctx, 'faturas', invoice), /Já existe/);
  await assert.rejects(saveLife(ctx, 'faturas', { ...invoice, card: 'cartoes:outra-conta' }), /Vínculo/);
  await assert.rejects(lifeFields('documentos', { name: 'Indevido', reference: 'javascript:alert(1)' }), /HTTP/);
});

test('ocorrências são únicas e Aurora usa a operação tipada de hidratação', async () => {
  const planner = store();
  const ctx = { planner, today: '2027-01-02', enabledModules: ['fitness'] };
  assert.equal(await executeCommand(ctx, 'registrar hidratação 250 ml'), 'Hidratação registrada.');
  assert.equal((await planner.list('hidratacao'))[0].volume, 250);
  const fields = { name: 'Limpeza fictícia', type: 'limpeza', date: '2027-01-03', recurring: 'diaria', status: 'previsto' };
  await saveLife(ctx, 'tarefasdomesticas', fields, undefined, { origin: 'A' });
  await assert.rejects(saveLife(ctx, 'tarefasdomesticas', fields, undefined, { origin: 'A' }), /ocorrência já/);
});

test('remover o prazo ou cancelar a tarefa preserva a agenda sem duplicar', async () => {
  const events = new Map();
  const db = { list: async () => [...events.values()], add: async (_kind, row) => events.set(row.id, row),
    update: async (_kind, id, fields) => events.set(id, { ...events.get(id), ...fields }) };
  const task = { id: 'tarefa', name: 'Tarefa fictícia', deadline: '2027-01-10', state: 'aberta' };
  await syncTaskEvent(db, task, { name: 'Fictício' }, 'America/Sao_Paulo');
  await syncTaskEvent(db, { ...task, state: 'concluida' }, { name: 'Fictício' }, 'America/Sao_Paulo');
  assert.equal(events.get(task.id).status, 'concluido');
  await syncTaskEvent(db, { ...task, deadline: '' }, { name: 'Fictício' }, 'America/Sao_Paulo');
  assert.equal(events.size, 1);
  assert.equal(events.get(task.id).status, 'cancelado');
});

test('caixa e fatura separam compra parcelada, estorno e pagamento sem dupla contagem', async () => {
  const { availableCash, invoiceBreakdown, cashProjection } = await import('../src/life/finance.js');
  const invoice = {id:'i',card:'cartoes:c',month:'2027-02',due:'2027-02-15'};
  const data = { invoices:[invoice], cards:[{id:'c',name:'Cartão fictício',dueDay:15}], bills:[], obligations:[],
    banks:[{id:'b',date:'2027-01-31',value:500}],
    movements:[
      {invoice:'faturas:i',type:'despesa',invoiceRole:'compra',date:'2027-02-02',value:300,installments:3,status:'realizado'},
      {invoice:'faturas:i',type:'receita',invoiceRole:'estorno',date:'2027-02-05',value:20,status:'realizado'},
      {invoice:'faturas:i',type:'despesa',invoiceRole:'pagamento',date:'2027-02-15',value:80,status:'realizado',bank:'saldos:b'},
      {type:'receita',date:'2027-02-09',value:50,status:'previsto',bank:'saldos:b'},
      {type:'receita',date:'2027-02-11',value:1000,status:'realizado',scope:'empresarial'},
    ],
  };
  assert.deepEqual(invoiceBreakdown(invoice,data.movements,data.cards,data.invoices),
    {purchases:10000,credits:2000,paid:8000,plannedPayments:0,remaining:0,credit:0,due:'2027-02-15'});
  assert.deepEqual(cashProjection(data,'2027-02'),{actual:-8000,expected:5000,total:-3000});
  assert.deepEqual(cashProjection(data,'2027-03'),{actual:0,expected:-10000,total:-10000});
  assert.deepEqual(cashProjection(data,'2027-04'),{actual:0,expected:-10000,total:-10000});
  assert.equal(cashProjection(data,'2027-02','empresarial').actual,100000);
  assert.deepEqual(availableCash(data,'2027-02-20','pessoal'),{amount:42000,accounts:1,unlinked:0});
});

test('Aurora registra compra no ciclo do cartão, reaproveita a fatura e separa receita efetiva', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  const ctx = {planner,today:'2027-01-27',enabledModules:['financeiro']};
  await planner.save('cartoes',{name:'Cartão fictício',scope:'empresarial',closing:25,dueDay:5});
  const buying = 'registrar compra no cartão: Material fictício | Cartão fictício | 300,00 | 2027-01-26 | 3';
  await assert.rejects(executeBatch(planner,await prepareBatch(ctx,buying)),/Confirme/);
  assert.equal((await planner.list('faturas')).length,0);
  const combined = await prepareBatch(ctx,buying + '; registrar compra no cartão: Livro fictício | Cartão fictício | 60 | 2027-01-27');
  await executeBatch(planner,combined,true);
  const invoices = await planner.list('faturas');
  assert.equal(invoices.length,1);
  assert.deepEqual([invoices[0].month,invoices[0].due,invoices[0].scope],['2027-03','2027-03-05','empresarial']);
  const entries = await planner.list('movimentacoes');
  assert.ok(entries.every(row => row.invoice === 'faturas:' + invoices[0].id && row.scope === 'empresarial'));
  await executeBatch(planner,await prepareBatch(ctx,'Recebi R$ 42,50 de uma venda fictícia.'),true);
  assert.equal((await planner.list('movimentacoes')).find(row => row.type === 'receita').value,42.5);
});

test('conciliação parcial conta o depósito efetivo e apenas o saldo restante do recebível', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  const ctx = {planner,today:'2027-02-18',enabledModules:['financeiro']};
  const bank = await planner.save('saldos',{name:'Conta fictícia',value:400,date:'2027-01-31',scope:'pessoal'});
  const debt = await planner.save('obrigacoes',{name:'Recebível fictício',type:'receber',scope:'pessoal',value:100,
    due:'2027-02-15',status:'previsto'});
  const run = async (command,approved) => executeBatch(planner,await prepareBatch(ctx,command),approved);
  await run('conciliar obrigação: Recebível fictício | 1 | 40 | 2027-02-16 | Conta fictícia',true);
  const [movement] = await planner.list('movimentacoes');
  assert.equal(movement.obligation,'obrigacoes:' + debt.id);
  assert.equal(movement.bank,'saldos:' + bank.id);
  assert.match((await run('Quanto preciso receber de outras pessoas neste mês?')).reads.join(' '),/60,00/);
  assert.match((await run('Quanto dinheiro realmente tenho disponível?')).reads.join(' '),/440,00/);
  assert.deepEqual(cashProjection({movements:[movement],bills:[],obligations:[debt]},'2027-02'),
    {actual:4000,expected:6000,total:10000});
  await assert.rejects(run('conciliar obrigação: Recebível fictício | 1 | 61 | 2027-02-17 | Conta fictícia',true),/excede/);
  assert.equal((await planner.list('movimentacoes')).length,1);
});

test('orçamento por categoria separa compromisso do cartão e não soma o pagamento', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  const ctx = {planner,today:'2027-02-18',enabledModules:['financeiro']};
  await planner.save('cartoes',{id:'ignored',name:'Cartão fictício',scope:'pessoal',closing:7,dueDay:15});
  const [card] = await planner.list('cartoes');
  const invoice = await planner.save('faturas',{name:'Fatura fictícia',scope:'pessoal',card:'cartoes:' + card.id,month:'2027-02',due:'2027-02-15'});
  await planner.save('movimentacoes',{name:'Compra A',type:'despesa',invoiceRole:'compra',invoice:'faturas:' + invoice.id,
    category:'Alimentação',date:'2027-02-02',value:90,status:'realizado'});
  await planner.save('movimentacoes',{name:'Pagamento A',type:'despesa',invoiceRole:'pagamento',invoice:'faturas:' + invoice.id,
    category:'Alimentação',date:'2027-02-15',value:90,status:'realizado'});
  const run = async (command,approved) => executeBatch(planner,await prepareBatch(ctx,command),approved);
  await run('definir orçamento de categoria: Alimentação | 75 | 2027-02',true);
  assert.match((await run('Como está meu orçamento de alimentação?')).reads[0],/75,00.*90,00.*acima do limite.*15,00/);
  assert.match((await run('Como está meu orçamento de alimentação empresarial?')).reads[0],/Sem orçamento/);
  await run('definir orçamento de categoria: Alimentação | 100 | 2027-02',true);
  assert.equal((await planner.list('orcamentos')).length,1);
});

test('renegociação preserva pagamento efetivo e move só a previsão ao novo acordo', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  const ctx = {planner,today:'2027-02-18',enabledModules:['financeiro']};
  const bank = await planner.save('saldos',{name:'Conta fictícia',value:600,date:'2027-01-31',scope:'pessoal'});
  const old = await planner.save('obrigacoes',{name:'Dívida fictícia',type:'divida',scope:'pessoal',value:100,
    due:'2027-02-15',status:'previsto'});
  const run = async (command,approved) => executeBatch(planner,await prepareBatch(ctx,command),approved);
  await run('conciliar obrigação: Dívida fictícia | 1 | 40 | 2027-02-16 | Conta fictícia',true);
  const refinance = 'renegociar dívida: Dívida fictícia | 65 | 2027-03-12 | 2 | Acordo fictício';
  await assert.rejects(run(refinance),/Confirme/);
  await run(refinance,true);
  const obligations = await planner.list('obrigacoes');
  const movements = await planner.list('movimentacoes');
  assert.deepEqual(movements.map(row => [row.bank,row.obligation,row.value]),[['saldos:' + bank.id,'obrigacoes:' + old.id,40]]);
  assert.equal(obligations[0].renegotiatedTo,obligations[1].id);
  assert.deepEqual(cashProjection({movements,bills:[],obligations},'2027-02'),{actual:-4000,expected:0,total:-4000});
  assert.equal(cashProjection({movements,bills:[],obligations},'2027-03').expected,-3250);
});

test('transferência interna preserva o total, respeita a data-base de cada conta e rejeita duplicidade', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const {availableCash} = await import('../src/life/finance.js');
  const planner = store();
  const ctx = {planner,today:'2027-02-20',enabledModules:['financeiro']};
  const banks = [];
  banks.push(await planner.save('saldos',{name:'Conta A',scope:'pessoal',value:500,date:'2027-01-31'}));
  banks.push(await planner.save('saldos',{name:'Conta B',scope:'pessoal',value:100,date:'2027-01-31'}));
  await planner.save('saldos',{name:'Empresa',scope:'empresarial',value:50,date:'2027-01-31'});
  const run = async (command,approved) => executeBatch(planner,await prepareBatch(ctx,command),approved);
  const command = 'registrar transferência: Conta A | Conta B | 60 | 2027-02-10';
  await assert.rejects(run(command),/Confirme/);
  await run(command,true);
  await assert.rejects(run(command,true),/igual/);
  await assert.rejects(run('registrar transferência: Conta A | Empresa | 20 | 2027-02-10',true),/mesma esfera/);
  const data = {banks,transfers:await planner.list('transferencias'),invoices:[],movements:[],bills:[],obligations:[]};
  assert.equal(availableCash(data,ctx.today,'pessoal').amount,60000);
  assert.equal(availableCash({...data,banks:[banks[0],{...banks[1],date:'2027-02-11',value:160}]},ctx.today,'pessoal').amount,60000);
  assert.deepEqual(cashProjection(data,'2027-02'),{actual:0,expected:0,total:0});
});

test('crédito excedente permanece no cartão e é consumido nas competências seguintes', async () => {
  const {cashProjection,invoiceBreakdown} = await import('../src/life/finance.js');
  const first = {id:'i',card:'cartoes:c',month:'2027-02',due:'2027-02-15'};
  const last = {id:'j',card:first.card,month:'2027-04',due:'2027-04-15'};
  const movements = [
    {invoice:'faturas:i',type:'despesa',invoiceRole:'compra',value:300,installments:3,date:'2027-02-01',status:'realizado'},
    {invoice:'faturas:i',type:'despesa',invoiceRole:'pagamento',value:240,date:'2027-02-15',status:'realizado'},
  ];
  const data = {movements,invoices:[first,last],cards:[{id:'c',dueDay:15}],bills:[],obligations:[]};
  assert.equal(cashProjection(data,'2027-02').actual,-24000);
  assert.equal(cashProjection(data,'2027-03').expected,0);
  assert.equal(cashProjection(data,'2027-04').expected,-6000);
  assert.equal(invoiceBreakdown(last,movements,data.cards,data.invoices).appliedCredit,4000);
});

test('pausa, retomada e reajuste alteram projeções de assinatura sem reescrever o pagamento anterior', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  const ctx = {planner,today:'2027-02-15',enabledModules:['financeiro']};
  const bill = await planner.save('contas',{name:'Assinatura fictícia',type:'assinatura',value:25,due:'2027-01-31',status:'realizado',recurring:'mensal'});
  const run = async (command,approved) => executeBatch(planner,await prepareBatch(ctx,command),approved);
  await assert.rejects(run('pausar conta recorrente: Assinatura fictícia | 2027-02-20'),/Confirme/);
  await run('pausar conta recorrente: Assinatura fictícia | 2027-02-20; retomar conta recorrente: Assinatura fictícia | 2027-03-01; reajustar conta recorrente: Assinatura fictícia | 2027-03-15 | 30',true);
  const data = {movements:[],bills:[bill],obligations:[],billAdjustments:await planner.list('ajustescontas')};
  assert.equal(cashProjection(data,'2027-01').actual,-2500);
  assert.equal(cashProjection(data,'2027-02').expected,0);
  assert.equal(cashProjection(data,'2027-03').expected,-3000);
  await planner.save('contas',{name:'Assinatura futura',type:'assinatura',value:30,due:'2027-04-10',status:'previsto',recurring:'mensal'});
  await run('pausar conta recorrente: Assinatura futura | 2027-04-01',true);
  assert.equal((await planner.list('ajustescontas')).length,4);
});

test('extrato local classifica divergências e concilia sem duplicar movimentos', async () => {
  const {parseStatement,validateStatement,statementStatus} = await import('../src/life/statements.js');
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  const account = await planner.save('saldos',{name:'Conta fictícia'});
  const bank = 'saldos:' + account.id;
  const [row,different] = parseStatement('data;descricao;valor;id\n2027-02-10;Compra fictícia;-10,50;abc\n2027-02-12;Compra fictícia;-11;def',bank);
  const movement = await planner.save('movimentacoes',{name:'Compra fictícia',type:'despesa',status:'realizado',bank,date:row.date,value:10.5});
  const saved = await planner.save('extratos',row,undefined,validateStatement);
  assert.equal(statementStatus(saved,[movement],[saved]),'Lançamento existente');
  assert.equal(statementStatus(different,[movement],[saved]),'Divergência de data ou valor');
  assert.equal(statementStatus(saved,[movement,{...movement,id:'outro'}],[saved]),'Possível duplicidade');
  await assert.rejects(planner.save('extratos',row,undefined,validateStatement),/já importado/);
  const ctx = {planner,today:'2027-02-12',enabledModules:['financeiro']};
  const plan = await prepareBatch(ctx,'conciliar linha do extrato: abc | Compra fictícia');
  await assert.rejects(executeBatch(planner,plan),/Confirme/);
  await executeBatch(planner,plan,true);
  assert.equal((await planner.list('extratos'))[0].movement,movement.id);
  assert.equal((await planner.list('movimentacoes')).length,1);
});

test('estorno repartido e encargos preservam a compra original e o caixa após pagamento', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const {invoiceBreakdown} = await import('../src/life/finance.js');
  const planner = store();
  const ctx = {planner,today:'2027-02-20',enabledModules:['financeiro']};
  const card = await planner.save('cartoes',{name:'Cartão fictício',closing:12,dueDay:20});
  const cardRef = 'cartoes:' + card.id;
  const first = await planner.save('faturas',{name:'Fatura A',card:cardRef,month:'2027-02'});
  const second = await planner.save('faturas',{name:'Fatura B',card:cardRef,month:'2027-03'});
  const buy = await planner.save('movimentacoes',{name:'Compra para terceiro',invoice:'faturas:' + first.id,type:'despesa',value:100,
    installments:2,invoiceRole:'compra',date:'2027-02-01',status:'realizado'});
  const run = async (command,approved) => executeBatch(planner,await prepareBatch(ctx,command),approved);
  await run('estornar compra: Compra para terceiro | Fatura A | 30 | 2027-02-14 | 1; estornar compra: Compra para terceiro | Fatura B | 45 | 2027-02-14 | 2',true);
  await assert.rejects(run('estornar compra: Compra para terceiro | Fatura B | 6 | 2027-02-15 | 2',true),/saldo disponível/);
  await run('registrar encargo: Fatura A | juros | 3 | 2027-02-14',true);
  await run('registrar devolução a receber: Compra para terceiro | Pessoa fictícia | 25 | 2027-02-21',true);
  const movements = await planner.list('movimentacoes');
  assert.ok(movements.filter(row => row.invoiceRole === 'estorno').every(row => row.originalPurchase === 'movimentacoes:' + buy.id));
  assert.equal((await planner.list('obrigacoes'))[0].purchase,'movimentacoes:' + buy.id);
  const a = invoiceBreakdown(first,movements,[card],[first,second]);
  const b = invoiceBreakdown(second,movements,[card],[first,second]);
  assert.deepEqual([a.purchases,a.fees,a.remaining,b.remaining],[5000,300,2300,500]);
  assert.match((await run('consultar encargos da fatura: Fatura A')).reads[0],/juros.*3,00/);
});

test('tarifa bancária efetiva fica discriminada no saldo da esfera da conta', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  await planner.save('saldos',{name:'Conta da empresa',scope:'empresarial',value:100,date:'2027-02-01'});
  const ctx = {planner,today:'2027-02-20',enabledModules:['financeiro']};
  const plan = await prepareBatch(ctx,'registrar encargo bancário: Pacote fictício | Conta da empresa | tarifa | 8 | 2027-02-19');
  await assert.rejects(executeBatch(planner,plan),/Confirme/);
  await executeBatch(planner,plan,true);
  const [row] = await planner.list('movimentacoes');
  assert.deepEqual([row.scope,row.type,row.chargeType],['empresarial','despesa','tarifa']);
  const balance = await executeBatch(planner,await prepareBatch(ctx,'Quanto dinheiro realmente tenho disponível empresarial?'));
  assert.match(balance.reads[0],/92,00/);
});

test('Saúde Intestinal diferencia ausência, lacuna, múltiplas ocorrências e correções retroativas', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const {bowelSummary} = await import('../src/life/bowel.js');
  const planner = store();
  const ctx = {planner,today:'2027-02-20',enabledModules:['saude']};
  const run = async (command,approved) => executeBatch(planner,await prepareBatch(ctx,command),approved);
  await run('Ontem consegui duas vezes, mas tive dificuldade.',true);
  await run('Hoje não consegui evacuar.',true);
  await assert.rejects(run('Aurora, fiz cocô hoje!',true),/incompatível/);
  await assert.rejects(run('Ontem consegui duas vezes, mas tive dificuldade.',true),/correspondente/);
  const rows = await planner.list('intestino');
  assert.deepEqual(bowelSummary(rows,'2027-02-18','2027-02-20').days.map(row => [row.state,row.count]),
    [['neutro',0],['dificuldade',2],['ausencia',0]]);
  const read = await run('Corrige o registro de ontem.');
  assert.match(read.reads[0],new RegExp(rows[0].id));
  assert.match(read.reads[0],new RegExp(rows[1].id));
  await assert.rejects(run('corrigir intestino: ' + rows[0].id + ' | normal'),/Confirme/);
  await run('corrigir intestino: ' + rows[0].id + ' | normal',true);
  assert.match((await run('Como está meu intestino neste mês?')).reads[0],/2 ocorrência/);
  assert.match((await run('Quantos dias estou sem evacuar?')).reads[0],/^1 dia/);
  await assert.rejects(prepareBatch({...ctx,enabledModules:[]},'Aurora, fiz cocô hoje!'),/Ative Saúde/);
});

test('restauração cifrada preserva os registros intestinais no mesmo titular', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const {sealBackup,openBackup} = await import('../src/planner/encrypted-backup.js');
  const planner = store();
  const ctx = {planner,today:'2027-02-20',enabledModules:['saude']};
  await executeBatch(planner,await prepareBatch(ctx,'Ontem consegui duas vezes, mas tive dificuldade.'),true);
  const backup = JSON.stringify(await planner.exportBackup());
  const encrypted = await sealBackup(backup,'senha fictícia para backup');
  assert.ok(!encrypted.includes('dificuldade'));
  const restored = store();
  const plain = await openBackup(encrypted,'senha fictícia para backup');
  assert.equal((await restored.restoreBackup(plain)).added,3);
  assert.deepEqual(await restored.list('intestino'),await planner.list('intestino'));
  assert.equal((await restored.restoreBackup(plain)).added,0);
});

test('recorrência familiar mantém a âncora de fim de mês e impede repetir a mesma ocorrência', async () => {
  const {familyOccurrencePlan} = await import('../src/life/operations.js');
  const planner = store();
  const ctx = {planner,today:'2027-01-31',zone:'UTC',enabledModules:['filhos']};
  const first = await planner.save('familia',{name:'Escola fictícia',date:'2027-01-31',type:'escolar',
    recurring:'mensal',status:'previsto'});
  const feb = await familyOccurrencePlan(ctx,first);
  await planner.commitAurora(crypto.randomUUID(),feb.changes);
  await assert.rejects(planner.commitAurora(crypto.randomUUID(),feb.changes),/já está registrada|mudou/);
  const febRow = (await planner.list('familia')).find(row => row.origin === first.id);
  const march = await familyOccurrencePlan(ctx,febRow);
  assert.equal(feb.date,'2027-02-28');
  assert.equal(march.date,'2027-03-31');
});

test('utilização é vinculada ao tratamento existente e não modifica a orientação registrada', async () => {
  const planner = store();
  const ctx = {planner,today:'2027-02-20'};
  const medicine = await planner.save('tratamentos',{name:'Suplemento fictício',type:'suplemento',date:'2027-02-10',recurring:'nenhuma',instruction:'Orientação fictícia'});
  const data = {name:'Uso fictício',treatment:'tratamentos:' + medicine.id,date:'2027-02-20',time:'08:00',outcome:'utilizado'};
  await saveLife(ctx,'utilizacoes',data);
  await assert.rejects(saveLife(ctx,'utilizacoes',data),/Já existe/);
  await assert.rejects(saveLife(ctx,'utilizacoes',{...data,date:'2027-02-01'}),/já registrado/);
  assert.equal((await planner.list('tratamentos'))[0].instruction,'Orientação fictícia');
});

test('cronograma mostra dias alternados sem inventar execução e preserva exceções', async () => {
  const {routineToday,nextRoutine} = await import('../src/life/recurrence.js');
  const row = {id:'lavagem',name:'Lavagem fictícia',date:'2027-02-01',intervalDays:2,type:'lavagem',status:'previsto'};
  assert.deepEqual(routineToday([row],'2027-02-02'),[]);
  assert.equal(nextRoutine(row,'2027-02-01'),'2027-02-03');
  assert.equal(routineToday([row],'2027-02-03')[0].status,'previsto');
  assert.deepEqual(routineToday([row,{...row,id:'excecao',origin:row.id,date:'2027-02-03',status:'cancelado'}],'2027-02-03'),[]);
});

test('comparação de treino distingue falta de dados de cancelamento', async () => {
  const {fitnessReport,fitnessSummary} = await import('../src/life/fitness-summary.js');
  const rows = [{date:'2027-02-01',status:'realizado'},{date:'2027-02-01',status:'previsto'},{date:'2027-02-02',status:'cancelado'}];
  const summary = fitnessSummary(rows,'2027-02-03','semana');
  assert.deepEqual(summary.current,{planned:1,done:1,cancelled:1,missing:1,count:3});
  assert.match(fitnessReport(summary)[1],/sem registros para comparação/);
});

test('consulta capilar por data separa execução de previsão e audita ajustes de cronograma', async () => {
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  const ctx = { planner, enabledModules:['beleza'], today:'2027-01-02' };
  const routine = await saveLife(ctx,'cuidados',{name:'Lavagem fictícia',type:'lavagem',date:'2027-01-01',status:'realizado',recurring:'nenhuma',intervalDays:'2'});
  const query = async command => (await executeBatch(planner,await prepareBatch(ctx,command))).reads.join(' ');
  assert.match(await query('Qual a etapa capilar de ontem?'),/Lavagem fictícia \(realizado\)/);
  assert.match(await query('Qual a etapa capilar de amanhã?'),/Lavagem fictícia \(previsto\)/);
  assert.match(await query('Qual a etapa capilar de 2027-01-02?'),/Dia sem lavagem/);
  await assert.rejects(prepareBatch(ctx,'Qual a etapa capilar de 2027-02-30?'),/data válida/);
  const proposal = await prepareBatch(ctx,'Ajustar etapa capilar: Lavagem fictícia | 2027-01-05 | nutrição');
  await assert.rejects(executeBatch(planner,proposal),/Confirme/);
  await executeBatch(planner,proposal,true);
  assert.match(await query('Qual a etapa capilar de 2027-01-05?'),/Capilar · nutricao \(previsto\)/);
  assert.match(await query('Qual a etapa capilar de 2027-01-07?'),/Lavagem fictícia \(previsto\)/);
  await assert.rejects(prepareBatch(ctx,'Adiar etapa capilar: Lavagem fictícia | 2027-01-07 | 2027-01-09'),/data de destino/);
  const delay = await prepareBatch(ctx,'Adiar etapa capilar: Lavagem fictícia | 2027-01-07 | 2027-01-08');
  await assert.rejects(executeBatch(planner,delay),/Confirme/);
  await executeBatch(planner,delay,true);
  assert.match(await query('Qual a etapa capilar de 2027-01-07?'),/Dia sem lavagem/);
  assert.match(await query('Qual a etapa capilar de 2027-01-08?'),/Lavagem fictícia \(previsto\)/);
  assert.match(await query('Qual a etapa capilar de 2027-01-09?'),/Lavagem fictícia \(previsto\)/);


  await saveLife(ctx,'cuidados',{...routine,intervalDays:3},routine.id,{},routine);
  assert.match(await query('Qual a etapa capilar de amanhã?'),/Dia sem lavagem/);
  assert.deepEqual((await planner.list('auroraHistory')).find(row => row.target === routine.id).previous,
    {type:'lavagem',date:'2027-01-01',status:'realizado',recurring:'nenhuma',intervalDays:2});
});

test('corrigir omissão preserva orientação registrada e histórico privado', async () => {
  const planner = store();
  const ctx = {planner,today:'2027-01-03'};
  const original = await saveLife(ctx,'tratamentos',{name:'Suplemento fictício',type:'suplemento',date:'2027-01-01',recurring:'nenhuma',instruction:'Orientação fictícia'});
  const entry = await saveLife(ctx,'utilizacoes',{name:'Registro fictício',treatment:'tratamentos:' + original.id,date:'2027-01-02',outcome:'omitido'});
  await saveLife(ctx,'utilizacoes',{...entry,outcome:'utilizado'},entry.id,{},entry);
  assert.equal((await planner.list('utilizacoes'))[0].outcome,'utilizado');
  assert.equal((await planner.list('tratamentos'))[0].instruction,'Orientação fictícia');
  assert.equal((await planner.list('auroraHistory')).find(row => row.target === entry.id).previous.outcome,'omitido');
  const snapshot = await planner.exportBackup();
  const reopened = store();
  await reopened.restoreBackup(JSON.stringify(snapshot));
  assert.equal((await reopened.list('auroraHistory')).find(row => row.target === entry.id).previous.outcome,'omitido');
  snapshot.records.auroraHistory.find(row => row.target === entry.id).previous.outcome = {unexpected:true};
  await assert.rejects(reopened.restoreBackup(JSON.stringify(snapshot)),/Formato interno/);

});

test('comparação física lê somente exercícios realizados e mantém ausências de medidas explícitas', async () => {
  const planner = store();
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const current = await planner.save('treinos',{name:'Treino atual',modality:'Musculação',date:'2027-01-12',status:'realizado'});
  const prior = await planner.save('treinos',{name:'Treino anterior',modality:'Musculação',date:'2027-01-05',status:'realizado'});
  const planned = await planner.save('treinos',{name:'Treino futuro',modality:'Musculação',date:'2027-01-13',status:'previsto'});
  for (const [row,load] of [[current,20],[prior,15],[planned,99]]) {
    await planner.save('exercicios',{name:'Agachamento',workout:'treinos:' + row.id,load,sets:3,repetitions:10});
  }
  await planner.save('medidas',{name:'Medição fictícia',date:'2027-01-12',weight:60,waist:''});
  const result = await executeBatch(planner,await prepareBatch({planner,today:'2027-01-13',enabledModules:['fitness']},'Como foram meus treinos nesta semana?'));
  const lines = result.reads.join('\n');
  assert.match(lines,/Carga: 20 kg · anterior: 15 kg/);
  assert.match(lines,/Peso: 60 kg · anterior: sem registro/);
  assert.doesNotMatch(lines,/99 kg|Cintura:/);
});

test('replanejamento capilar com vigência mantém previsão histórica e exceções realizadas', async () => {
  const planner = store();
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const ctx = {planner,today:'2027-01-05',enabledModules:['beleza']};
  const root = await planner.save('cuidados',{name:'Lavagem de teste',date:'2027-01-01',type:'lavagem',status:'realizado',intervalDays:2});
  await planner.save('cuidados',{name:'Nutrição realizada',date:'2027-01-07',type:'nutricao',status:'realizado',origin:root.id});
  const replan = await prepareBatch(ctx,'Replanejar etapa capilar: Lavagem de teste | 2027-01-07 | 3 dias');
  await assert.rejects(executeBatch(planner,replan),/Confirme/);
  await executeBatch(planner,replan,true);
  const query = async date => (await executeBatch(planner,await prepareBatch(ctx,'Qual a etapa capilar de ' + date + '?'))).reads.join(' ');
  assert.match(await query('2027-01-01'),/Lavagem de teste \(realizado\)/);
  assert.match(await query('2027-01-05'),/Lavagem de teste \(previsto\)/);
  assert.match(await query('2027-01-07'),/Nutrição realizada \(realizado\)/);
  assert.doesNotMatch(await query('2027-01-07'),/Lavagem de teste/);
  assert.match(await query('2027-01-09'),/Dia sem lavagem/);
  assert.match(await query('2027-01-10'),/Lavagem de teste \(previsto\)/);
});

test('editar tarefa doméstica protege o histórico da recorrência e exige fluxo próprio de conclusão', async () => {
  const planner = store();
  const ctx = {planner,today:'2027-01-02',enabledModules:['casa','compras'],
    store:{list:async () => [{id:'produto-ficticio',nome:'Pano fictício'}]}};
  const task = await saveLife(ctx,'tarefasdomesticas',{name:'Limpeza fictícia',type:'limpeza',
    date:'2027-01-01',recurring:'diaria',status:'previsto',restock:'Pano fictício'});
  assert.equal(task.restock,'compras:produto-ficticio');
  await planner.save('tarefasdomesticas',{...task,date:'2027-01-02',origin:task.id,status:'realizado'});
  await assert.rejects(saveLife(ctx,'tarefasdomesticas',{...task,date:'2027-01-03'},task.id,{},task),/preservar o histórico/);
  await assert.rejects(saveLife(ctx,'tarefasdomesticas',{...task,status:'realizado'},task.id,{},task),/vínculos em conjunto/);
});

test('balanço intestinal cruza registros efetivos e conserva a distinção entre dados e causalidade', async () => {
  const planner = store();
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const ctx = {planner,today:'2027-01-10',enabledModules:['saude','fitness']};
  await planner.save('hidratacao',{date:'2027-01-08',volume:250});
  await planner.save('treinos',{date:'2027-01-08',status:'previsto'});
  await planner.save('utilizacoes',{date:'2027-01-08',outcome:'omitido'});
  await planner.save('utilizacoes',{date:'2027-01-09',outcome:'utilizado'});
  await planner.save('sintomas',{date:'2027-01-08',type:'sintoma'});
  await planner.save('refeicoes',{date:'2027-01-08',name:'Refeição fictícia'});
  const result = await executeBatch(planner,await prepareBatch(ctx,'Como está meu intestino neste mês?'));
  assert.match(result.reads[1],/250 ml.*1 utilização.*1 registro de sintomas.*1 registro de alimentação.*não estabelecem causa/);
  assert.doesNotMatch(result.reads[1],/treinos? realizado/);
});

test('correção menstrual conserva a observação anterior em backup privado sem criar previsões', async () => {
  const planner = store();
  const ctx = {planner,today:'2027-04-10'};
  const cycle = await saveLife(ctx,'sintomas',{name:'Ciclo observado fictício',type:'ciclo',
    date:'2027-04-01',end:'2027-04-05',intensity:2,note:'Observação original fictícia'});
  await saveLife(ctx,'sintomas',{...cycle,end:'2027-04-06'},cycle.id,{},cycle);
  const backup = await planner.exportBackup();
  const reopened = store();
  await reopened.restoreBackup(JSON.stringify(backup));
  const [updated] = await reopened.list('sintomas');
  assert.equal(updated.end,'2027-04-06');
  assert.equal(updated.note,'Observação original fictícia');
  const correction = (await reopened.list('auroraHistory')).find(row => row.target === cycle.id);
  assert.equal(correction.previous.end,'2027-04-05');
  assert.equal(correction.previous.intensity,2);
  assert.equal((await reopened.list('reminders')).length,0);
});

test('Diário privado arquiva e reativa sem perder texto ou apresentar entradas arquivadas na lista da Aurora', async () => {
  const planner = store();
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const ctx = {planner,today:'2027-07-01',enabledModules:['pessoal']};
  const row = await saveLife(ctx,'diario',{name:'Reflexão fictícia privada',date:ctx.today,type:'reflexao',
    mood:'bom',note:'Observação fictícia anterior'});
  const run = async (command,confirmed) => executeBatch(planner,await prepareBatch(ctx,command),confirmed);
  await run('editar diario: Reflexão fictícia privada | note=Observação corrigida fictícia',true);
  await assert.rejects(run('arquivar diario: Reflexão fictícia privada'),/Confirme/);
  await run('arquivar diario: Reflexão fictícia privada',true);
  assert.match((await run('consultar diario')).reads[0],/0 registro/);
  assert.match((await run('consultar diario: Reflexão fictícia privada')).reads[0],/Arquivada.*Observação corrigida fictícia/);
  await run('reativar diario: Reflexão fictícia privada',true);
  const restored = (await planner.list('diario')).find(entry => entry.id === row.id);
  assert.equal(restored.archived,false);
  assert.equal(restored.note,'Observação corrigida fictícia');
  assert.ok((await planner.list('auroraHistory')).some(entry => entry.target === row.id && entry.previousText === 'Observação fictícia anterior'));
});

test('recorrência espiritual mensal conserva a âncora, a referência e o controle de duplicidade', async () => {
  const planner = store();
  const {spiritualOccurrence} = await import('../src/life/operations.js');
  const ctx = {planner,today:'2027-01-31'};
  const origin = await saveLife(ctx,'espiritual',{name:'Estudo fictício',date:ctx.today,type:'estudo',
    recurring:'mensal',status:'previsto',source:'Referência fictícia'});
  const february = await spiritualOccurrence(ctx,origin);
  await planner.commitAurora(crypto.randomUUID(),february.changes);
  await assert.rejects(planner.commitAurora(crypto.randomUUID(),february.changes),/mudou|registrada/);
  assert.equal(february.date,'2027-02-28');
  const [occurrence] = (await planner.list('espiritual')).filter(row => row.origin === origin.id);
  assert.equal(occurrence.source,'Referência fictícia');
  assert.equal((await spiritualOccurrence(ctx,occurrence)).date,'2027-03-31');
});

test('orçamento de viagem usa lançamento vinculado uma vez e distingue estimativas de despesas realizadas', async () => {
  const {tripSummary} = await import('../src/life/trip-summary.js');
  const trip = {id:'destino',budget:100};
  const base = {trip:'destinos:destino'};
  const entries = [{...base,status:'realizado',finance:'movimentacoes:hotel',value:90},
    {...base,status:'previsto',finance:'movimentacoes:hotel',value:80},
    {...base,status:'previsto',value:15},{...base,status:'cancelado',value:50},{...base,status:'previsto',value:''}];
  const total = tripSummary(trip,entries,[{id:'hotel',type:'despesa',status:'realizado',value:50}]);
  assert.deepEqual(total,{actual:5000,planned:1500,missing:1,entries:4,budget:10000});
});

test('arquivo privado de documentos e itens personalizados preserva anexos, vínculos e escopo', async () => {
  const planner = store();
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const ctx = {planner,today:'2027-07-01',enabledModules:['documentos']};
  const run = async (command,approved) => executeBatch(planner,await prepareBatch(ctx,command),approved);
  const doc = await planner.save('documentos',{name:'Anexo fictício',image:'data:image/png;base64,iVBORw0KGgo='});
  const area = await planner.save('customAreas',{name:'Área fictícia A'});
  const otherArea = await planner.save('customAreas',{name:'Área fictícia B'});
  const item = await planner.save('customEntries',{area:area.id,name:'Item fictício'});
  const other = await planner.save('customEntries',{area:otherArea.id,name:'Item fictício'});
  await run('arquivar documentos: Anexo fictício',true);
  await run('arquivar área Área fictícia A: Item fictício',true);
  assert.equal((await planner.list('documentos')).find(row => row.id === doc.id).image,doc.image);
  const rows = await planner.list('customEntries');
  assert.equal(rows.find(row => row.id === item.id).archived,true);
  assert.equal(rows.find(row => row.id === other.id).archived,undefined);
  await run('reativar documentos: Anexo fictício',true);
  assert.equal((await planner.list('documentos')).find(row => row.id === doc.id).archived,false);
});

test('validade documental pode ser corrigida e reagenda lembrete privado sem duplicar', async () => {
  const planner = store();
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const {datedSourceReminder} = await import('../src/planner/source-reminder.js');
  const ctx = {planner,today:'2027-04-01',enabledModules:['documentos','lembretes']};
  const run = async (text,approved = true) => executeBatch(planner,await prepareBatch(ctx,text),approved);
  await run('Criar documentos: Documento fictício | validade=2027-05-01 | person=Pessoa fictícia');
  await assert.rejects(run('Lembrar validade do documento: Documento fictício | 08:30',false),/Confirme/);
  await run('Lembrar validade do documento: Documento fictício | 08:30');
  await run('Lembrar validade do documento: Documento fictício | 09:30');
  const [reminder] = await planner.list('reminders');
  assert.equal((await planner.list('reminders')).length,1);
  assert.equal(reminder.time,'09:30');
  await run('Editar documentos: Documento fictício | validade=2027-05-02');
  const [updated] = await planner.list('documentos');
  assert.equal(datedSourceReminder(reminder,updated).date,'2027-05-02');
  await run('Arquivar documentos: Documento fictício');
  assert.equal(datedSourceReminder(reminder,(await planner.list('documentos'))[0]).archived,true);
});

test('Aurora aceita valores inequívocos ditados em português brasileiro sem inferir quantias ambíguas', async () => {
  const {parseOperation} = await import('../src/planner/aurora-executor.js');
  const {normalizeSpokenMoney} = await import('../src/planner/spoken-money.js');
  const expense = parseOperation('Gastei doze reais e cinquenta centavos na feira ontem');
  assert.equal(expense.amount,'12.50');
  assert.equal(expense.yesterday,true);
  assert.match(normalizeSpokenMoney('Recebi cento e vinte e três reais por um serviço'),/123,00/);
  assert.equal(normalizeSpokenMoney('Gastei uns doze reais na feira'),'Gastei uns doze reais na feira');
});


test('mensagem cotidiana com compra e água mantém alvo inequívoco da correção, com expiração', async () => {
  const {conversationContext} = await import('../src/planner/conversation-context.js');
  const {prepareBatch,executeBatch} = await import('../src/planner/aurora-executor.js');
  const planner = store();
  const today = '2027-01-02';
  const ctx = {planner,today,enabledModules:['financeiro','fitness']};
  let clock = 0;
  const conversation = conversationContext(() => clock);
  const plan = await prepareBatch(ctx,'Paguei mil e duzentos reais no aluguel ontem; bebi 300 ml de água');
  await executeBatch(planner,plan,true);
  conversation.remember(plan);
  const corrected = conversation.correction('Na verdade, eram 450 ml');
  assert.match(corrected.command,/300 ml para 450 ml/);
  await executeBatch(planner,await prepareBatch({...ctx,correctionRecordId:corrected.id},corrected.command),true);
  assert.equal((await planner.list('hidratacao'))[0].volume,450);
  const [expense] = await planner.list('movimentacoes');
  assert.deepEqual([expense.value,expense.date],[1200,'2027-01-01']);
  clock += 11 * 60_000;
  assert.deepEqual(conversation.correction('Era 500 ml'),{expired:true});
  const multiple = await prepareBatch(ctx,'bebi 120 ml; bebi 170 ml');
  conversation.remember(multiple);
  assert.deepEqual(conversation.correction('Era 200 ml'),{expired:true});
});

test('gráficos físicos separam unidade e exercício e ignoram treinos não realizados', async () => {
  const { fitnessTrends } = await import('../src/life/fitness-summary.js');
  const series = fitnessTrends([
    {id:'a',date:'2027-01-05',status:'realizado',modality:'Musculação'},
    {id:'b',date:'2027-01-07',status:'cancelado',modality:'Musculação'},
  ],[
    {name:'Agachamento',workout:'treinos:a',load:32},
    {name:'Agachamento',workout:'treinos:b',load:80},
  ],[
    {date:'2027-01-05',waist:74,weight:60},
    {date:'2027-01-07',waist:60,archived:true},
  ],'2027-01-08','semana');
  assert.deepEqual(series.map(({label,unit,points}) => [label,unit,points.map(point => point.value)]),[
    ['Peso','kg',[60]],['Cintura','cm',[74]],['Agachamento · Musculação','kg',[32]],
  ]);
});

test('investimento manual usa os mesmos campos privados de reserva',async () => {
  const item = await lifeFields('reservas',{name:'Investimento fictício',type:'investimento',current:'175.50',scope:'pessoal'});
  assert.equal(item.type,'investimento');
  assert.equal(item.current,175.50);
});
