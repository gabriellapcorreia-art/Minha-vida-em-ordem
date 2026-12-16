import test from 'node:test';
import assert from 'node:assert/strict';
import { personalRoutes, moduleCommand, neutral } from '../src/planner/experience.js';
import { sealBackup, openBackup } from '../src/planner/encrypted-backup.js';
import { approvedContext } from '../src/planner/context-memory.js';
import { prepareBatch, executeBatch } from '../src/planner/aurora-executor.js';
import { createPlanner } from '../src/planner/store.js';

test('rotas selecionam somente áreas disponíveis e preservam a ordem e os rótulos', async () => {
  const available = new Map([['inicio',{ label:'Início' }],['aurora',{ label:'Assistente' }],
    ['agenda',{ label:'Agenda' }],['evolucao',{ label:'Evolução' }],
    ['filhos',{ label:'Filhos' }],['financeiro',{ label:'Finanças' }]]);
  const custom = new Map([['area-id',{ label:'Animais' }]]);
  const profile = { ...neutral, configured: true, assistant: 'Cora', enabled: ['area-id','financeiro','ausente'] };
  const routes = personalRoutes(available, profile, custom, { financeiro: 'Controle' });
  assert.deepEqual([...routes.keys()], ['inicio','agenda','aurora','evolucao','area-id','financeiro']);
  assert.equal(routes.get('financeiro').label, 'Controle');
  assert.equal(routes.get('aurora').label, 'Cora');
  const commands = [];
  await moduleCommand({ moduleCatalog: new Map([['filhos','Filhos']]), moduleLabels: {},
    configureModule: (key, changes) => commands.push([key, changes.enabled]) }, 'ativar filhos');
  assert.deepEqual(commands, [['filhos', true]]);
});

test('a memória explícita orienta uma proposta sem inferir saúde ou família', async () => {
  const local = new Map();
  const planner = createPlanner({ getItem: key => local.get(key), setItem: (key, value) => local.set(key, value) }, async () => 'a', null);
  await planner.save('auroraMemory', { category: 'preferencia', note: 'horário preferido: 19:20' });
  assert.deepEqual(approvedContext([{ category: 'decisao', note: 'horário preferido: 08:00' }, { category: 'prioridade', note: 'prioridade: estudos' }]), { focus: 'estudos' });
  const plan = await prepareBatch({ planner, today:'2027-01-02', enabledModules:['beleza','lembretes'] }, 'planejar autocuidado: Exemplo amanhã');
  assert.equal(plan.requiresConfirmation, true);
  assert.match(plan.steps[0], /19:20/);
});

test('despesa explícita grava sem confirmação e mantém proteção contra duplicidade', async () => {
  const local = new Map();
  const planner = createPlanner({ getItem: key => local.get(key), setItem: (key, value) => local.set(key, value) }, async () => 'a', null);
  const ctx = { planner, today:'2027-01-02', enabledModules:['financeiro'] };
  const command = 'registrar despesa 22 reais: Exemplo';
  const plan = await prepareBatch(ctx, command);
  assert.equal(plan.requiresConfirmation, false);
  assert.equal((await executeBatch(planner, plan)).applied, 1);
  await assert.rejects(executeBatch(planner, await prepareBatch(ctx, command)), /despesa igual/);
});

test('backup criptografado autentica os dados e exige a senha correta', async () => {
  const data = '{"format":"exemplo","valor":"fictício"}';
  const sealed = await sealBackup(data, 'senha de teste longa');
  assert.doesNotMatch(sealed, /fictício/);
  assert.equal(await openBackup(sealed, 'senha de teste longa'), data);
  await assert.rejects(openBackup(sealed, 'senha inválida longa'), /incorreta/);
  const file = JSON.parse(sealed);
  file.value = (file.value[0] === 'A' ? 'B' : 'A') + file.value.slice(1);
  await assert.rejects(openBackup(JSON.stringify(file), 'senha de teste longa'), /alterada/);
});

test('captura autenticada ignora titular do corpo e envia apenas operação permitida ao banco', async () => {
  const { captureAuthenticated } = await import('../server/quick-capture.mjs');
  const own = 'ae000000-0000-4000-8000-000000000001';
  const fake = 'ae000000-0000-4000-8000-000000000002';
  const received = [];
  const dependencies = {
    identity: async req => req.valid ? { id: own, zone: 'UTC', modules: ['financeiro'] } : null,
    execute: async args => { received.push(args); return 1; }, now: () => new Date('2027-01-02T09:00:00Z'),
  };
  const input = { id: fake, owner_id: fake, text: 'registrar despesa 25 reais: Material fictício' };
  await assert.rejects(captureAuthenticated({}, input, dependencies), /Sessão/);
  assert.deepEqual(await captureAuthenticated({ valid: true }, input, dependencies), { applied: true, duplicate: false });
  assert.equal(received[0].owner_id, own);
  assert.deepEqual(received[0].actions, [{ type: 'expense', date: '2027-01-02', value: 25, title: 'Material fictício' }]);
  await assert.rejects(captureAuthenticated({ valid: true }, { ...input, text: 'pagar conta' }, dependencies), /comando explícito/);
  assert.equal(received.length, 1);
});
