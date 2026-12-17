import assert from 'node:assert/strict';
import { test } from 'node:test';
import { careDates } from '../src/life/care-calendar.js';
import { lifeFields } from '../src/life/operations.js';

test('cronograma mensal alinha segunda-feira e respeita fevereiro bissexto',() => {
  const february = careDates('2028-02-15',true);
  assert.equal(february.offset,1);
  assert.equal(february.days.length,29);
  assert.equal(february.days.at(-1),'2028-02-29');
  assert.deepEqual(careDates('2027-12-29',false).days.slice(2,5),['2027-12-31','2028-01-01','2028-01-02']);
});

test('diário aceita reflexão sem título e ainda exige texto',async () => {
  const draft = {date:'2027-01-01',type:'diario',mood:'bom'};
  const entry = await lifeFields('diario',{...draft,note:'Texto fictício'});
  assert.equal(entry.name,'Meu diário');
  assert.equal(entry.note,'Texto fictício');
  assert.equal(entry.mood,'bom');
  await assert.rejects(lifeFields('diario',{...draft,note:''}));
});
