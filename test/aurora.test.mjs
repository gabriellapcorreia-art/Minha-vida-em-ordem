import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanner } from '../src/planner/store.js';
import { prepareBatch, executeBatch } from '../src/planner/aurora-executor.js';
import { runAuroraCheck, defaultAlerts, checkWindow } from '../src/planner/aurora-monitor.js';
import { interpretPlan, applyPlan } from '../src/planner/aurora-plan.js';

function memory(owner, rows) {
  const storage = { getItem: key => rows.get(key), setItem: (key, value) => rows.set(key, value) };
  return createPlanner(storage, async () => owner, null);
}
const fixture = () => ({
  planner: memory('a', new Map()), today: '2027-03-04', zone: 'UTC',
  enabledModules: ['fitness', 'financeiro', 'beleza', 'lembretes', 'biblioteca', 'habitos', 'estudos', 'pessoal'],
});

test('lote misto confirma primeiro, executa atomicamente, deduplica e permite desfazer', async () => {
  const ctx = fixture();
  const plan = await prepareBatch(ctx, 'registrar hidratação 250 ml; registrar despesa 12,50 reais: Material');
  const sensitive = await prepareBatch(ctx, 'registrar reflexão: Texto fictício');
  await assert.rejects(executeBatch(ctx.planner, sensitive), /Confirme/);
  assert.deepEqual(await ctx.planner.list('hidratacao'), []);
  assert.deepEqual(await executeBatch(ctx.planner, plan), { applied: 2, duplicate: false });
  assert.equal((await ctx.planner.list('movimentacoes'))[0].value, 12.5);
  assert.deepEqual(await executeBatch(ctx.planner, plan), { applied: 0, duplicate: true });
  await ctx.planner.undoAurora(plan.id);
  assert.deepEqual(await ctx.planner.list('hidratacao'), []);
  assert.deepEqual(await ctx.planner.list('movimentacoes'), []);
  await assert.rejects(ctx.planner.undoAurora(plan.id), /indisponível/);
});

test('lote rejeita instrução desconhecida, conflitos posteriores e operações proibidas', async () => {
  const ctx = fixture();
  await assert.rejects(prepareBatch(ctx, 'registrar hidratação 250 ml; pagar conta'), /Nenhuma operação/);
  assert.deepEqual(await ctx.planner.list('hidratacao'), []);
  const book = await ctx.planner.save('books', { kind: 'livro', name: 'Livro fictício', current: 1, pages: 20 });
  const plan = await prepareBatch(ctx, 'registrar hidratação 250 ml; atualizar leitura: Livro fictício página 10');
  await ctx.planner.save('books', { current: 6 }, book.id);
  await assert.rejects(executeBatch(ctx.planner, plan), /mudou/);
  assert.deepEqual(await ctx.planner.list('hidratacao'), []);
  const retry = await prepareBatch(ctx, 'atualizar leitura: Livro fictício página 10');
  await executeBatch(ctx.planner, retry);
  await ctx.planner.save('books', { current: 12 }, book.id);
  await assert.rejects(ctx.planner.undoAurora(retry.id), /posteriores/);
  assert.equal((await ctx.planner.list('books'))[0].current, 12);
});

test('planejamento aprovado registra rotina, horário e recorrência juntos', async () => {
  const ctx = fixture();
  const plan = await prepareBatch(ctx, 'planejar autocuidado: Rotina fictícia amanhã às 20h30 semanalmente');
  assert.equal(plan.requiresConfirmation, true);
  await executeBatch(ctx.planner, plan, true);
  const [care] = await ctx.planner.list('cuidados');
  const [reminder] = await ctx.planner.list('reminders');
  assert.equal(reminder.source, 'cuidados:' + care.id);
  assert.equal(reminder.date, '2027-03-05');
  assert.equal(reminder.time, '20:30');
  assert.equal(reminder.frequency, 'semanal');
});

test('verificação sem conversa respeita horário, limites e deduplicação', async () => {
  const ctx = fixture();
  ctx.store = { list: async kind => kind === 'habitos_registros' ? [{ data: '2027-03-03', status: 'nao_registrado' }] : [] };
  const prefs = { ...defaultAlerts, enabled: true, areas: ['financas','habitos'], budget: 100, habit: 1 };
  await ctx.planner.save('auroraPreferences', prefs);
  await ctx.planner.save('movimentacoes', { date: '2027-03-03', type: 'despesa', status: 'realizado', value: 81 });
  assert.equal(checkWindow(new Date('2027-03-04T08:59:00Z'), 'UTC', prefs), null);
  assert.equal(await runAuroraCheck(ctx, new Date('2027-03-04T09:00:00Z')), true);
  assert.equal(await runAuroraCheck(ctx, new Date('2027-03-04T09:05:00Z')), false);
  await runAuroraCheck(ctx, new Date('2027-03-05T09:05:00Z'));
  const windows = await ctx.planner.list('auroraAlerts');
  assert.match(windows[0].alerts[0], /81%/);
  assert.equal(windows[0].alerts.length, 1);
  assert.deepEqual(windows[1].alerts, []);
});

test('memória pode ser corrigida e excluída somente na conta de origem', async () => {
  const rows = new Map();
  const A = memory('a', rows);
  const B = memory('b', rows);
  const row = await A.save('auroraMemory', { name: 'Fictícia', category: 'preferencia', note: 'Texto fictício' });
  assert.deepEqual(await B.list('auroraMemory'), []);
  await assert.rejects(B.forgetAurora(row.id), /indisponível/);
  await A.save('auroraMemory', { note: 'Corrigida' }, row.id);
  assert.equal((await A.list('auroraMemory'))[0].note, 'Corrigida');
  await A.forgetAurora(row.id);
  assert.deepEqual(await A.list('auroraMemory'), []);
});

test('balanços agregam dados sem transformar ausência de hábito em falha', async () => {
  const ctx = fixture();
  ctx.store = { list: async () => [] };
  await ctx.planner.save('sessions', { day: '2027-03-02', minutes: 50 });
  const result = await applyPlan(ctx, interpretPlan('balanço mensal'));
  assert.match(result, /Hábitos sem registro/);
  assert.match(result, /50 min de estudo/);
});


test('Aurora reconhece retrospectivas informais e ancora ontem na data da conta', async () => {
  const {interpretPlan,applyPlan} = await import('../src/planner/aurora-plan.js');
  assert.equal(interpretPlan('Aurora, como foi essa semana?').period,'semanal');
  assert.equal(interpretPlan('Como foi o mês?').period,'mensal');
  const ctx = { today:'2027-01-01',zone:'America/Sao_Paulo',enabledModules:['fitness'],
    planner:{list:async name => name === 'hidratacao' ? [{date:'2026-12-31',volume:250},{date:'2027-01-01',volume:400}] : []} };
  const answer = await applyPlan(ctx,interpretPlan('Aurora, como foi ontem?'));
  assert.match(answer,/2026-12-31.*250 ml/);
  assert.doesNotMatch(answer,/400 ml/);
});


test('Aurora pluraliza os totais do dia com base nos registros existentes', async () => {
  const ctx = {today:'2027-03-04',zone:'UTC',enabledModules:['agenda','habitos','checklists'],
    planner:{list:async () => []}};
  const lists = {agenda:[{inicio:'2027-03-04T09:00:00Z',status:'agendado'}],
    habitos_registros:[{data:'2027-03-04',status:'concluido'}]};
  ctx.store = {list:async name => lists[name] ?? []};
  const action = interpretPlan('resumo de hoje');
  const singular = await applyPlan(ctx,action);
  assert.match(singular,/1 compromisso hoje.*1 hábito concluído.*0 itens marcados/);
  lists.agenda.push({inicio:'2027-03-04T10:00:00Z',status:'concluido'});
  const plural = await applyPlan(ctx,action);
  assert.match(plural,/2 compromissos hoje/);
  assert.doesNotMatch(plural,/\((?:s|ns)\)/);
});

test('compromisso criado sem revisão explícita permite desfazer lote misto apenas na revisão inicial', async () => {
  for (const edited of [false,true]) {
    let records = {};
    let appointment;
    let mixedWrites = 0;
    const repository = {
      read: async () => ({ revision: mixedWrites, records: structuredClone(records) }),
      readLegacy: async () => structuredClone(appointment),
      async commitMixed(_owner,_revision,_operation,next,[action]) {
        assert.deepEqual(action.before,appointment ?? null);
        appointment = { revisao_origem:0,...appointment,...action.fields };
        records = structuredClone(next);
        mixedWrites++;
        return true;
      },
    };
    const planner = createPlanner(null,async () => 'ficticia',null,repository);
    const ctx = { ...fixture(), planner, enabledModules:['agenda','financeiro'], store:{list:async()=>[]} };
    const plan = await prepareBatch(ctx,'marcar revisão fictícia amanhã às 14h; gastei 12 reais com caderno');
    assert.equal(Object.hasOwn(plan.legacy[0].fields,'revisao_origem'),false);
    assert.equal((await executeBatch(planner,plan,true)).applied,2);
    if (edited) {
      appointment.revisao_origem++;
      await assert.rejects(planner.undoAurora(plan.id),/alterações posteriores/);
      assert.equal((await planner.list('movimentacoes')).length,1);
      assert.equal(mixedWrites,1);
    } else {
      await planner.undoAurora(plan.id);
      assert.equal(appointment.status,'cancelado');
      assert.equal(appointment.arquivado,true);
      assert.deepEqual(await planner.list('movimentacoes'),[]);
      assert.equal(mixedWrites,2);
    }
  }
});
