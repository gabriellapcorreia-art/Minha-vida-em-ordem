import { saveSyncedTask } from '../../src/planner/task-agenda.js';
import assert from 'node:assert/strict';
import { prepareBatch, executeBatch } from '../../src/planner/aurora-executor.js';
import { applyPlan } from '../../src/planner/aurora-plan.js';

export async function verifyProductivityMonth(first, second, store, otherStore) {
  const enabledModules = ['metas','projetos','agenda','habitos','estudos','biblioteca','conquistas','lembretes','financeiro'];
  const context = (today, planner = first, source = store) => ({ planner, today, store: source, enabledModules, zone: 'America/Sao_Paulo' });
  const run = async (today, text, approved = false, planner = first, source = store) =>
    executeBatch(planner, await prepareBatch(context(today, planner, source), text), approved);
  const month = '2027-04-';
  await run(month + '02', 'criar projeto: Portfólio mensal | orçamento=250; criar projeto: Curso mensal; criar meta: Meta pessoal | alvo=40; criar meta: Meta profissional | cálculo=projetos | projetos=Portfólio mensal');
  await run(month + '03', 'criar tarefa: Portfólio mensal | Escrever rascunho | prazo=2027-04-04 | custo=20; criar tarefa: Portfólio mensal | Revisar rascunho | depende de=Escrever rascunho | prazo=2027-04-06');
  const studyProject = (await first.list('projects')).find(row => row.name === 'Curso mensal');
  const taskFields = {name:'Tarefa pela interface',project:studyProject.id,state:'aberta',deadline:month + '07',agendaTime:'09:30'};
  const firstTask = await saveSyncedTask(context(month + '03'),studyProject,taskFields);
  assert.deepEqual(firstTask,(await second.list('tasks')).find(row => row.id === firstTask.id));
  await otherStore.update('agenda',firstTask.id,{fim:'2027-04-07T13:00:00Z'});
  await saveSyncedTask(context(month + '03',second,otherStore),studyProject,{...taskFields,deadline:month + '10'},firstTask);
  await assert.rejects(saveSyncedTask(context(month + '03'),studyProject,{...taskFields,deadline:month + '11'},firstTask),/mudou/);
  assert.equal((await first.list('tasks')).find(row => row.id === firstTask.id).deadline,month + '10');
  const movedTaskEvent = (await otherStore.list('agenda')).find(row => row.id === firstTask.id);
  assert.match(movedTaskEvent.inicio,/^2027-04-10T12:30/);
  assert.match(movedTaskEvent.fim,/^2027-04-10T13:00/);
  console.log('Tarefa autenticada preservou a versão e a duração do compromisso em duas sessões.');
  await run(month + '05', 'criar curso: Formação mensal; criar disciplina: Formação mensal | Direito; criar assunto: Direito | Temas de avaliação');
  await run(month + '07', 'Estudei duas horas de Temas de avaliação hoje; Fiz 20 questões e acertei 14; vincular assunto a meta: Temas de avaliação | Meta profissional');
  await run(month + '07', 'programar revisões: Temas de avaliação | 1,3,7,15', true);
  await run(month + '07', 'criar aula: Temas de avaliação | Unidade fictícia');
  assert.ok((await second.list('topics')).some(row => row.name === 'Unidade fictícia' && row.parentTopic));

  await run(month + '07', 'agendar prova: Temas de avaliação | 2027-04-20 | 14:00');
  await run(month + '07', 'criar avaliação: Avaliação mensal | Temas de avaliação | 2027-04-20');
  await run(month + '07', 'vincular agenda avaliação: Avaliação mensal | Prova · Temas de avaliação');
  const rescheduleExam = 'reagendar avaliação: Avaliação mensal | 2027-04-19 | 15:00';
  const examPlan = await prepareBatch(context(month + '08'), rescheduleExam);
  await assert.rejects(executeBatch(first, examPlan), /Confirme/);
  const examId = (await second.list('studyAssessments')).find(row => row.name === 'Avaliação mensal').agendaId;
  await otherStore.update('agenda', examId, { local: 'Sala fictícia revisada' });
  await assert.rejects(executeBatch(first, examPlan, true), /alterado|mudou|conflito/i);
  assert.equal((await second.list('studyAssessments')).find(row => row.name === 'Avaliação mensal').day, '2027-04-20');
  await run(month + '08', rescheduleExam, true);
  assert.match((await otherStore.list('agenda')).find(row => row.id === examId).inicio, /^2027-04-19T18:00/);
  await assert.rejects(run(month + '09', 'Não consegui estudar ontem. Reorganize meu planejamento.'), /Confirme/);
  await run(month + '09', 'Não consegui estudar ontem. Reorganize meu planejamento.', true);
  const studySummary = await run(month + '10', 'Quanto evoluí nos estudos neste mês?', false, second, otherStore);
  assert.match(studySummary.reads[0], /1 dia\(s\) sem estudo informado/);
  await run(month + '11', 'cadastrar livro: Livro do mês; retomar livro: Livro do mês; Li dez páginas hoje');
  await run(month + '12', 'criar hábitos: Leitura mensal fictícia');
  await run(month + '12', 'vincular hábito de leitura: Livro do mês | Leitura mensal fictícia');
  const readingHabit = (await otherStore.list('habitos')).find(row => row.nome === 'Leitura mensal fictícia');
  assert.equal((await second.list('books')).find(row => row.name === 'Livro do mês').habitId, readingHabit.id);
  assert.equal((await otherStore.list('habitos_registros')).filter(row => row.habito_id === readingHabit.id).length, 0);
  await run(month + '13', 'Estou em 35% do livro; concluir hábitos: Leitura mensal fictícia', false, second, otherStore);
  const marks = (await otherStore.list('habitos_registros')).filter(row => row.habito_id === readingHabit.id);
  assert.deepEqual(marks.map(row => [row.data, row.status]), [[month + '13', 'concluido']]);
  const reschedule = 'replanejar projeto: Portfólio mensal | hora=19:00 | minutos=30';
  const draft = await prepareBatch(context(month + '14'), reschedule);
  await assert.rejects(executeBatch(first, draft), /Confirme/);
  const tasks = () => second.list('tasks');
  const original = (await tasks()).find(row => row.name === 'Escrever rascunho');
  assert.equal(original.deadline, month + '04');
  await run(month + '14', 'corrigir tarefa: Portfólio mensal | Escrever rascunho | prioridade=alta', true, second, otherStore);
  await assert.rejects(executeBatch(first, draft, true), /mudou/);
  const budgetDraft = await prepareBatch(context(month + '14'), reschedule);
  const project = (await second.list('projects')).find(row => row.name === 'Portfólio mensal');
  await second.save('movimentacoes', { name: 'Despesa fictícia do projeto', type: 'despesa', status: 'realizado',
    value: 20, date: month + '14', project: 'projetos:' + project.id });
  await assert.rejects(executeBatch(first, budgetDraft, true), /mudou/);

  await run(month + '14', reschedule, true);
  const improved = (await tasks()).find(row => row.name === 'Escrever rascunho');
  assert.ok(improved.deadline > month + '14');
  assert.equal(improved.id, original.id);
  await run(month + '16', 'progresso meta: Meta pessoal | valor=5; concluir tarefa: Portfólio mensal | Escrever rascunho');
  await run(month + '20', 'definir meta de leitura: 2027-04 | 2');
  await run(month + '19', 'disponibilidade de estudo: seg,ter | 18:00 | 21:00', true);
  await run(month + '19', 'disponibilidade de estudo: seg | 07:00 | 08:00', true);
  await run(month + '19', 'detalhar estudo: Unidade fictícia | 40 | 2027-04-20 | alta', true);
  const weeklyContext = { ...context(month + '12'), now: () => new Date('2027-04-12T15:00:00Z') };
  await run(month + '12','criar atividade: Temas de avaliação | Atividade longa fictícia');
  await run(month + '12','detalhar estudo: Atividade longa fictícia | 300 | 2027-04-12 | alta',true);
  const weeklyDraft = await prepareBatch(weeklyContext, 'Organize minhas aulas e revisões desta semana.');
  assert.match(weeklyDraft.reads.join(' '), /Atividade longa fictícia.*sem horário compatível.*Disponibilidade insuficiente/);
  await assert.rejects(executeBatch(first, weeklyDraft), /Confirme/);
  await run(month + '12', 'Hoje tenho apenas 40 minutos disponíveis.', true, second, otherStore);
  await assert.rejects(executeBatch(first, weeklyDraft, true), /mudou/);
  const guarded = await prepareBatch(weeklyContext, 'Organize minhas aulas e revisões desta semana.');
  await otherStore.add('agenda', { titulo:'Mudança concorrente fictícia', inicio:'2027-04-12T21:00:00Z',
    fim:'2027-04-12T21:20:00Z', status:'agendado' });
  // Call the transactional path directly so the browser-side freshness check cannot mask an RPC defect.
  await assert.rejects(first.commitAurora(guarded.id, guarded.changes, guarded.legacy, guarded.checks, guarded.agendaVersion), /mudou/);
  assert.equal((await second.list('topics')).find(row => row.name === 'Unidade fictícia').studyBlock, undefined);
  await executeBatch(first, await prepareBatch(weeklyContext, 'Organize minhas aulas e revisões desta semana.'), true);
  assert.ok((await second.list('topics')).find(row => row.name === 'Unidade fictícia').studyBlock);
  assert.match((await run(month + '12', 'Quais atividades da faculdade ainda estão pendentes?', false, second, otherStore)).reads.join(' '), /Unidade fictícia.*40 min/);
  const scopedBook = await prepareBatch(context(month + '20'), 'selecionar livro: Livro do mês');
  await executeBatch(first, scopedBook);
  await executeBatch(first, await prepareBatch({ ...context(month + '20'), currentBook: scopedBook.bookContext },
    'Terminei esse livro e dou cinco estrelas.'));
  assert.match((await run(month + '20', 'consultar meta de leitura: 2027-04', false, second, otherStore)).reads[0], /1 de 2/);
  await run(month + '20','editar livro: Livro do mês | autor=Autoria fictícia | gênero=Conto | formato=Digital; resenhar livro: Livro do mês | Resenha fictícia; citar livro: Livro do mês | Citação fictícia | 5');
  assert.match((await run(month + '21','consultar citações do livro: Livro do mês',false,second,otherStore)).reads[0],/Citação fictícia · pág. 5/);
  await run(month + '21','corrigir citação de livro: Livro do mês | Citação fictícia | Texto corrigido',true,second,otherStore);
  assert.match((await run(month + '21','consultar citações do livro: Livro do mês')).reads[0],/Texto corrigido · pág. 5/);
  await run(month + '21','arquivar citação de livro: Livro do mês | Texto corrigido',true);
  assert.match((await run(month + '21','consultar citações do livro: Livro do mês',false,second,otherStore)).reads[0],/Sem citações/);

  await run(month + '20', 'registrar nota avaliação: Avaliação mensal | 7 | 10', false, second, otherStore);
  const correction = 'revisar nota avaliação: Avaliação mensal | 8 | 10 | Conferência da nota';
  await assert.rejects(run(month + '21', correction), /Confirme/);
  assert.equal((await second.list('studyAssessments')).find(row => row.name === 'Avaliação mensal').score, 7);
  await run(month + '21', correction, true);
  const assessment = (await second.list('studyAssessments')).find(row => row.name === 'Avaliação mensal');
  assert.equal(assessment.score, 8);
  assert.ok((await otherStore.list('agenda')).some(row => row.id === assessment.agendaId));

  await run(month + '23', 'registrar conquista: Certame fictício | 2027-04-20 | Prova revisada | Formação');
  await run(month + '24', 'corrigir conquista: Certame fictício | Prova revisada', false, second, otherStore);
  await run(month + '25', 'vincular conquista: Prova revisada | Estudo | Temas de avaliação');
  await run(month + '26', 'corrigir progresso da meta: Meta pessoal | data=2027-04-16 | valor=6 | motivo=Conferência', true);
  const goals = await run(month + '30', 'consultar meta: Meta pessoal; consultar meta: Meta profissional', false, second, otherStore);
  assert.match(goals.reads.join(' '), /informado · 6 de 40.*calculado · 1 de 2/);
  const quarter = await applyPlan(context(month + '30', second, otherStore), { type: 'balanco', period: 'trimestral' });
  assert.match(quarter, /120 min.*1 conquista.*1 livro/);
  const report = await applyPlan(context(month + '30', second, otherStore), { type: 'balanco', period: 'mensal' });
  assert.match(report, /120 min.*1 conquista.*1 livro/);
  assert.match(report, /1 lançamento\(s\) de progresso.*1 tarefa\(s\) concluída\(s\)/);
  const monthRows = (await otherStore.list('conquistas')).filter(row => row.data_conquista?.startsWith(month));
  assert.equal(monthRows.length, 1);
  assert.equal(monthRows[0].titulo, 'Prova revisada');
  assert.equal(monthRows[0].vinculo_tipo, 'topics');
  await run(month + '30', 'cadastrar carreira: Certificado | Formação mensal | Instituição fictícia');
  await run(month + '30', 'vincular conquista: Prova revisada | Carreira | Formação mensal');
  const [memory] = (await otherStore.list('conquistas')).filter(row => row.id === monthRows[0].id);
  assert.equal(memory.vinculo_tipo, 'careerRecords');
  assert.match((await run(month + '30', 'consultar conquista: 2027-04')).reads[0], /Formação \(1\)/);
  await run(month + '28','cadastrar carreira: Candidatura | Processo de abril; cadastrar carreira: Entrevista | Entrevista fictícia | Organização fictícia');
  await run(month + '28','vincular carreira: Entrevista fictícia | Processo | Processo de abril');
  await run(month + '28','cadastrar carreira: Retorno | Retorno de abril');
  await run(month + '28','vincular carreira: Retorno de abril | Processo | Processo de abril');
  await run(month + '28','vincular carreira: Entrevista fictícia | Meta | Meta profissional');
  await run(month + '28','vincular carreira: Entrevista fictícia | Estudo | Temas de avaliação');
  await run(month + '28','definir prazo de carreira: Entrevista fictícia | 2027-04-30',true);
  await run(month + '28','lembrar prazo de carreira: Entrevista fictícia | 15:00',true);
  await assert.rejects(run(month + '28','agendar carreira: Entrevista fictícia | 2027-04-29 | 15:00'),/Confirme/);
  await run(month + '28','agendar carreira: Entrevista fictícia | 2027-04-29 | 15:00',true);
  const interview = (await second.list('careerRecords')).find(row => row.name === 'Entrevista fictícia');
  assert.ok(interview.topic && interview.goal && interview.agendaId);
  await run(month + '28','agendar carreira: Entrevista fictícia | 2027-04-30 | 16:00',true,second,otherStore);
  const events = (await store.list('agenda')).filter(row => row.titulo === 'Carreira · Entrevista fictícia');
  assert.equal(events.length,1);
  assert.equal(events[0].id,interview.agendaId);
  assert.match(events[0].inicio,/^2027-04-30T19:00/);
  await run(month + '28','definir prazo de carreira: Entrevista fictícia | 2027-05-03',true);
  assert.equal((await second.list('reminders')).find(row => row.source === 'career:' + interview.id).date,'2027-05-03');
  await run(month + '30','arquivar carreira: Entrevista fictícia',true);
  assert.ok((await second.list('reminders')).find(row => row.source === 'career:' + interview.id).archived);
  const timeline = await run(month + '30','consultar carreira: Processo de abril',false,second,otherStore);
  assert.match(timeline.reads.join(' '),/Retorno de abril.*Entrevista fictícia.*Arquivado/);
  assert.equal((await otherStore.list('agenda')).filter(row => row.id === original.id).length, 1);
  for (const period of ['diário','semanal','mensal','trimestral','anual']) {
    const day = month + '30';
    const report = await applyPlan(context(day,second,otherStore),{type:'balanco',period:period.normalize('NFD').replace(/\p{M}/gu,'')});
    assert.match(report,/registro\(s\) de carreira/);
    assert.match(report,/Carreira no período anterior:/);
    assert.doesNotMatch(report,/infinito|NaN|crescimento/i);
  }
  const financeToday = '2027-06-15';
  const account = await first.save('saldos',{name:'Conta da simulação',scope:'pessoal',value:500,date:'2027-05-31',balanceType:'credor'});
  const card = await first.save('cartoes',{name:'Cartão da simulação',scope:'pessoal',dueDay:20,limit:2000});
  const invoice = await first.save('faturas',{name:'Fatura de validação',scope:'pessoal',card:'cartoes:' + card.id,month:'2027-06',due:'2027-06-20',status:'previsto'});
  await first.save('movimentacoes',{name:'Compra da simulação',scope:'pessoal',date:'2027-06-01',type:'despesa',
    invoice:'faturas:' + invoice.id,invoiceRole:'compra',installments:3,category:'Material',value:300,status:'realizado'});
  await first.save('obrigacoes',{name:'Recebível de validação',type:'receber',scope:'pessoal',due:'2027-06-18',value:70,status:'previsto'});
  await run(financeToday,'registrar estorno da fatura: Fatura de validação | 20 | 2027-06-09',true,second,otherStore);
  await run(financeToday,'registrar pagamento da fatura: Fatura de validação | 50 | 2027-06-10 | Conta da simulação',true,second,otherStore);
  await assert.rejects(run(financeToday,'registrar pagamento da fatura: Fatura de validação | 50 | 2027-06-10 | Conta da simulação',true),/igual/);
  assert.match((await run(financeToday,'Quanto ainda falta pagar da minha fatura?')).reads.join(' '),/30,00 em aberto/);
  assert.match((await run(financeToday,'Quanto preciso receber de outras pessoas neste mês?')).reads.join(' '),/70,00/);
  assert.match((await run(financeToday,'Quais despesas vencem nesta semana?')).reads.join(' '),/Fatura de validação.*30,00/);
  assert.match((await run(financeToday,'Quanto dinheiro realmente tenho disponível?')).reads.join(' '),/450,00.*Limite.*2[. ]000,00/);
  assert.match((await run(financeToday,'Como ficará meu orçamento nos próximos meses?')).reads.join(' '),/2027-07.*100,00/);
  await run(financeToday,'corrigir valor de movimento: Pagamento · Fatura de validação | 55 | 2027-06-10 | Conferência fictícia',true);
  assert.match((await run(financeToday,'Quanto ainda falta pagar da minha fatura?',false,second,otherStore)).reads.join(' '),/25,00 em aberto/);
  await first.save('cartoes',{name:'Cartão empresarial fictício',scope:'empresarial',closing:12,dueDay:5});
  await run(financeToday,'registrar compra no cartão: Material fictício | Cartão empresarial fictício | 90 | 2027-06-14 | 2',true);
  const corporate = (await second.list('faturas')).find(row => row.scope === 'empresarial' && row.month === '2027-08');
  assert.equal(corporate.due,'2027-08-05');
  await run(financeToday,'Recebi R$ 42,50 de uma venda fictícia.',true);
  assert.ok((await second.list('movimentacoes')).some(row => row.type === 'receita' && row.status === 'realizado' && row.value === 42.5));
  await run(financeToday,'conciliar obrigação: Recebível de validação | 1 | 30 | 2027-06-12 | Conta da simulação',true,second,otherStore);
  assert.match((await run(financeToday,'Quanto preciso receber de outras pessoas neste mês?')).reads.join(' '),/40,00/);
  assert.match((await run(financeToday,'Quanto dinheiro realmente tenho disponível?')).reads.join(' '),/475,00/);
  await assert.rejects(run(financeToday,'conciliar obrigação: Recebível de validação | 1 | 41 | 2027-06-13 | Conta da simulação',true),/excede/);
  await run(financeToday,'definir orçamento de categoria: Material | 80 | 2027-06 | pessoal',true,second,otherStore);
  const budget = (await run(financeToday,'Como está meu orçamento de material?')).reads.join(' ');
  assert.match(budget,/80,00.*100,00.*acima do limite.*20,00/);
  await first.save('obrigacoes',{name:'Dívida da simulação',type:'divida',scope:'pessoal',due:'2027-06-20',value:60,status:'previsto'});
  await run(financeToday,'renegociar dívida: Dívida da simulação | 65 | 2027-07-12 | 2 | Acordo fictício',true);
  const debts = (await second.list('obrigacoes')).filter(row => row.name.includes('Dívida da simulação'));
  assert.equal(debts.find(row => row.name === 'Dívida da simulação').renegotiatedTo,debts.find(row => row.renegotiatedFrom).id);

  const secondBank = await first.save('saldos',{name:'Segunda conta da simulação',scope:'pessoal',value:100,date:'2027-05-31'});
  const transfer = 'registrar transferência: Conta da simulação | Segunda conta da simulação | 20 | 2027-06-14';
  await assert.rejects(run(financeToday,transfer),/Confirme/);
  await run(financeToday,transfer,true);
  await assert.rejects(run(financeToday,transfer,true,second,otherStore),/igual/);
  const [registered] = await second.list('transferencias');
  assert.equal(registered.toBank,'saldos:' + secondBank.id);
  assert.match((await run(financeToday,'Quanto dinheiro realmente tenho disponível?',false,second,otherStore)).reads.join(' '),/575,00/);

  await run(financeToday,'registrar pagamento da fatura: Fatura de validação | 50 | 2027-06-14 | Conta da simulação',true);
  const projection = (await run(financeToday,'Como ficará meu orçamento nos próximos meses?',false,second,otherStore)).reads.join(' ');
  assert.match(projection,/2027-07.*107,50.*2027-08.*132,50/);

  await first.save('contas',{name:'Assinatura da simulação',type:'assinatura',scope:'pessoal',due:'2027-06-30',
    value:20,status:'previsto',recurring:'mensal'});
  await run(financeToday,'pausar conta recorrente: Assinatura da simulação | 2027-06-25; retomar conta recorrente: Assinatura da simulação | 2027-07-01; reajustar conta recorrente: Assinatura da simulação | 2027-07-15 | 25',true,second,otherStore);
  const adjusted = (await run(financeToday,'Como ficará meu orçamento nos próximos meses?')).reads.join(' ');
  assert.match(adjusted,/2027-07.*132,50.*2027-08.*157,50/);
  assert.ok((await first.list('ajustescontas')).some(row => row.action === 'pausar' && row.date === '2027-06-25'));

  await first.save('extratos',{name:'Pagamento no extrato',externalId:'extrato-ficticio',bank:'saldos:' + account.id,
    date:'2027-06-10',value:55,type:'despesa',movement:''});
  await run(financeToday,'conciliar linha do extrato: extrato-ficticio | Pagamento · Fatura de validação',true,second,otherStore);
  assert.match((await run(financeToday,'Como está a conciliação do extrato?')).reads.join(' '),/extrato-ficticio.*Conciliado/);

  await first.save('faturas',{name:'Fatura de julho fictícia',scope:'pessoal',card:'cartoes:' + card.id,month:'2027-07',due:'2027-07-20',status:'previsto'});
  await run(financeToday,'estornar compra: Compra da simulação | Fatura de validação | 7 | 2027-06-14 | 1; estornar compra: Compra da simulação | Fatura de julho fictícia | 11 | 2027-06-14 | 2',true,second,otherStore);
  await run(financeToday,'registrar encargo: Fatura de validação | multa | 3 | 2027-06-14',true);
  assert.match((await run(financeToday,'consultar encargos da fatura: Fatura de validação',false,second,otherStore)).reads[0],/multa.*3,00/);
  assert.match((await run(financeToday,'consultar estornos da compra: Compra da simulação')).reads[0],/7,00[\s\S]*11,00/);
  await run(financeToday,'registrar devolução a receber: Compra da simulação | Terceiro fictício | 25 | 2027-06-19',true);
  await run(financeToday,'conciliar obrigação: Terceiro fictício | 1 | 10 | 2027-06-14 | Conta da simulação',true,second,otherStore);
  assert.match((await run(financeToday,'Quanto preciso receber de outras pessoas neste mês?')).reads.join(' '),/Terceiro fictício.*15,00/);

}
