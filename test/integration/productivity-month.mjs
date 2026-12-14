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
  await run(month + '19', 'detalhar estudo: Unidade fictícia | 40 | 2027-04-20 | alta', true);
  const weeklyContext = { ...context(month + '12'), now: () => new Date('2027-04-12T15:00:00Z') };
  const weeklyDraft = await prepareBatch(weeklyContext, 'Organize minhas aulas e revisões desta semana.');
  await assert.rejects(executeBatch(first, weeklyDraft), /Confirme/);
  await run(month + '12', 'Hoje tenho apenas 40 minutos disponíveis.', true, second, otherStore);
  await assert.rejects(executeBatch(first, weeklyDraft, true), /mudou/);
  await executeBatch(first, await prepareBatch(weeklyContext, 'Organize minhas aulas e revisões desta semana.'), true);
  assert.ok((await second.list('topics')).find(row => row.name === 'Unidade fictícia').studyBlock);
  const scopedBook = await prepareBatch(context(month + '20'), 'selecionar livro: Livro do mês');
  await executeBatch(first, scopedBook);
  await executeBatch(first, await prepareBatch({ ...context(month + '20'), currentBook: scopedBook.bookContext },
    'Terminei esse livro e dou cinco estrelas.'));
  assert.match((await run(month + '20', 'consultar meta de leitura: 2027-04', false, second, otherStore)).reads[0], /1 de 2/);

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
  assert.equal((await otherStore.list('agenda')).filter(row => row.id === original.id).length, 1);
}
