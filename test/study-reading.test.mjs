import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanner } from '../src/planner/store.js';
import { prepareBatch, executeBatch } from '../src/planner/aurora-executor.js';

function example() {
  const cache = new Map();
  const planner = createPlanner({ getItem: key => cache.get(key), setItem: (key, value) => cache.set(key,value) }, async () => 'ficticio');
  const ctx = { planner, today: '2027-03-02', zone: 'America/Sao_Paulo', enabledModules: ['estudos','lembretes','biblioteca'] };
  return { ctx, run: async (command, approved = false) => executeBatch(planner, await prepareBatch(ctx, command), approved) };
}

test('estudo registra duração e questões na mesma sessão, com revisão aprovada e atraso preservado', async () => {
  const { ctx, run } = example();
  await run('criar curso: Graduação; criar disciplina: Graduação | Direito; criar assunto: Direito | Direito Penal');
  await assert.rejects(run('Fiz 20 questões e acertei 14.'), /sessão/);
  await run('Estudei duas horas de Direito Penal hoje; Fiz 20 questões e acertei 14.');
  const [session] = await ctx.planner.list('sessions');
  assert.deepEqual([session.minutes, session.questions, session.correct, session.wrong], [120,20,14,6]);
  await assert.rejects(run('programar revisões: Direito Penal | 1,3,7,15'), /Confirme/);
  await run('programar revisões: Direito Penal | 1,3,7,15', true);
  assert.deepEqual((await ctx.planner.list('reminders')).map(row => row.date), ['2027-03-03','2027-03-05','2027-03-09','2027-03-17']);
  ctx.today = '2027-03-04';
  await assert.rejects(run('Não consegui estudar ontem. Reorganize meu planejamento.'), /Confirme/);
  await run('Não consegui estudar ontem. Reorganize meu planejamento.', true);
  assert.equal((await ctx.planner.list('reminders'))[0].date, '2027-03-06');
  assert.match((await run('Quanto evoluí nos estudos neste mês?')).reads[0], /120 minutos.*14 acertos/);
  assert.match((await run('Quanto evoluí nos estudos neste mês?')).reads[0], /1 dia\(s\) sem estudo informado/);
  await run('Não consegui estudar ontem.');
  assert.equal((await ctx.planner.list('auroraHistory')).filter(row => row.action === 'study_day_missed').length, 1);
  await run('Estudei 10 minutos de Direito Penal ontem.');
  assert.doesNotMatch((await run('Quanto evoluí nos estudos neste mês?')).reads[0], /sem estudo informado/);
});

test('leitura distingue páginas, percentual, sessão e referência ambígua', async () => {
  const { ctx, run } = example();
  await run('cadastrar livro: Livro A; cadastrar livro: Livro B; retomar livro: Livro A; retomar livro: Livro B');
  await assert.rejects(run('Li dez páginas hoje.'), /único livro/);
  await run('Li dez páginas de Livro A hoje; pausar livro: Livro B');
  await run('Estou em 35% do livro.');
  await run('Li por 30 minutos hoje.');
  await run('Terminei esse livro e dou cinco estrelas.');
  assert.match((await run('Quantos livros já li este ano?')).reads[0], /1 livro/);
  const book = (await ctx.planner.list('books')).find(row => row.name === 'Livro A');
  assert.deepEqual([book.current, book.progressPercent, book.rating], [10,35,5]);
  const history = await ctx.planner.list('auroraHistory');
  assert.equal(history.filter(row => row.target === book.id && row.readingMinutes === 30).length, 1);
});

test('comparação trimestral alinha dias transcorridos e não ultrapassa o período anterior', async () => {
  const { periodStart, previousComparable } = await import('../src/planner/evolution.js');
  assert.equal(periodStart('2027-04-10','trimestre'), '2027-04-01');
  assert.deepEqual(previousComparable('2027-04-10','trimestre'), { start: '2027-01-01', end: '2027-01-10' });
  assert.deepEqual(previousComparable('2027-03-31','mes'), { start: '2027-02-01', end: '2027-02-28' });
});

test('carreira preserva documento da conta e arquivamento confirmado', async () => {
  const { ctx, run } = example();
  ctx.enabledModules.push('documentos');
  const doc = await ctx.planner.save('documentos', { name: 'Comprovante fictício' });
  await run('cadastrar carreira: Certificado | Curso curto | Organização fictícia');
  await run('vincular carreira: Curso curto | Comprovante fictício');
  await assert.rejects(run('arquivar carreira: Curso curto'), /Confirme/);
  await run('arquivar carreira: Curso curto', true);
  assert.match((await run('consultar carreira: Curso curto')).reads[0], /Arquivado/);
  const [row] = await ctx.planner.list('careerRecords');
  assert.equal(row.document, doc.id);
});

test('aulas pertencem ao assunto e a seleção explícita desambigua uma leitura', async () => {
  const { ctx, run } = example();
  await run('criar curso: Formação; criar disciplina: Formação | Área; criar assunto: Área | Fundamentos; criar aula: Fundamentos | Unidade 1');
  const topics = await ctx.planner.list('topics');
  assert.equal(topics.find(row => row.name === 'Unidade 1').parentTopic, topics.find(row => row.name === 'Fundamentos').id);
  await run('cadastrar livro: Primeiro; cadastrar livro: Segundo; retomar livro: Primeiro; retomar livro: Segundo');
  const chosen = await prepareBatch(ctx, 'selecionar livro: Segundo');
  const progress = await prepareBatch({ ...ctx, currentBook: chosen.bookContext }, 'Li dez páginas hoje');
  await executeBatch(ctx.planner, progress);
  assert.equal((await ctx.planner.list('books')).find(row => row.name === 'Segundo').current, 10);
});

test('avaliação separa nota de estudo e conserva a nota original após revisão confirmada', async () => {
  const { ctx, run } = example();
  await run('criar curso: Formação; criar disciplina: Formação | Área; criar assunto: Área | Fundamentos');
  await assert.rejects(run('criar avaliação: Inválida | Fundamentos | 2027-02-30'), /data/);
  await run('criar avaliação: Prova | Fundamentos | 2027-03-03');
  assert.match((await run('consultar avaliação: Prova')).reads[0], /Sem nota registrada/);
  await assert.rejects(run('registrar nota avaliação: Prova | 7 | 10'), /ainda não ocorreu/);
  ctx.today = '2027-03-03';
  await assert.rejects(run('registrar nota avaliação: Prova | 11 | 10'), /valor numérico/);
  await run('registrar nota avaliação: Prova | 7,5 | 10');
  await assert.rejects(run('revisar nota avaliação: Prova | 8 | 10 | Conferência'), /Confirme/);
  assert.equal((await ctx.planner.list('studyAssessments'))[0].score, 7.5);
  await run('revisar nota avaliação: Prova | 8 | 10 | Conferência', true);
  const [assessment] = await ctx.planner.list('studyAssessments');
  assert.deepEqual([assessment.score, assessment.state], [8, 'revisada']);
  const revisions = (await ctx.planner.list('auroraHistory')).filter(row => row.action === 'assessment_score');
  assert.deepEqual(revisions.map(row => [row.priorScore, row.score, row.reason]), [[null,7.5,''],[7.5,8,'Conferência']]);
  assert.equal((await ctx.planner.list('sessions')).length, 0);
});

test('retrospectiva agrupa apenas as conquistas ativas do período', async () => {
  const { achievementRetrospective } = await import('../src/planner/achievement-commands.js');
  const rows = [
    { data_conquista: '2027-04-01', categoria: 'Carreira' },
    { data_conquista: '2027-04-08', categoria: 'Carreira' },
    { data_conquista: '2027-04-09', arquivado: true, categoria: 'Estudos' },
    { data_conquista: '2027-05-01', categoria: 'Bem-estar' },
    { data_conquista: '2027-04-30' },
  ];
  const { selection, categories } = achievementRetrospective(rows, '2027-04');
  assert.equal(selection.length, 3);
  assert.deepEqual(categories, [['Carreira', 2], ['Pessoal', 1]]);
});

test('evolução usa conclusões datadas e conta apenas a versão vigente do progresso', async () => {
  const { productivitySummary, weeklyStudyTotals } = await import('../src/planner/evolution.js');
  const data = {
    goals: [{ id: 'g', state: 'arquivada', completedDay: '2027-04-02' }, { id: 'no-date', state: 'concluida' }],
    logs: [{ id: 'a', date: '2027-04-02' }, { id: 'b', date: '2027-04-02', correctionOf: 'a' }],
    projects: [],
    tasks: [{ id: 't', state: 'aberta', deadline: '2027-04-10' }, { id: 'x', state: 'cancelada', deadline: '2027-04-02' }],
    history: [{ action: 'productivity_state', entity: 'meta', transition: 'concluir', target: 'g', effective: '2027-04-02' }],
  };
  data.history.push({ ...data.history[0] });
  assert.deepEqual(productivitySummary(data, '2027-04-01', '2027-04-30'),
    { achieved: 1, progress: 1, projects: 0, tasks: 0, overdue: 1 });
  assert.deepEqual(weeklyStudyTotals([{ day: '2027-03-31', minutes: 50 }, { day: '2027-04-01', minutes: 30 },
    { day: '2027-04-02', minutes: 20 }, { day: '2027-04-06', minutes: 40 }],
    '2027-04-01', '2027-04-30'), [['2027-03-29', 50], ['2027-04-05', 40]]);
});

test('Aurora corrige e reagenda uma avaliação prevista e encerra com confirmação', async () => {
  const { ctx, run } = example();
  await run('criar curso: Formação; criar disciplina: Formação | Área; criar assunto: Área | Fundamentos');
  await run('criar avaliação: Prova | Fundamentos | 2027-03-03');
  await run('corrigir avaliação: Prova | Prova revisada');
  await assert.rejects(run('reagendar avaliação: Prova revisada | 2027-03-09'), /Confirme/);
  await run('reagendar avaliação: Prova revisada | 2027-03-09', true);
  await run('cancelar avaliação: Prova revisada', true);
  await assert.rejects(run('reagendar avaliação: Prova revisada | 2027-03-10', true), /prevista/);
  const [assessment] = await ctx.planner.list('studyAssessments');
  assert.deepEqual([assessment.name, assessment.day, assessment.state, assessment.score],
    ['Prova revisada', '2027-03-09', 'cancelada', null]);
});

test('metas mensais e anuais de leitura usam apenas conclusões únicas e datadas', async () => {
  const { ctx, run } = example();
  await run('definir meta de leitura: 2027-03 | 2; definir meta de leitura: 2027 | 12');
  await run('cadastrar livro: Primeiro; retomar livro: Primeiro; Li dez páginas hoje; Terminei esse livro e dou cinco estrelas');
  await ctx.planner.save('books', { name: 'Futuro', kind: 'livro', state: 'concluido', finished: '2027-03-21' });
  await ctx.planner.save('books', { name: 'Legado', kind: 'livro', state: 'concluido' });
  assert.match((await run('Quantos livros já li este mês?')).reads[0], /1 livro.*2027-03/);
  assert.match((await run('consultar meta de leitura: 2027-03')).reads[0], /1 de 2/);
  assert.match((await run('consultar meta de leitura: 2027')).reads[0], /1 de 12/);
  await assert.rejects(run('definir meta de leitura: 2027-03 | 3'), /Confirme/);
  await run('definir meta de leitura: 2027-03 | 3', true);
  assert.match((await run('consultar meta de leitura: 2027-03')).reads[0], /1 de 3/);
  assert.equal((await ctx.planner.list('readingGoals')).length, 2);
});

test('vínculo de leitura referencia um hábito ativo e não cria marcação por inferência', async () => {
  const { ctx, run } = example();
  ctx.enabledModules.push('habitos');
  ctx.store = { list: async table => {
    assert.equal(table, 'habitos');
    return [{ id: 'habito-ficticio', nome: 'Leitura diária', ativo: true }];
  } };
  await run('cadastrar livro: Livro vinculado');
  await run('vincular hábito de leitura: Livro vinculado | Leitura diária');
  assert.equal((await ctx.planner.list('books'))[0].habitId, 'habito-ficticio');
  const repeat = await run('vincular hábito de leitura: Livro vinculado | Leitura diária');
  assert.match(repeat.reads[0], /já está salvo/);
});

test('planejamento de estudos exige duração e aprovação, respeita Agenda e detecta conflito', async () => {
  const { ctx, run } = example();
  ctx.enabledModules.push('agenda');
  ctx.today = '2027-03-01';
  ctx.now = () => new Date('2027-03-01T12:00:00Z');
  const events = [{ id:'trabalho', inicio:'2027-03-01T21:00:00Z', fim:'2027-03-01T22:00:00Z', status:'agendado' }];
  ctx.store = { list: async () => events };
  await run('criar curso: Curso; criar disciplina: Curso | Área; criar assunto: Área | Tema; criar aula: Tema | Aula pendente');
  await run('Tenho duas horas livres por dia para estudar.', true);
  await assert.rejects(run('Organize minhas aulas e revisões desta semana.'), /horários/);
  await run('disponibilidade de estudo: seg,ter | 18:00 | 21:00', true);
  await run('detalhar estudo: Aula pendente | 40 | 2027-03-02 | alta', true);
  await run('Hoje tenho apenas 40 minutos disponíveis.', true);
  const draft = await prepareBatch(ctx, 'Organize minhas aulas e revisões desta semana.');
  assert.match(draft.steps[0], /Aula pendente.*40 min.*2027-03-02.*19:00/);
  assert.match(draft.reads[0], /Tema.*informe a duração/);
  await assert.rejects(executeBatch(ctx.planner, draft), /Confirme/);
  events.push({ id:'compromisso', inicio:'2027-03-01T22:00:00Z', fim:'2027-03-01T23:00:00Z', status:'agendado' });
  await assert.rejects(executeBatch(ctx.planner, draft, true), /Agenda mudou/);
  await run('Organize minhas aulas e revisões desta semana.', true);
  const [lesson] = (await ctx.planner.list('topics')).filter(row => row.name === 'Aula pendente');
  assert.equal(lesson.studyBlock.start,'2027-03-01T23:00:00.000Z');
  assert.equal((await ctx.planner.list('sessions')).length,0);
});

test('Carreira mantém uma meta, um assunto e um lembrete por prazo', async () => {
  const { ctx, run } = example();
  ctx.enabledModules.push('metas');
  await run('criar curso: Formação; criar disciplina: Formação | Área; criar assunto: Área | Fundamentos');
  const goal = await ctx.planner.save('goals',{name:'Meta fictícia'});
  await run('cadastrar carreira: Entrevista | Seleção fictícia | Organização fictícia');
  await run('vincular carreira: Seleção fictícia | Meta | Meta fictícia');
  await run('vincular carreira: Seleção fictícia | Estudo | Fundamentos');
  await run('definir prazo de carreira: Seleção fictícia | 2027-03-09',true);
  await assert.rejects(run('lembrar prazo de carreira: Seleção fictícia | 15:00'),/Confirme/);
  await run('lembrar prazo de carreira: Seleção fictícia | 15:00',true);
  await run('definir prazo de carreira: Seleção fictícia | 2027-03-10',true);
  const [career] = await ctx.planner.list('careerRecords');
  assert.equal(career.goal,goal.id);
  assert.ok(career.topic);
  assert.deepEqual((await ctx.planner.list('reminders')).map(row => row.date), ['2027-03-10']);
  await run('arquivar carreira: Seleção fictícia',true);
  assert.equal((await ctx.planner.list('reminders'))[0].archived,true);
});

test('planejamento mantém a data mínima da revisão espaçada e resolve prova referida unicamente', async () => {
  const { ctx, run } = example();
  ctx.enabledModules.push('agenda');
  ctx.today = '2027-03-01';
  ctx.now = () => new Date('2027-03-01T12:00:00Z');
  ctx.store = { list: async () => [] };
  await run('criar curso: Curso; criar disciplina: Curso | Área; criar assunto: Área | Tema; criar atividade: Tema | Prática');
  await run('Estudei uma hora de Tema hoje.');
  await run('programar revisões: Tema | 1',true);
  await run('criar avaliação: Prova única | Tema | 2027-03-09');
  await run('disponibilidade de estudo: seg,qua | 18:00 | 20:00',true);
  await run('detalhar estudo: Revisar Tema | 40',true);
  const draft = await prepareBatch(ctx,'Tenho uma prova na próxima semana. Priorize essa matéria.');
  assert.match(draft.steps.join(' '),/Revisar Tema.*40 min.*2027-03-03 às 18:00/);
  await executeBatch(ctx.planner,draft,true);
  const [review] = await ctx.planner.list('reminders');
  assert.deepEqual([review.studyReviewDay,review.date,review.time],['2027-03-02','2027-03-03','18:00']);
});

test('Biblioteca recebe metadados, resenha e citações privadas em comandos de edição', async () => {
  const { ctx, run } = example();
  await run('cadastrar livro: Livro fictício');
  await run('editar livro: Livro fictício | autor=Autoria fictícia | gênero=Crônica | formato=Áudio');
  assert.match((await run('consultar livro: Livro fictício')).reads[0],/Autoria fictícia.*Crônica/);
  await run('resenhar livro: Livro fictício | Primeira resenha');
  await assert.rejects(run('resenhar livro: Livro fictício | Segunda resenha'),/Confirme/);
  await run('resenhar livro: Livro fictício | Segunda resenha',true);
  await run('citar livro: Livro fictício | Frase fictícia | 4');
  await assert.rejects(run('citar livro: Livro fictício | Frase fictícia | 4'),/já está registrada/);
  assert.match((await run('consultar citações do livro: Livro fictício')).reads[0],/Frase fictícia · pág. 4/);
  assert.equal((await ctx.planner.list('books'))[0].review,'Segunda resenha');
});

test('candidatura agrega entrevistas e retornos sem fundir históricos', async () => {
  const { ctx, run } = example();
  await run('cadastrar carreira: Candidatura | Processo fictício');
  await run('cadastrar carreira: Entrevista | Primeira etapa; cadastrar carreira: Retorno | Retorno fictício');
  await run('vincular carreira: Primeira etapa | Processo | Processo fictício');
  await run('vincular carreira: Retorno fictício | Processo | Processo fictício');
  const process = (await ctx.planner.list('careerRecords')).find(row => row.name === 'Processo fictício');
  assert.equal((await ctx.planner.list('careerRecords')).filter(row => row.parentCareerId === process.id).length,2);
  await run('arquivar carreira: Retorno fictício',true);
  const { reads } = await run('consultar carreira: Processo fictício');
  assert.match(reads.join(' '),/Primeira etapa.*Entrevista.*Retorno fictício.*Arquivado/);
  await assert.rejects(run('vincular carreira: Processo fictício | Processo | Processo fictício'),/Associe/);
});

test('o limite do dia vale para todas as janelas, com edição e remoção independentes', async () => {
  const { ctx, run } = example();
  ctx.enabledModules.push('agenda');
  ctx.today = '2027-03-01';
  ctx.now = () => new Date('2027-03-01T10:00:00Z');
  ctx.store = { list:async () => [] };
  await run('criar curso: Curso; criar disciplina: Curso | Área; criar assunto: Área | Tema; criar aula: Tema | Aula A; criar aula: Tema | Aula B');
  await run('disponibilidade de estudo: seg | 08:00 | 10:00',true);
  await run('disponibilidade de estudo: seg | 18:00 | 20:00',true);
  await assert.rejects(run('disponibilidade de estudo: seg | 09:00 | 10:40',true),/sobrepõe/);
  await run('detalhar estudo: Aula A | 40 | 2027-03-01; detalhar estudo: Aula B | 40 | 2027-03-01',true);
  await run('Hoje tenho apenas 40 minutos disponíveis.',true);
  const plan = await prepareBatch(ctx,'Organize minhas aulas e revisões desta semana.');
  assert.equal(plan.changes.length,1);
  assert.match(plan.steps[0],/08:00/);
  assert.match(plan.reads.join(' '),/Aula B.*sem horário compatível/);
  await run('remover disponibilidade de estudo: seg | 08:00',true);
  const next = await prepareBatch(ctx,'Organize minhas aulas e revisões desta semana.');
  assert.match(next.steps[0],/18:00/);
});

test('backup valida disponibilidade e blocos sem permitir objetos arbitrários', async () => {
  const { ctx, run } = example();
  ctx.enabledModules.push('agenda');
  ctx.today = '2027-03-01';
  ctx.now = () => new Date('2027-03-01T10:00:00Z');
  ctx.store = { list:async () => [] };
  await run('criar curso: Curso; criar disciplina: Curso | Área; criar assunto: Área | Tema');
  await run('disponibilidade de estudo: seg | 18:00 | 20:00',true);
  await run('detalhar estudo: Tema | 40',true);
  await run('Organize minhas aulas e revisões desta semana.',true);
  const backup = await ctx.planner.exportBackup();
  assert.ok(await ctx.planner.inspectBackup(JSON.stringify(backup)));
  backup.records.studyPlanning[0].windows.seg[0].extra = { content:'inválido' };
  await assert.rejects(ctx.planner.inspectBackup(JSON.stringify(backup)),/Formato interno/);
});

test('correção e arquivo de citação mantêm os textos anteriores na trilha', async () => {
  const { ctx, run } = example();
  await run('cadastrar livro: Livro fictício; citar livro: Livro fictício | Original | 4');
  await assert.rejects(run('corrigir citação de livro: Livro fictício | Original | Corrigida'),/Confirme/);
  await run('corrigir citação de livro: Livro fictício | Original | Corrigida',true);
  assert.match((await run('consultar citações do livro: Livro fictício')).reads[0],/Corrigida · pág. 4/);
  await run('arquivar citação de livro: Livro fictício | Corrigida',true);
  assert.match((await run('consultar citações do livro: Livro fictício')).reads[0],/Sem citações/);
  const history = (await ctx.planner.list('auroraHistory')).filter(row => row.action?.startsWith('quote_'));
  assert.deepEqual(history.map(row => row.text),['Original','Corrigida']);
});

test('balanços mistos usam a mesma janela anterior e distinguem correção, ausência e conclusão', async () => {
  const { evolutionComparison, comparisonLines } = await import('../src/planner/evolution.js');
  const today = '2027-04-16';
  const data = {
    goals:[{id:'g',completedDay:today}], projects:[{id:'p',completedDay:today}], tasks:[],
    logs:[{id:'a',date:today},{id:'b',date:today,correctionOf:'a'}],
    history:[{action:'study_day_missed',effective:today},{action:'study_day_missed',effective:'2027-04-15'}],
    sessions:[{day:today,minutes:45}], books:[{kind:'livro',state:'concluido',finished:today}],
    wins:[{data_conquista:today},{data_conquista:today,arquivado:true}], career:[{date:today}],
  };
  for (const period of ['dia','semana','mes','trimestre','ano']) {
    const report = evolutionComparison(data,today,period);
    for (const key of ['achieved','progress','projects','books','wins','career']) assert.equal(report.current[key],1);
    assert.equal(report.current.minutes,45);
    assert.equal(report.current.missed,period === 'dia' ? 0 : 1);
    assert.match(comparisonLines(report,['metas'])[0],/sem registros/);
    const older = report.prior.end;
    const withPrevious = evolutionComparison({
      ...data, goals:[...data.goals,{id:'older-g',completedDay:older}],
      projects:[...data.projects,{id:'older-p',completedDay:older}],
      sessions:[...data.sessions,{day:older,minutes:20}],
      wins:[...data.wins,{data_conquista:older}],
      books:[...data.books,{kind:'livro',state:'concluido',finished:older}],
      career:[...data.career,{date:older}],
    },today,period);
    assert.equal(withPrevious.previous.achieved,1);
    assert.equal(withPrevious.previous.projects,1);
    assert.equal(withPrevious.previous.minutes,20);
    assert.equal(withPrevious.previous.books,1);
    assert.equal(withPrevious.previous.wins,1);
    assert.equal(withPrevious.previous.career,1);
    assert.match(comparisonLines(withPrevious,['estudos']).join(' '),/20 min.*Carreira.*1 registro/);
  }
});

test('trabalho alternado, compromisso imprevisto e limite de hoje deixam pendências explícitas', async () => {
  const { ctx, run } = example();
  const { agendaRule } = await import('../src/planner/agenda-rules.js');
  ctx.enabledModules.push('agenda');
  ctx.today = '2027-03-01';
  ctx.now = () => new Date('2027-03-01T10:00:00Z');
  const agenda = [
    {id:'imprevisto',inicio:'2027-03-02T21:00:00Z',fim:'2027-03-02T22:00:00Z',status:'agendado'},
    {id:'sabado',inicio:'2027-03-06T15:00:00Z',dia_inteiro:true,status:'agendado'},
  ];
  ctx.store = {list:async () => agenda};
  await ctx.planner.save('agendaRules', agendaRule({titulo:'Turno alternado',inicio:'2027-03-01T21:00:00Z',
    fim:'2027-03-01T23:00:00Z'},ctx.zone,{frequency:'diaria',interval:2}));
  await run('criar curso: Curso; criar disciplina: Curso | Área; criar assunto: Área | Tema; criar aula: Tema | Aula nova');
  await run('Estudei uma hora de Tema hoje.');
  await run('programar revisões: Tema | 1',true);
  await run('disponibilidade de estudo: seg,ter,qua,sab | 18:00 | 20:00',true);
  await run('Hoje tenho apenas 40 minutos disponíveis.',true);
  await run('detalhar estudo: Aula nova | 70 | 2027-03-02; detalhar estudo: Revisar Tema | 50 | 2027-03-06',true);
  const plan = await prepareBatch(ctx,'Organize minhas aulas e revisões desta semana.');
  assert.match(plan.steps.join(' '),/Revisar Tema.*2027-03-02 às 19:00/);
  assert.match(plan.reads.join(' '),/Aula nova.*sem horário compatível/);
  assert.match(plan.reads.join(' '),/Disponibilidade insuficiente/);
  assert.equal(plan.changes.some(change => change.fields.studyDeadline),false);
  assert.equal(plan.changes.some(change => change.kind === 'sessions'),false);
});
