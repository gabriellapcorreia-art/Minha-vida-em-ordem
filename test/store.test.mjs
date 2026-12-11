import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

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
  await assert.rejects(createStore(db, 'a').list('test_notes'), /sessão mudou/);
  const current = createStore(db, 'b');
  await assert.rejects(current.photo('fotos-perfil', 'a/img.png'), /Foto inválida/);
  await assert.rejects(current.upload('fotos-perfil', { type: 'image/svg+xml', size: 500 }), /5 MB/);
  await assert.rejects(current.upload('fotos-perfil', { type: 'image/png', size: 6 * 1024 * 1024 }), /5 MB/);
});
