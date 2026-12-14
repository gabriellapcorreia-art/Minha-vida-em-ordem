import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanner } from '../src/planner/store.js';
import { prepareBatch, executeBatch } from '../src/planner/aurora-executor.js';

function fixture() {
  const data = new Map();
  const planner = createPlanner({ getItem: key => data.get(key), setItem: (key,value) => data.set(key,value) },
    async () => 'exemplo', null);
  return { planner, today: '2027-02-01', zone: 'America/Sao_Paulo', enabledModules: ['metas','projetos'] };
}

test('Aurora cria e liga meta, projeto e tarefa num lote e distingue cálculo de registro', async () => {
  const ctx = fixture();
  const run = async (text, approved = false) => executeBatch(ctx.planner, await prepareBatch(ctx,text), approved);
  await run('criar projeto: Feira | orçamento=120,50; criar meta: Projeto pronto | cálculo=projetos | projetos=Feira; criar tarefa: Feira | Confirmar horário');
  assert.match((await run('consultar meta: Projeto pronto')).reads[0], /calculado · 0 de 1 tarefas/);
  await assert.rejects(run('concluir projeto: Feira', true), /tarefas em aberto/);
  await run('concluir tarefa: Feira | Confirmar horário');
  await run('concluir projeto: Feira', true);
  assert.match((await run('consultar meta: Projeto pronto')).reads[0], /calculado · 1 de 1 tarefas/);
  await run('criar meta: Páginas | alvo=50 | unidade=páginas; progresso meta: Páginas | valor=12');
  assert.match((await run('consultar meta: Páginas')).reads[0], /informado · 12 de 50 páginas/);
});

test('mudança importante exige confirmação e preserva dependências', async () => {
  const ctx = fixture();
  const run = async (text, approved = false) => executeBatch(ctx.planner, await prepareBatch(ctx,text), approved);
  await run('criar projeto: Feira; criar tarefa: Feira | Inscrição; criar tarefa: Feira | Pagamento | depende de=Inscrição');
  await assert.rejects(run('concluir tarefa: Feira | Pagamento'), /dependências/);
  await assert.rejects(run('corrigir projeto: Feira | prazo=amanhã'), /Confirme/);
  await run('corrigir projeto: Feira | prazo=amanhã', true);
  await run('pausar projeto: Feira; reativar projeto: Feira');
  assert.equal((await ctx.planner.list('projects'))[0].deadline, '2027-02-02');
});

test('rascunho de etapas não grava antes de aprovação e não inventa prazos', async () => {
  const ctx = fixture();
  const add = await prepareBatch(ctx, 'criar meta: Evento');
  await executeBatch(ctx.planner, add);
  const plan = await prepareBatch(ctx, 'planejar meta: Evento | projeto=Roteiro | etapas=Listar recursos, Confirmar espaço');
  await assert.rejects(executeBatch(ctx.planner, plan), /Confirme/);
  assert.equal((await ctx.planner.list('projects')).length, 0);
  await executeBatch(ctx.planner, plan, true);
  const [first, second] = await ctx.planner.list('tasks');
  assert.equal(first.deadline, '');
  assert.equal(second.owner, '');
  assert.deepEqual(second.dependencies, [first.id]);
});

test('meta por hábitos usa datas registradas e balanço só conta conclusões datadas', async () => {
  const ctx = fixture();
  ctx.enabledModules.push('habitos');
  ctx.store = { list: async kind => kind === 'habitos' ? [{ id: 'h1', nome: 'Leitura' }] :
    [{ habito_id: 'h1', data: ctx.today, status: 'concluido' }, { habito_id: 'h1', data: ctx.today, status: 'concluido' }] };
  const run = async text => executeBatch(ctx.planner, await prepareBatch(ctx,text), true);
  await run('criar meta: Constância | cálculo=hábitos | hábitos=Leitura | alvo=8');
  assert.match((await run('consultar meta: Constância')).reads[0], /calculado · 1 de 8 registros/);
  await run('concluir meta: Constância');
  assert.match((await run('balanço anual de metas')).reads[0], /1 conclusão\(ões\) datada\(s\)/);
});

test('correção retroativa acrescenta trilha e conserva o progresso atual de data posterior', async () => {
  const ctx = fixture();
  const run = async (text, today, approved = false) => executeBatch(ctx.planner, await prepareBatch({ ...ctx, today },text), approved);
  await run('criar meta: Páginas | alvo=50; progresso meta: Páginas | valor=12', '2027-02-01');
  await run('progresso meta: Páginas | valor=25', '2027-02-03');
  const correction = 'corrigir progresso da meta: Páginas | data=2027-02-01 | valor=10 | motivo=Contagem conferida';
  await assert.rejects(run(correction, '2027-02-03'), /Confirme/);
  await run(correction, '2027-02-03', true);
  const history = await ctx.planner.list('progress');
  assert.equal(history[2].correctionOf, history[0].id);
  assert.equal(history[0].value, 12);
  assert.match((await run('consultar meta: Páginas', '2027-02-03')).reads[0], /informado · 25 de 50/);
});

test('replanejamento exclui dia ocupado, respeita dependência e bloqueia orçamento excedido', async () => {
  const { proposeProjectReplan } = await import('../src/planner/project-replan.js');
  const project = { id: 'p', deadline: '2027-02-07', budget: 10 };
  const tasks = [
    { id: 'original', project: 'p', state: 'aberta', deadline: '2027-01-30', cost: 4 },
    { id: 'dependent', project: 'p', state: 'aberta', deadline: '2027-01-30', priority: 'alta', cost: 6, dependencies: ['original'] },
  ];
  const input = { project, tasks, today: '2027-02-01', zone: 'America/Sao_Paulo', hour: '10:00', minutes: 30,
    agenda: [{ status: 'agendado', inicio: '2027-02-02T15:00Z', dia_inteiro: true }] };
  assert.deepEqual(proposeProjectReplan(input).moves.map(row => [row.task.id,row.day]),
    [['original','2027-02-03'],['dependent','2027-02-04']]);
  assert.equal(proposeProjectReplan({ ...input, project: { ...project, budget: 9 } }).moves.length, 0);
});

test('histórico identifica original e correção mesmo com intervalo parcial', async () => {
  const { goalHistory } = await import('../src/planner/goals.js');
  const data = [{ id: 'a', date: '2027-02-01' }, { id: 'b', date: '2027-02-03', correctionOf: 'a' }];
  assert.equal(goalHistory(data, '2027-02-01','2027-02-01')[0].label, 'Original · substituído');
  assert.equal(goalHistory(data, '2027-02-03')[0].label, 'Correção');
});

test('despesas efetivas não são somadas duas vezes ao custo previsto', async () => {
  const { proposeProjectReplan } = await import('../src/planner/project-replan.js');
  const input = { project: { id: 'p', budget: 100 }, tasks: [{ id: 't', project: 'p', state: 'aberta', deadline: '2027-01-31', cost: 90 }],
    agenda: [], today: '2027-02-01', zone: 'America/Sao_Paulo', hour: '14:00', minutes: 30 };
  assert.equal(proposeProjectReplan({ ...input, expenses: [{ value: 90 }] }).moves.length, 1);
  assert.equal(proposeProjectReplan({ ...input, expenses: [{ value: 101 }] }).moves.length, 0);
});

test('meta física usa dias com treino realizado e preserva ausência de dados do módulo oculto', async () => {
  const ctx = {...fixture(),enabledModules:['metas','fitness']};
  const run = async (command,scope = ctx) => executeBatch(ctx.planner,await prepareBatch(scope,command));
  await run('criar meta: Frequência fictícia | cálculo=treinos | alvo=3');
  for (const [status,date] of [['realizado',ctx.today],['realizado',ctx.today],['previsto',ctx.today],['cancelado',ctx.today],['realizado','2027-01-28']]) {
    await ctx.planner.save('treinos',{name:'Registro fictício',status,date});
  }
  assert.match((await run('consultar meta: Frequência fictícia')).reads[0],/calculado · 1 de 3 dias de treino/);
  assert.match((await run('consultar meta: Frequência fictícia',{...ctx,enabledModules:['metas']})).reads[0],/Ative Fitness/);
});
