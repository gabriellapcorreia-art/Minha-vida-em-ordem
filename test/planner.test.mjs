import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanner } from '../src/planner/store.js';
import { bookProgress, safeLink, goalProgress, taskDependency, eventOnDay } from '../src/planner/rules.js';
import { syncTaskEvent } from '../src/planner/projects.js';
import { studyMetrics } from '../src/planner/studies.js';

test('planejador isola contas, mantém registros e deduplica marcações diárias', async () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const a = createPlanner(storage, async () => 'A', null);
  const b = createPlanner(storage, async () => 'B', null);
  const list = await a.save('checklists', { name: 'Rotina' });
  const item = await a.save('checklistItems', { list: list.id, kind: 'manual', name: 'Item' });
  await a.mark(item.id, '2027-01-02', true);
  await a.mark(item.id, '2027-01-02', false);
  assert.deepEqual(await a.list('checklistMarks'), [{ item: item.id, date: '2027-01-02', done: false }]);
  assert.deepEqual(await b.list('checklists'), []);
  await assert.rejects(b.mark(item.id, '2027-01-02', false), /indisponível/);
  await assert.rejects(b.save('checklists', { name: 'Outra' }, list.id), /indisponível/);
});

test('metas calculam o indicador escolhido e preservam o valor lançado', () => {
  const ctx = { today: '2027-03-01', logs: [{ goal: 'm', value: 4 }, { goal: 'm', value: 5 }],
    tasks: [{ project: 'p', state: 'concluida' }, { project: 'p', state: 'arquivada' }, { project: 'p', state: 'aberta' }],
    habits: [{ id: 'h' }], records: [
      { habito_id: 'h', data: '2027-01-02', status: 'concluido' },
      { habito_id: 'h', data: '2027-01-02', status: 'concluido' },
      { habito_id: 'h', data: '2027-03-02', status: 'concluido' },
    ] };
  assert.deepEqual(goalProgress({ id: 'm', mode: 'numerico', target: 8, unit: 'km' }, ctx), { value: 5, target: 8, unit: 'km' });
  assert.deepEqual(goalProgress({ mode: 'projetos', project: 'p' }, ctx), { value: 1, target: 2, unit: 'tarefas' });
  assert.equal(goalProgress({ mode: 'habitos', habits: ['h'], createdDay: '2027-01-01', target: 8 }, ctx).value, 1);
});

test('projeto bloqueia ciclo e conclusão com dependência em aberto', () => {
  const x = { id: 'x', project: 'p', state: 'aberta', dependency: 'y' };
  const y = { id: 'y', project: 'p', state: 'aberta' };
  assert.throws(() => taskDependency({ ...y, dependency: 'x' }, [x, y]), /ciclos/);
  assert.throws(() => taskDependency({ ...x, state: 'concluida' }, [x, y]), /Conclua as dependências/);
  assert.doesNotThrow(() => taskDependency({ ...x, state: 'concluida' }, [x, { ...y, state: 'concluida' }]));
});

test('reagendar tarefa reaproveita o ID do compromisso', async () => {
  let rows = [];
  const db = {
    list: async () => rows,
    add: async (kind, data) => rows.push(data),
    update: async (kind, id, data) => { rows = rows.map(row => row.id === id ? { ...row, ...data } : row); },
  };
  const task = { id: 'task', name: 'Preparar projeto', deadline: '2027-01-02' };
  await syncTaskEvent(db, task, { name: 'Exemplo' }, 'America/Sao_Paulo', '');
  await syncTaskEvent(db, task, { name: 'Exemplo' }, 'America/Sao_Paulo', '14:30');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].inicio, '2027-01-02T17:30:00.000Z');
  assert.equal(rows[0].dia_inteiro, false);
  assert.equal(eventOnDay(rows[0], '2027-01-02', value => value.slice(0, 10)), true);
});

test('estudos conferem minutos e consistência das questões e avaliação', () => {
  const data = { minutes: '25', questions: '10', correct: '6', wrong: '2', score: '7.5', maximum: '10' };
  assert.deepEqual(studyMetrics(data), { minutes: 25, questions: 10, correct: 6, wrong: 2, score: 7.5, maximum: 10 });
  assert.throws(() => studyMetrics({ ...data, wrong: '9' }), /questões/);
  assert.throws(() => studyMetrics({ ...data, score: '11' }), /pontuação/);
});

test('biblioteca calcula percentual e restringe referências a HTTP(S)', () => {
  assert.equal(bookProgress(220, 55, 'leitura'), 25);
  assert.equal(bookProgress(null, 0, 'concluido'), 100);
  assert.throws(() => bookProgress(10, 11, 'leitura'), /excede/);
  assert.equal(safeLink('https://example.invalid'), 'https://example.invalid/');
  assert.throws(() => safeLink('javascript:alert(1)'), /HTTP/);
  assert.throws(() => safeLink('https://a:b@example.invalid'), /HTTP/);
});


test('jornada anual usa prazo ou criação e exige data de conclusão no período',async () => {
  const { goalYearSummary } = await import('../src/planner/goals.js');
  const rows = [
    {deadline:'2027-10-01',createdDay:'2026-11-01',state:'ativa'},
    {createdDay:'2027-01-03',completedDay:'2027-02-01',state:'concluida'},
    {deadline:'2027-11-02',completedDay:'2027-12-01',state:'concluida'},
    {createdDay:'2027-02-01',state:'concluida'},
    {deadline:'2027-10-01',state:'arquivada'},
    {deadline:'2028-10-01',createdDay:'2027-02-01',state:'ativa'},
  ];
  assert.deepEqual(goalYearSummary(rows,'2027','2027-06-01'),{total:4,completed:1,active:1});
});
