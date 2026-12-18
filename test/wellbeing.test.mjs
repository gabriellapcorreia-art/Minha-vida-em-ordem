import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanner } from '../src/planner/store.js';
import { habitSummary, periodStart, weeklyReviewWindow } from '../src/planner/evolution.js';
import { makeCalendar, reminderOccurs } from '../src/planner/reminder-rules.js';
import { applyPlan, interpretPlan } from '../src/planner/aurora-plan.js';
import { annualNext, wishForecast } from '../src/planner/wellbeing.js';

function memory(owner, map = new Map()) {
  return createPlanner({ getItem: key => map.get(key), setItem: (key, item) => map.set(key, item) }, async () => owner, null);
}

test('evolução distingue ausência, falta explícita e item não programado', () => {
  const habits = [{ id: 'x', ativo: true, created_at: '2027-03-01T10:00:00Z' }];
  const records = [
    { habito_id: 'x', data: '2027-03-02', status: 'concluido' },
    { habito_id: 'x', data: '2027-03-03', status: 'nao_concluido' },
    { habito_id: 'x', data: '2027-03-04', status: 'nao_programado' },
  ];
  assert.deepEqual(habitSummary(habits, records, '2027-03-01', '2027-03-04', 'UTC'),
    { concluido: 1, nao_concluido: 1, nao_programado: 1, nao_registrado: 1 });
  assert.equal(periodStart('2027-03-07', 'semana'), '2027-03-01');
  assert.equal(periodStart('2027-03-07', 'ano'), '2027-01-01');
});

test('lembretes respeitam intervalo, recorrência e exportam calendário sem dados pessoais', () => {
  const item = { id: '00000000-0000-4000-8000-000000000001', name: 'Registro sensível fictício', date: '2027-01-31',
    time: '08:30', end: '2027-03-31', frequency: 'mensal' };
  assert.equal(reminderOccurs(item, '2027-02-28'), false);
  assert.equal(reminderOccurs(item, '2027-03-31'), true);
  assert.equal(reminderOccurs(item, '2027-05-31'), false);
  const calendar = makeCalendar(item, new Date('2027-01-01T00:00:00Z'));
  assert.match(calendar, /RRULE:FREQ=MONTHLY;UNTIL=20270331T235959/);
  assert.match(calendar, /DTSTART:20270131T083000/);
  assert.match(calendar, /CLASS:PRIVATE/);
  assert.doesNotMatch(calendar, /Registro sensível/);
  assert.equal(annualNext('2024-02-29', '2027-01-02'), '2028-02-29');
});

test('backup da conta é idempotente, rejeita conta diferente e URLs ativas', async () => {
  const origin = memory('a');
  await origin.saveDay('2027-02-02', { morning: 'Prioridade fictícia' });
  await origin.saveDay('2027-02-02', { night: 'Reflexão fictícia' });
  const snapshot = await origin.exportBackup();
  const raw = JSON.stringify(snapshot);
  const clean = memory('a');
  assert.equal(await clean.inspectBackup(raw), 1);
  assert.deepEqual(await clean.restoreBackup(raw), { added: 1, skipped: 0 });
  assert.deepEqual(await clean.restoreBackup(raw), { added: 0, skipped: 1 });
  assert.equal((await clean.list('rituais'))[0].night, 'Reflexão fictícia');
  await assert.rejects(memory('b').restoreBackup(raw), /desta conta/);
  snapshot.records.documentos = [{ id: '00000000-0000-4000-8000-000000000001', reference: 'javascript:alert(1)' }];
  await assert.rejects(clean.restoreBackup(JSON.stringify(snapshot)), /HTTP/);
});

test('Aurora exige confirmação e grava histórico sem conteúdo privado uma única vez', async () => {
  const ctx = { planner: memory('a'), today: '2027-02-02', enabledModules: ['pessoal'] };
  const action = interpretPlan('registrar reflexão: texto fictício');
  await assert.rejects(applyPlan(ctx, action), /Confirme/);
  assert.deepEqual(await ctx.planner.list('diario'), []);
  await applyPlan(ctx, action, true);
  await applyPlan(ctx, action, true);
  assert.equal((await ctx.planner.list('diario')).length, 1);
  const history = await ctx.planner.list('auroraHistory');
  assert.equal(history.length, 1);
  assert.doesNotMatch(JSON.stringify(history), /texto fictício/);
});

test('mudar a data de um desejo atualiza a mesma previsão', async () => {
  const ctx = { planner: memory('a') };
  const row = { id: 'desejo', name: 'Item fictício', due: '2027-02-02', value: 19 };
  await wishForecast(ctx, row);
  await wishForecast(ctx, { ...row, due: '2027-03-05' });
  const items = await ctx.planner.list('movimentacoes');
  assert.equal(items.length, 1);
  assert.equal(items[0].date, '2027-03-05');
  await ctx.planner.save('movimentacoes', { status: 'realizado' }, items[0].id);
  await assert.rejects(wishForecast(ctx, row), /liquidado/);
});

test('revisão semanal compara apenas os dias transcorridos e separa a próxima semana',()=>{
  assert.deepEqual(weeklyReviewWindow('2027-01-01'),{start:'2026-12-28',end:'2027-01-01',complete:false,nextStart:'2027-01-04',nextEnd:'2027-01-10'});
  assert.deepEqual(weeklyReviewWindow('2027-01-03'),{start:'2026-12-28',end:'2027-01-03',complete:true,nextStart:'2027-01-04',nextEnd:'2027-01-10'});
});
