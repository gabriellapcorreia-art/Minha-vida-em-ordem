import assert from 'node:assert/strict';
import test from 'node:test';
import { reminderSuggestion, decideHabitReminder, habitReminderModels, habitReminderOccurs } from '../src/planner/habit-reminders.js';
import { createPlanner } from '../src/planner/store.js';

const today = '2027-03-15';
const zone = 'America/Sao_Paulo';
const habit = { id: 'habit', nome: 'Leitura', created_at: '2027-01-01T12:00:00Z', fase: 'consolidacao' };
const current = { id: 'reminder', habitMode: 'programados', time: '08:30', source: 'habito:habit', date: '2027-01-01' };
const records = Array.from({ length: 36 }, (_, index) => ({
  habito_id: habit.id, status: index < 35 ? 'concluido' : 'nao_concluido',
  data: new Date(Date.parse(today) - (index + 1) * 86400000).toISOString().slice(0, 10),
}));

test('proposta distingue seis lacunas de uma falta e exige histórico e fase suficientes', () => {
  const input = { habit, current, history: [], records, today, zone };
  const proposal = reminderSuggestion(input);
  assert.equal(proposal.mode, 'semanal');
  assert.match(proposal.reason, /35 concluído.*1 explicitamente não realizado.*6 dia/);
  assert.equal(reminderSuggestion({ ...input, records: records.slice(0, 10) }), null);
  assert.equal(reminderSuggestion({ ...input, habit: { ...habit, fase: 'implementacao' } }), null);
  assert.equal(reminderSuggestion({ ...input, history: [{ action: 'habit_refused', target: current.source }] }), null);
});

test('decisão explícita, recusa, adiamento, personalização e restauração são rastreáveis', async () => {
  const storage = new Map();
  const planner = createPlanner({ getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }, async () => 'fake');
  await planner.save('reminders', { ...current, name: habit.nome });
  const ctx = { planner, today, zone, store: { list: async kind => kind === 'habitos' ? [habit] : records } };
  const model = async () => (await habitReminderModels(ctx))[0];
  await assert.rejects(decideHabitReminder(ctx, await model(), 'accept'), /Confirme/);
  await decideHabitReminder(ctx, await model(), 'snooze', {}, true);
  assert.equal((await model()).proposal, null);
  const after = { ...ctx, today: '2027-03-30' };
  for (let day = 15; day < 30; day++) records.push({ habito_id: habit.id, status: 'concluido', data: '2027-03-' + day });
  const renewed = (await habitReminderModels(after))[0];
  assert.ok(renewed.proposal);
  await decideHabitReminder(after, renewed, 'refuse', {}, true);
  assert.equal((await habitReminderModels(after))[0].proposal, null);
  await decideHabitReminder(after, (await habitReminderModels(after))[0], 'custom', { mode: 'desligado', time: '08:30' }, true);
  assert.equal(habitReminderOccurs((await model()).current, habit, after.today, zone), false);
  await decideHabitReminder(after, (await habitReminderModels(after))[0], 'restore', {}, true);
  assert.equal((await model()).current.habitMode, 'programados');
  assert.ok((await planner.list('auroraHistory')).some(row => row.action === 'habit_restored'));
});
