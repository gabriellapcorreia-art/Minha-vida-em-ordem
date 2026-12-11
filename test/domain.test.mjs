import test from 'node:test';
import assert from 'node:assert/strict';
import { dayInZone, localDateTime, toInstant, parseCommand } from '../src/domain.js';

test('datas usam o fuso do perfil e mantêm a hora no retorno', () => {
  assert.equal(dayInZone(new Date('2027-01-01T01:00:00Z')), '2026-12-31');
  assert.equal(toInstant('2027-01-01T14:00', 'America/Sao_Paulo'), '2027-01-01T17:00:00.000Z');
  assert.equal(localDateTime('2027-01-01T17:00Z', 'America/Sao_Paulo'), '2027-01-01T14:00');
  assert.throws(() => toInstant('2027-03-14T02:30', 'America/New_York'), /não existe/);
  assert.equal(toInstant('2027-11-07T01:30', 'America/New_York'), '2027-11-07T05:30:00.000Z');
});

test('Aurora entende os três comandos e valida horários e virada de ano', () => {
  assert.deepEqual(parseCommand('adicionar maçã à lista de compras', '2026-12-31'), { type: 'purchase', name: 'maçã' });
  assert.deepEqual(parseCommand('concluí leitura', '2026-12-31'), { type: 'habit', name: 'leitura', day: '2026-12-31' });
  assert.deepEqual(parseCommand('marcar dentista amanhã às 14h30', '2026-12-31'),
    { type: 'event', name: 'dentista', start: '2027-01-01T14:30' });
  assert.throws(() => parseCommand('marcar teste hoje às 24h', '2026-12-31'), /horário válido/);
  assert.equal(parseCommand('marcar teste hoje às 14:', '2026-12-31'), null);
  assert.equal(parseCommand('apagar tudo', '2026-12-31'), null);
});
