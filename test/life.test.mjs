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
