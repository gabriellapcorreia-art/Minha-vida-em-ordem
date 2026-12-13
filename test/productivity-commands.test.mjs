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
