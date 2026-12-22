import assert from 'node:assert/strict';
import test from 'node:test';
import { agendaRule, ruleDates, agendaWindowActions, projectedAgenda, materializeAgenda } from '../src/planner/agenda-rules.js';

const zone = 'America/Sao_Paulo';
const anchor = { titulo: 'Exemplo', inicio: '2027-01-31T15:00:00Z' };
test('ocorrências mensais e anuais pulam datas inexistentes sem consumir a quantidade', () => {
  const monthly = agendaRule(anchor, zone, { frequency: 'mensal', count: 3 });
  assert.deepEqual(ruleDates(monthly, '2027-02-01','2027-04-02'), ['2027-03-31']);
  assert.deepEqual(ruleDates(monthly, '2027-06-01','2027-07-30'), []);
  const leap = agendaRule({ ...anchor, inicio: '2028-02-29T15:00Z' }, zone, { frequency: 'anual', count: 2 });
  assert.deepEqual(ruleDates(leap, '2032-02-01','2032-03-01'), ['2032-02-29']);
  assert.deepEqual(ruleDates(leap, '2036-02-01','2036-03-01'), []);
});

test('janela semanal personalizada limita materialização de regra aberta', () => {
  const rule = { ...agendaRule({ ...anchor, inicio: '2027-01-04T15:00Z' }, zone, { frequency: 'semanal', weekdays: [1,3], interval: 2 }), id: crypto.randomUUID() };
  assert.deepEqual(ruleDates(rule, '2027-01-07','2027-02-02'), ['2027-01-18','2027-01-20','2027-02-01']);
  assert.equal(ruleDates(rule, '2027-01-01','2027-05-01').length, 0);
});

test('janela idempotente conserva identidades e a exceção quando a regra muda', async () => {
  const rule = { ...agendaRule(anchor, zone, { frequency: 'diaria', count: 70 }), id: crypto.randomUUID() };
  const from = '2027-02-01', through = '2027-02-28';
  const generated = await projectedAgenda([rule], [], from, through);
  assert.equal(generated.length, 28);
  assert.deepEqual(await agendaWindowActions([rule], generated, from, through), []);
  generated[1].serie_excecao = true;
  const changed = { ...rule, id: crypto.randomUUID(), root: rule.id, validFrom: '2027-02-02', time: '16:00' };
  const result = await projectedAgenda([rule, changed], generated, from, through);
  assert.equal(result[1].inicio, generated[1].inicio);
  assert.equal(result[2].inicio, '2027-02-03T19:00:00.000Z');
  assert.deepEqual(result.map(row => row.id), generated.map(row => row.id));
});

test('editar padrão futuro reconcilia uma ocorrência já materializada além da janela', async () => {
  const { agendaRulePatch } = await import('../src/planner/agenda-rules.js');
  const first = { ...agendaRule(anchor, zone, { frequency: 'diaria' }), id: crypto.randomUUID() };
  const far = await projectedAgenda([first], [], '2027-06-12','2027-06-12');
  const revised = agendaRulePatch([first], first, { frequency: 'semanal', weekdays: [1], count: null }, '2027-03-01', '2027-04-01');
  const revisedRule = { id: revised.id, ...revised.fields };
  const current = await projectedAgenda([first, revisedRule], far, '2027-03-01','2027-03-31');
  assert.equal(current.find(row => row.id === far[0].id).arquivado, true);
  assert.equal(current.find(row => row.serie_ocorrencia === '2027-03-03').arquivado, false);
});

test('migração opcional mantém o identificador legado de um lembrete vinculado', async () => {
  const { adoptFiniteSeries } = await import('../src/planner/agenda-rules.js');
  const series = crypto.randomUUID();
  const event = { ...anchor, id: crypto.randomUUID(), serie_id: series, serie_ocorrencia: '2027-01-31', status: 'agendado' };
  const adopted = { id: crypto.randomUUID(), ...adoptFiniteSeries([event], series, { frequency: 'mensal' }, '2027-01-31', zone) };
  const occurrences = await projectedAgenda([adopted], [event], '2027-01-31','2027-03-31');
  assert.equal(occurrences.length, 2);
  assert.equal(occurrences[0].id, event.id);
  assert.equal(occurrences[1].serie_ocorrencia, '2027-03-31');
});

test('lembrete da série mantém a fila por ocorrência e acompanha horário ou cancelamento', async () => {
  const { desiredReminderDeliveries } = await import('../server/reminder-delivery.mjs');
  const rule = { ...agendaRule(anchor, zone, { frequency: 'diaria' }), id: crypto.randomUUID() };
  const events = await projectedAgenda([rule], [], '2027-02-01','2027-02-02');
  const reminder = { id: crypto.randomUUID(), source: 'serie:' + rule.id, frequency: 'nenhuma', date: rule.start };
  const config = { reminders: [reminder], marks: [], events, zone, today: '2027-02-01' };
  const initial = desiredReminderDeliveries(config);
  assert.equal(initial.size, 2);
  events[0].inicio = '2027-02-01T18:30:00.000Z';
  events[1].status = 'cancelado';
  const changed = desiredReminderDeliveries(config);
  assert.equal(changed.size, 1);
  assert.equal(changed.get([...initial.keys()][0]).toISOString(), '2027-02-01T18:30:00.000Z');
});

test('abertura da Agenda reutiliza a primeira leitura se a janela já estiver atualizada', async () => {
  const rule = {...agendaRule(anchor,zone,{frequency:'diaria',count:2}),id:crypto.randomUUID()};
  const items = await projectedAgenda([rule],[], '2027-01-31','2027-02-01');
  const calls = [];
  const ctx = {
    today:'2027-01-31',enabledModules:['agenda'],
    store:{async list(name) { calls.push(name); return items; }},
    planner:{canCommitMixed:true,async list(name) { calls.push(name); return [rule]; },
      async materializeAgenda() { assert.fail('A janela já está materializada.'); }},
  };
  const snapshot = await materializeAgenda(ctx,{snapshot:true,through:'2027-02-01'});
  assert.deepEqual(snapshot,{items,rules:[rule]});
  assert.deepEqual(calls,['agendaRules','agenda']);
});
