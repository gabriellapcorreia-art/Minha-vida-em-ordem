import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const a = 'ae000000-0000-4000-8000-000000000001';
const b = 'ae000000-0000-4000-8000-000000000002';
const schema = await readFile(new URL('./integration/local-schema.sql', import.meta.url), 'utf8');

async function database(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role authenticated nologin;
    create role anon nologin;
    create schema auth;
    create schema storage;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as 'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (bucket_id text references storage.buckets, name text, primary key (bucket_id, name));
    create function storage.foldername(name text) returns text[] language sql immutable
      as 'select (string_to_array(name, ''/''))[1:cardinality(string_to_array(name, ''/'')) - 1]';
    alter table storage.objects enable row level security;
    grant usage on schema public, auth, storage to authenticated, anon;
    grant select, insert, update, delete on storage.objects to authenticated, anon;
  `);
  await db.exec(schema);
  await db.query('insert into auth.users(id) values ($1), ($2)', [a, b]);
  // Concede SELECT para verificar a política em si, independentemente da configuração de grants do gateway.
  await db.exec('grant select on public.test_notes to anon');
  return db;
}

function asUser(db, user, sql, parameters = []) {
  return db.transaction(async tx => {
    await tx.exec(user ? 'set local role authenticated' : 'set local role anon');
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? '']);
    return (await tx.query(sql, parameters)).rows;
  });
}

test('Postgres isolado executa CRUD de notas e bloqueia alterações entre contas', async t => {
  const db = await database(t);
  const add = await asUser(db, a, 'insert into test_notes(content) values ($1) returning id,user_id', ['Nota sintética']);
  const [note] = add;
  assert.equal(note.user_id, a);
  assert.deepEqual(await asUser(db, a, 'select content from test_notes where id=$1', [note.id]), [{ content: 'Nota sintética' }]);
  assert.deepEqual(await asUser(db, b, 'select id from test_notes where id=$1', [note.id]), []);
  assert.deepEqual(await asUser(db, null, 'select id from test_notes'), []);
  await assert.rejects(asUser(db, b, 'insert into test_notes(user_id,content) values ($1,$2)', [a, 'Forjada']), { code: '42501' });
  await assert.rejects(asUser(db, a, 'update test_notes set user_id=$1 where id=$2', [b, note.id]), { code: '42501' });
  assert.deepEqual(await asUser(db, b, "update test_notes set content='Forjada' where id=$1 returning id", [note.id]), []);
  assert.deepEqual(await asUser(db, b, 'delete from test_notes where id=$1 returning id', [note.id]), []);
  assert.deepEqual(await asUser(db, a, "update test_notes set content='Revisada' where id=$1 returning content", [note.id]), [{ content: 'Revisada' }]);
  assert.deepEqual(await asUser(db, a, 'delete from test_notes where id=$1 returning id', [note.id]), [{ id: note.id }]);
  assert.deepEqual(await asUser(db, a, 'select id from test_notes'), []);
});

test('Postgres isolado restringe agenda, hábitos, checklists, compras, perfil e conquistas', async t => {
  const db = await database(t);
  const [habit] = await asUser(db, a, "insert into habitos(nome) values ('Leitura') returning id");
  await asUser(db, a, "insert into habitos_registros(habito_id,data,status) values ($1,'2026-12-11','nao_programado')", [habit.id]);
  await assert.rejects(asUser(db, b, "insert into habitos_registros(habito_id,data,status) values ($1,'2026-12-12','concluido')", [habit.id]), { code: '23503' });
  await asUser(db, a, "insert into agenda(titulo,inicio,dia_inteiro) values ('Planejar','2026-12-11T15:00:00Z',true)");
  await asUser(db, a, "insert into compras(nome,quantidade) values ('Café',1)");
  await asUser(db, a, "insert into perfil(user_id,nome_exibicao) values ($1,'Pessoa fictícia')", [a]);
  await asUser(db, a, "insert into conquistas(titulo) values ('Conquista fictícia')");
  for (const table of ['agenda', 'habitos', 'habitos_registros', 'compras', 'perfil', 'conquistas']) {
    assert.deepEqual(await asUser(db, a, 'select user_id from ' + table), [{ user_id: a }]);
    assert.deepEqual(await asUser(db, b, 'select user_id from ' + table), []);
  }
  await asUser(db, a, "update agenda set status='cancelado'");
  await asUser(db, a, 'update habitos set ativo=false');
  assert.deepEqual(await asUser(db, a, 'select status from habitos_registros'), [{ status: 'nao_programado' }]);
});

test('políticas dos dois buckets impedem que outra conta leia ou grave a foto', async t => {
  const db = await database(t);
  const path = a + '/ficticia.png';
  for (const bucket of ['fotos-perfil', 'fotos-conquistas']) {
    assert.deepEqual((await db.query('select public from storage.buckets where id=$1', [bucket])).rows, [{ public: false }]);
    await assert.rejects(asUser(db, b, 'insert into storage.objects values ($1,$2)', [bucket, path]), { code: '42501' });
    await asUser(db, a, 'insert into storage.objects values ($1,$2)', [bucket, path]);
    assert.deepEqual(await asUser(db, a, 'select name from storage.objects where bucket_id=$1', [bucket]), [{ name: path }]);
    assert.deepEqual(await asUser(db, b, 'select name from storage.objects where bucket_id=$1', [bucket]), []);
    assert.deepEqual(await asUser(db, null, 'select name from storage.objects where bucket_id=$1', [bucket]), []);
    assert.deepEqual(await asUser(db, b, 'delete from storage.objects where bucket_id=$1 returning name', [bucket]), []);
    assert.deepEqual(await asUser(db, a, 'delete from storage.objects where bucket_id=$1 returning name', [bucket]), [{ name: path }]);
  }
});
