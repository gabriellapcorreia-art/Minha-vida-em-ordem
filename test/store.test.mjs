import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';
import { createPlanner } from '../src/planner/store.js';

test('paginação mantém o filtro de usuário e recupera notas antigas', async () => {
  const requests = [];
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: 'a' } } }) },
    from(table) {
      assert.equal(table, 'test_notes');
      return {
        select() { return this; },
        eq(key, user) { assert.deepEqual([key, user], ['user_id', 'a']); return this; },
        order(key) { assert.equal(key, 'id'); return this; },
        range(start, end) {
          requests.push([start, end]);
          return { data: start === 0 ? Array.from({ length: 500 }, (_, id) => ({ id })) : [{ id: 500 }] };
        },
      };
    },
  };
  assert.equal((await createStore(db, 'a').list('test_notes')).length, 501);
  assert.deepEqual(requests, [[0, 499], [500, 999]]);
});

test('store bloqueia troca de sessão, imagens inválidas e caminhos de outro usuário', async () => {
  const db = { auth: { getUser: async () => ({ data: { user: { id: 'b' } } }) } };
  await assert.rejects(createStore(db, 'a').list('test_notes'), /Sessão inválida/);
  const current = createStore(db, 'b');
  await assert.rejects(current.photo('fotos-perfil', 'a/img.png'), /Foto inválida/);
  await assert.rejects(current.upload('fotos-perfil', { type: 'image/svg+xml', size: 500 }), /5 MB/);
  await assert.rejects(current.upload('fotos-perfil', { type: 'image/png', size: 6 * 1024 * 1024 }), /5 MB/);
});

test('a sessão só é rejeitada por falha definitiva ou identidade diferente', async () => {
  let rejected = 0;
  const cases = [
    [{ data: { user: { id: 'a' } } }, false],
    [{ data: null, error: { status: 503 } }, false],
    [{ data: null, error: { status: 403, code: 'bad_jwt' } }, true],
    [{ data: { user: null }, error: { name: 'AuthSessionMissingError' } }, true],
    [{ data: { user: { id: 'b' } } }, true],
  ];
  for (const [response, closesSession] of cases) {
    const previous = rejected;
    const db = { auth: { getUser: async () => response } };
    const store = createStore(db, 'a', () => rejected++);
    if (response.data?.user?.id === 'a') assert.equal(await store.verifySession(), 'a');
    else await assert.rejects(store.verifySession());
    assert.equal(rejected - previous, Number(closesSession));
  }
});

test('a assinatura binária deve corresponder ao tipo de foto declarado', async () => {
  const uploads = [];
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: 'a' } } }) },
    storage: {
      from: bucket => ({
        upload: async (path, file, options) => {
          uploads.push({ bucket, path, options });
          return { data: { path } };
        },
      }),
    },
  };
  const store = createStore(db, 'a');
  await assert.rejects(store.upload('fotos-perfil', new Blob(['texto'], { type: 'image/png' })), /conteúdo/);
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQMcAAAAASUVORK5CYII=', 'base64');
  const path = await store.upload('fotos-perfil', new Blob([image], { type: 'image/png' }));
  assert.match(path, /^a\/[a-f0-9-]+\.png$/);
  assert.deepEqual(uploads, [{ bucket: 'fotos-perfil', path, options: { upsert: false, contentType: 'image/png' } }]);
});

test('consultas simultâneas compartilham apenas a autenticação em andamento', async () => {
  let calls = 0;
  let account = 'a';
  const store = createStore({auth:{async getUser() {
    calls++;
    return {data:{user:{id:account}}};
  }}},'a');
  assert.deepEqual(await Promise.all([store.verifySession(),store.verifySession()]),['a','a']);
  assert.equal(calls,1);
  account = 'b';
  await assert.rejects(store.verifySession(),/Sessão inválida/);
  assert.equal(calls,2);
});

test('listas paralelas usam a mesma resposta sem compartilhar objetos editáveis', async () => {
  let reads = 0;
  let account = 'a';
  const planner = createPlanner(null,async () => account,undefined,{async read(owner) {
    reads++;
    return {revision:1,records:{goals:[{id:owner}],tasks:[]}};
  }});
  const [goals, second, tasks] = await Promise.all([planner.list('goals'),planner.list('goals'),planner.list('tasks')]);
  assert.equal(reads,1);
  goals[0].id = 'alterado';
  assert.deepEqual(second,[{id:'a'}]);
  assert.deepEqual(tasks,[]);
  account = 'b';
  assert.deepEqual(await planner.list('goals'),[{id:'b'}]);
  assert.equal(reads,2);
});
