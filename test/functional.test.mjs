import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareModelPlan, executeModelPlan, digestPlan } from '../server/model-gateway.mjs';
import { structuredProvider } from '../server/model-provider.mjs';
import { createPlanner } from '../src/planner/store.js';
import { optInPush } from '../src/planner/pwa.js';
import { disposableBackend } from './disposable-proxy.mjs';
import { appIcon } from '../server/app-icon.mjs';

test('modelo substituível propõe plano tipado; servidor controla titular e aprovação', async () => {
  const account = { id: 'a', modules: ['fitness','financeiro','saude'] };
  const data = new Map();
  const plans = new Map();
  const planner = createPlanner({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }, async () => 'a', null);
  const model = structuredProvider({ model: 'modelo-fictício', approved: true, transport: async () => ({ steps: [
    { type: 'register', kind: 'hidratacao', fields: { name: 'Fictício', volume: '250', date: '2027-01-01' } },
    { type: 'register', kind: 'movimentacoes', fields: { name: 'Fictício', type: 'despesa', date: '2027-01-01', value: '20', recurring: 'nenhuma', status: 'realizado' } },
  ] }) });
  const prepared = await prepareModelPlan({ provider: model, account, prompt: 'Exemplo fictício', savePlan: plan => plans.set(plan.id, plan) });
  const args = { account, planId: prepared.id, loadPlan: (owner, id) => plans.get(id), planner };
  await assert.rejects(executeModelPlan({ ...args, account: { id: 'b' } }), /indisponível/);
  await assert.rejects(executeModelPlan({ ...args, verifyApproval: async () => false }), /Confirme/);
  assert.equal((await planner.list('hidratacao')).length, 0);
  const accepted = await executeModelPlan({ ...args, verifyApproval: async (owner, digest) => owner === 'a' && digest === digestPlan(plans.get(prepared.id)) });
  assert.equal(accepted.applied, 2);
  await assert.rejects(prepareModelPlan({ provider: { plan: async () => ({ steps: [{ type: 'register', kind: 'tratamentos', fields: {} }] }) }, account,
    prompt: 'Fictício', savePlan: () => {} }), /fluxo manual/);
});

test('PWA solicita permissão apenas na ação de inscrição e desfaz inscrição se persistência falhar', async () => {
  let removed = 0;
  const manager = { getSubscription: async () => null, subscribe: async () => ({ toJSON: () => ({ endpoint: 'ficticio' }), unsubscribe: async () => removed++ }) };
  assert.deepEqual(await optInPush({ pushManager: manager }, new Uint8Array([1]), async () => {}, {
    requestPermission: async () => 'denied',
  }), { state: 'recusado' });
  await assert.rejects(optInPush({ pushManager: manager }, new Uint8Array([1]), async () => { throw new Error('Falha fictícia') },
    { requestPermission: async () => 'granted' }), /Falha/);
  assert.equal(removed, 1);
  assert.deepEqual(await optInPush({ pushManager: manager }, new Uint8Array([1]), async row => assert.equal(row.endpoint, 'ficticio'),
    { requestPermission: async () => 'granted' }), { state: 'ativo' });
  assert.ok(appIcon(192).subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
});

test('prévia autenticada recusa destinos remotos e chaves privilegiadas', () => {
  assert.throws(() => disposableBackend({ MVO_DISPOSABLE: 'yes', MVO_PREVIEW_SUPABASE_ORIGIN: 'https://exemplo.supabase.co',
    MVO_PREVIEW_PUBLIC_KEY: 'sb_publishable_ficticia' }), /descartável/);
  assert.throws(() => disposableBackend({ MVO_DISPOSABLE: 'yes', MVO_PREVIEW_SUPABASE_ORIGIN: 'http://127.0.0.1:54321',
    MVO_PREVIEW_PUBLIC_KEY: 'sb_secret_ficticia' }), /publicável/);
});

test('provedor externo não recebe registros intestinais ou ferramentas familiares', async () => {
  const account = {id:'a',modules:['fitness','saude','filhos','financeiro']};
  let invoked = 0;
  const provider = {plan:async ({tools}) => {
    invoked++;
    assert.ok(!tools.count.includes('saude') && !tools.count.includes('filhos'));
    assert.ok(!tools.register.some(kind => ['intestino','familia','dependentes','extratos'].includes(kind)));
    return {steps:[{type:'register',kind:'intestino',fields:{}}]};
  }};
  await assert.rejects(prepareModelPlan({provider,account,prompt:'Aurora, fiz cocô hoje!',savePlan:()=>{}}),/dispositivo/);
  assert.equal(invoked,0);
  await assert.rejects(prepareModelPlan({provider,account,prompt:'Plano fictício',savePlan:()=>{}}),/fluxo manual/);
  assert.equal(invoked,1);
});
