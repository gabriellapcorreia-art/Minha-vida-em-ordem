import assert from 'node:assert/strict';
import test from 'node:test';
import { configureProduct, productDefaults } from '../src/product.js';
import { executeCommand } from '../src/modules/aurora.js';
import { configuration } from './integration/supabase.mjs';

test('a marca padrão e os módulos existentes continuam disponíveis', () => {
  assert.deepEqual(configureProduct(), productDefaults);
  assert.deepEqual(configureProduct({ name: 'Equipe Exemplo', enabledModules: ['notas', 'notas', 'desconhecido'] }), {
    name: 'Equipe Exemplo', title: productDefaults.title, enabledModules: ['inicio', 'notas'],
  });
});

test('Aurora não acessa módulos desativados', async () => {
  const store = new Proxy({}, { get() { assert.fail('Módulo desativado não deve acessar dados'); } });
  const reply = await executeCommand({ store, today: '2026-12-11', enabledModules: ['aurora'] }, 'concluí leitura');
  assert.match(reply, /módulo está desativado/);
});

test('integração hospedada exige autorização e proíbe provisionamento de contas', () => {
  const ref = 'abcdefghijklmnopqrst';
  const env = {
    MVO_TEST_URL: 'https://' + ref + '.supabase.co', MVO_TEST_PUBLIC_KEY: 'sb_publishable_ficticia',
    MVO_TEST_EMAIL_A: 'a@example.invalid', MVO_TEST_EMAIL_B: 'b@example.invalid',
    MVO_TEST_PASSWORD_A: 'ficticia', MVO_TEST_PASSWORD_B: 'ficticia',
  };
  assert.throws(() => configuration(env), /autorização/);
  const approved = { ...env, MVO_APPROVED_PROJECT: ref, MVO_APPROVED_WRITES: 'yes' };
  assert.equal(configuration(approved).provision, false);
  assert.throws(() => configuration({ ...approved, MVO_PROVISION_LOCAL: 'yes' }), /loopback/);
  assert.throws(() => configuration({ ...approved, MVO_TEST_PUBLIC_KEY: 'sb_secret_fake' }), /publicável/);
  assert.throws(() => configuration({ ...approved, MVO_TEST_EMAIL_B: env.MVO_TEST_EMAIL_A }), /diferentes/);
  assert.equal(configuration({ ...env, MVO_TEST_URL: 'http://127.0.0.1:54321', MVO_PROVISION_LOCAL: 'yes' }).provision, true);
});
