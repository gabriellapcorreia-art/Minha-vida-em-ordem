import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { processAuroraJobs } from '../server/aurora-worker.mjs';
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
    create role service_role nologin bypassrls;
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
  await db.exec(await readFile(new URL('../supabase/migrations/20261211175709_planner_privado.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261211183010_rotinas_bem_estar.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261211194456_aurora_operacoes.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261212170846_personalizacao_individual.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261212174826_persistencia_workspace.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261212190000_lotes_e_entregas.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261213170000_agenda_series.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261213171000_habit_schedule.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261213180000_agenda_rules.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261213190000_conquistas_historico.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261213193000_carreira.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214160000_avaliacoes.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214162000_conquistas_carreira.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214170000_planejamento_estudos.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214174000_agenda_planejamento_cas.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214180000_saldos_financeiros.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214181000_orcamentos.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214182000_transferencias.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214183000_ajustes_contas.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214184000_extratos.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214185000_saude_intestinal.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214190000_alimentacao.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214191000_utilizacoes.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214192000_casa_reversao.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214193000_acervo_segmentado.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214194000_acervo_backup.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261214195000_reserva_acervo_backup.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261218022500_planejamento_anual.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261218050500_agenda_projecao.sql', import.meta.url), 'utf8'));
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

test('migração isola os novos registros, vínculos e documentos privados', async t => {
  const db = await database(t);
  const [doc] = await asUser(db, a, "insert into planner_records(kind,title) values ('documentos','Documento fictício') returning id");
  const [note] = await asUser(db, b, "insert into planner_records(kind,title) values ('familia','Rotina fictícia') returning id");
  assert.deepEqual(await asUser(db, b, 'select id from planner_records where id=$1', [doc.id]), []);
  assert.deepEqual(await asUser(db, b, "update planner_records set title='indevido' where id=$1 returning id", [doc.id]), []);
  await assert.rejects(asUser(db, b, "insert into planner_links(source_id,target_id,relation) values ($1,$2,'attachment')", [note.id, doc.id]), { code: '23503' });
  await assert.rejects(asUser(db, a, 'delete from planner_records where id=$1', [doc.id]), { code: '42501' });
  const path = a + '/' + doc.id + '/12345678-0000-4000-8000-000000000001.png';
  await assert.rejects(asUser(db, b, "insert into storage.objects values ('documentos-privados',$1)", [path]), { code: '42501' });
  await asUser(db, a, "insert into storage.objects values ('documentos-privados',$1)", [path]);
  assert.deepEqual(await asUser(db, a, 'select name from storage.objects where name=$1', [path]), [{ name: path }]);
  assert.deepEqual(await asUser(db, b, 'select name from storage.objects where name=$1', [path]), []);
  assert.deepEqual(await asUser(db, a, 'delete from storage.objects where name=$1 returning name', [path]), []);
  await asUser(db, a, "insert into planner_records(kind,title,payload) values ('faturas','Março',$1)", [{ card: 'cartoes:ficticio', month: '2027-03' }]);
  await assert.rejects(asUser(db, a, "insert into planner_records(kind,title,payload) values ('faturas','Duplicada',$1)", [{ card: 'cartoes:ficticio', month: '2027-03' }]), { code: '23505' });
});

test('uma tarefa atualiza um só compromisso sem conceder acesso ao responsável', async t => {
  const db = await database(t);
  const [project] = await asUser(db, a, "insert into planner_records(kind,title) values ('projects','Projeto fictício') returning id");
  const [task] = await asUser(db, a, "insert into planner_tasks(project_id,title,assignee_label,scheduled_at) values ($1,'Tarefa','Apelido fictício','2027-01-10T15:00:00Z') returning id", [project.id]);
  const [dependency] = await asUser(db, a, "insert into planner_tasks(project_id,title) values ($1,'Dependência') returning id", [project.id]);
  await asUser(db, a, 'insert into planner_dependencies(project_id,task_id,prerequisite_id) values ($1,$2,$3)', [project.id, task.id, dependency.id]);
  await assert.rejects(asUser(db, a, 'insert into planner_dependencies(project_id,task_id,prerequisite_id) values ($1,$2,$3)', [project.id, dependency.id, task.id]), { code: '23514' });
  await assert.rejects(asUser(db, a, "update planner_tasks set state='concluida' where id=$1", [task.id]), { code: '23514' });
  assert.deepEqual(await asUser(db, b, 'select id from planner_tasks'), []);
  await asUser(db, a, "update planner_tasks set state='concluida' where id=$1", [dependency.id]);
  await asUser(db, a, "update planner_tasks set scheduled_at='2027-01-18T20:00:00Z', state='concluida' where id=$1", [task.id]);
  const visible = await asUser(db, a, 'select id,status,inicio from agenda');
  assert.equal(visible.length, 1);
  assert.equal(visible[0].status, 'concluido');
  assert.equal(visible[0].inicio.toISOString(), '2027-01-18T20:00:00.000Z');
  await asUser(db, a, "update planner_tasks set state='cancelada' where id=$1", [task.id]);
  assert.deepEqual(await asUser(db, a, 'select id,status from agenda'), [{ id: task.id, status: 'cancelado' }]);
});

test('extensão protege prontuário, diário, rituais e fila de notificações', async t => {
  const db = await database(t);
  for (const kind of ['atendimentos', 'tratamentos', 'diario', 'desejos', 'rituais', 'espiritual', 'social']) {
    const [row] = await asUser(db, a, "insert into planner_records(kind,title,payload) values ($1,'Fictício',$2) returning id", [kind, { date: '2027-02-03' }]);
    assert.deepEqual(await asUser(db, b, 'select id from planner_records where id=$1', [row.id]), []);
  }
  await assert.rejects(asUser(db, a, "insert into planner_records(kind,title,payload) values ('rituais','Duplicada',$1)", [{ date: '2027-02-03' }]), { code: '23505' });
  const [reminder] = await asUser(db, a, "insert into planner_records(kind,title) values ('reminders','Fictício') returning id");
  const record = [a, reminder.id, '2027-02-03T08:00:00Z'];
  await assert.rejects(asUser(db, a, "insert into planner_notification_deliveries(user_id,reminder_id,occurs_at,channel) values ($1,$2,$3,'push')", record), { code: '42501' });
  await db.query("insert into planner_notification_deliveries(user_id,reminder_id,occurs_at,channel) values ($1,$2,$3,'push')", record);
  assert.deepEqual(await asUser(db, b, 'select reminder_id from planner_notification_deliveries'), []);
  assert.deepEqual(await asUser(db, a, 'select reminder_id from planner_notification_deliveries'), [{ reminder_id: reminder.id }]);
});

test('Aurora isola memória e preferências e impede a falsificação de auditoria e agenda de verificações', async t => {
  const db = await database(t);
  const [memory] = await asUser(db, a, "insert into aurora_memory(category,title,content) values ('preferencia','Fictícia','Texto fictício') returning id");
  await asUser(db, a, 'insert into aurora_settings(enabled) values (true)');
  assert.deepEqual(await asUser(db, b, 'select id from aurora_memory'), []);
  assert.deepEqual(await asUser(db, b, 'select enabled from aurora_settings'), []);
  assert.deepEqual(await asUser(db, b, 'delete from aurora_memory where id=$1 returning id', [memory.id]), []);
  await assert.rejects(asUser(db, b, "insert into aurora_memory(user_id,category,title,content) values ($1,'preferencia','Fictícia','Forjada')", [a]), { code: '42501' });
  await assert.rejects(asUser(db, a, "insert into aurora_check_jobs(user_id,window_key,due_at) values ($1,'dia:2027-01-02','2027-01-02T10:00:00Z')", [a]), { code: '42501' });
  await assert.rejects(asUser(db, a, "insert into aurora_operation_runs(operation_id,action_count,state) values (gen_random_uuid(),1,'executada')"), { code: '42501' });
  assert.deepEqual(await asUser(db, a, 'delete from aurora_memory where id=$1 returning id', [memory.id]), [{ id: memory.id }]);
});

test('worker fora da conversa reivindica uma janela e recusa finalização com lease velho', async t => {
  const db = await database(t);
  const date = '2000-01-01T00:00:00Z';
  await db.query("insert into aurora_check_jobs(user_id,window_key,due_at) values ($1,'dia:ficticio',$2)", [a, date]);
  await assert.rejects(asUser(db, a, 'select * from aurora_claim_checks(10)'), { code: '42501' });
  const service = (sql, params) => db.transaction(async tx => {
    await tx.exec('set local role service_role');
    return (await tx.query(sql, params)).rows;
  });
  const old = (await service('select * from aurora_claim_checks(10)'))[0];
  assert.ok(old.lease_id);
  assert.deepEqual(await service('select * from aurora_claim_checks(10)'), []);
  await db.exec("update aurora_check_jobs set lease_until='2000-02-01T00:00:00Z'");
  let evaluated = 0;
  const result = await processAuroraJobs({
    claim: limit => service('select * from aurora_claim_checks($1)', [limit]),
    async evaluate({ owner, window }) {
      assert.equal(owner, a);
      assert.equal(window, 'dia:ficticio');
      const failed = await service('select aurora_finish_check($1,$2,$3,true) as ok', [owner, window, old.lease_id]);
      assert.equal(failed[0].ok, false);
      evaluated++;
    },
    async finish(owner, window, lease, success) {
      return (await service('select aurora_finish_check($1,$2,$3,$4) as ok', [owner, window, lease, success]))[0].ok;
    },
  });
  assert.equal(evaluated, 1);
  assert.deepEqual(result, { completed: 1, retry: 0, leaseLost: 0 });
  assert.deepEqual(await service('select * from aurora_claim_checks(10)'), []);
});

test('executor persistente cadastra dois módulos e desfaz a transação se faltar aprovação', async t => {
  const db = await database(t);
  const sql = 'select aurora_apply_record_batch($1,$2,$3,$4) as count';
  const command = 'ae000000-0000-4000-8000-000000000005';
  const actions = JSON.stringify([
    { type: 'hydration', date: '2027-03-03', value: 250 },
    { type: 'expense', date: '2027-03-03', value: 13, title: 'Despesa fictícia' },
  ]);
  const params = [a, command, actions];
  const service = allowed => db.transaction(async tx => {
    await tx.exec('set local role service_role');
    return (await tx.query(sql, [...params, allowed])).rows;
  });
  await assert.rejects(asUser(db, a, sql, [...params, true]), { code: '42501' });
  await assert.rejects(service(false), { code: '22023' });
  assert.deepEqual(await asUser(db, a, 'select kind from planner_records'), []);
  assert.deepEqual(await service(true), [{ count: 2 }]);
  assert.deepEqual(await service(true), [{ count: 0 }]);
  assert.deepEqual(await asUser(db, a, 'select kind from planner_records order by kind'), [{ kind: 'hidratacao' }, { kind: 'movimentacoes' }]);
  assert.deepEqual(await asUser(db, b, 'select kind from planner_records'), []);
});

test('personalização isola áreas configuráveis e espaços de filhos', async t => {
  const db = await database(t);
  const [room] = await asUser(db, a, "insert into custom_areas(name) values ('Área fictícia') returning id");
  await asUser(db, a, "insert into account_experience(assistant_name,palette) values ('Íris','oceano')");
  assert.deepEqual(await asUser(db, b, 'select assistant_name from account_experience'), []);
  assert.deepEqual(await asUser(db, b, 'select id from custom_areas'), []);
  await assert.rejects(asUser(db, b, "insert into custom_area_items(area_id,title,kind) values ($1,'Item','tarefa')", [room.id]), { code: '23503' });
  const [child] = await asUser(db, a, "insert into planner_records(kind,title) values ('dependentes','Dependente fictício') returning id");
  await asUser(db, a, "insert into planner_records(kind,title,child_id) values ('familia','Escola fictícia',$1)", [child.id]);
  await assert.rejects(asUser(db, b, "insert into planner_records(kind,title,child_id) values ('familia','Vínculo cruzado',$1)", [child.id]), { code: '23503' });
  assert.deepEqual(await asUser(db, b, 'select child_id from planner_records'), []);
});

test('espaço persistente faz CAS e confirma novamente o mesmo ID sem duplicar', async t => {
  const db = await database(t);
  const id = 'ae000000-0000-4000-8000-000000000013';
  const registry = JSON.stringify({ experience: [{ name: 'Fictício' }], tasks: [{ name: 'Fictício' }], studyAssessments: [{ name: 'Avaliação fictícia', score: 8 }] });
  const run = (owner, target, revision, key, payload = registry) => asUser(db, owner,
    'select mvo_commit_workspace($1,$2,$3,$4) as result', [target, revision, key, payload]);
  await assert.rejects(run(b, a, 0, id), { code: '42501' });
  assert.equal(Number((await run(a, a, 0, id))[0].result), 1);
  assert.equal(Number((await run(a, a, 0, id))[0].result), 1);
  await assert.rejects(run(a, a, 0, crypto.randomUUID()), { code: '40001' });
  await assert.rejects(run(a, a, 1, crypto.randomUUID(), '{"nãoPermitida":[]}'), { code: '22023' });
  assert.deepEqual(await asUser(db, b, 'select records from mvo_workspaces'), []);
  const restored = JSON.stringify({ test_notes: [{ id, user_id: a, content: 'Nota fictícia', created_at: '2027-01-02T10:00:00Z' }] });
  const copy = crypto.randomUUID();
  const sql = 'select mvo_restore_backup($1,$2,$3,$4,$5) as result';
  await assert.rejects(asUser(db, b, sql, [a,1,copy,registry,restored]), { code: '42501' });
  await asUser(db, a, sql, [a,1,copy,registry,restored]);
  await asUser(db, a, sql, [a,1,copy,registry,restored]);
  assert.deepEqual(await asUser(db, a, 'select content from test_notes'), [{ content: 'Nota fictícia' }]);
});

test('lote misto reverte quando o segundo legado falha, preserva dados e trata replay', async t => {
  const db = await database(t);
  const id = 'aa000000-0000-4000-8000-000000000009';
  const item = 'aa000000-0000-4000-8000-000000000008';
  const run = (who, rev, actions) => asUser(db, who, 'select mvo_commit_mixed($1,$2,$3,$4,$5) as revision',
    [a, rev, id, JSON.stringify({ personalInbox: [{ id, name: 'Fictícia' }] }), JSON.stringify(actions)]);
  const note = { table: 'test_notes', id, before: null, fields: { content: 'Fictícia' } };
  await assert.rejects(run(b, 0, [note]), { code: '42501' });
  await assert.rejects(run(a, 0, [note, { table: 'compras', id: item, before: null, fields: { nome: 'Fictícia', quantidade: -1 } }]), { code: '23514' });
  assert.equal((await asUser(db, a, 'select * from test_notes')).length, 0);
  assert.equal((await asUser(db, a, 'select * from mvo_workspaces')).length, 0);
  assert.equal(Number((await run(a, 0, [note]))[0].revision), 1);
  assert.equal(Number((await run(a, 0, [note]))[0].revision), 1);
  assert.equal((await asUser(db, a, 'select * from test_notes')).length, 1);
  assert.equal((await asUser(db, b, 'select * from test_notes')).length, 0);
  const otherId = 'aa000000-0000-4000-8000-000000000007';
  await assert.rejects(asUser(db, a, 'select mvo_commit_mixed($1,$2,$3,$4,$5)',
    [a, 1, otherId, '{}', JSON.stringify([{ ...note, id: otherId }])]), { code: '23505' });
  assert.equal(Number((await asUser(db, a, 'select revision from mvo_workspaces'))[0].revision), 1);
});

test('fila privada entrega uma vez por lease e aplica retentativa e revogação', async t => {
  const db = await database(t);
  const [device] = await asUser(db, a, "insert into mvo_push_devices(endpoint,keys) values ('https://127.0.0.1:45000/ficticio','{}') returning id");
  assert.deepEqual(await asUser(db, b, 'select id from mvo_push_devices'), []);
  await assert.rejects(asUser(db, a, 'select * from mvo_claim_push(1)'), { code: '42501' });
  await db.query("insert into mvo_push_outbox(user_id,device_id,window_key,due_at) values ($1,$2,'ficticia',now())", [a, device.id]);
  const [first] = (await db.query('select * from mvo_claim_push(1)')).rows;
  assert.ok(first.lease);
  assert.equal((await db.query('select * from mvo_claim_push(1)')).rows.length, 0);
  const finish = async (lease, outcome) => (await db.query("select mvo_finish_push($1,'ficticia',$2,$3) as ok", [device.id,lease,outcome])).rows[0].ok;
  assert.equal(await finish(crypto.randomUUID(), 'aceita'), false);
  assert.equal(await finish(first.lease, 'retentar'), true);
  assert.equal((await db.query('select * from mvo_claim_push(1)')).rows.length, 0);
  await db.exec('update mvo_push_outbox set due_at=now()');
  const [second] = (await db.query('select * from mvo_claim_push(1)')).rows;
  assert.notEqual(first.lease, second.lease);
  assert.equal(await finish(second.lease, 'revogada'), true);
  assert.equal((await asUser(db, a, 'select enabled from mvo_push_devices'))[0].enabled, false);
});

test('plano semanal rejeita snapshot obsoleto da Agenda e reverte a revisão privada', async t => {
  const db = await database(t);
  const sql = 'select mvo_commit_study_plan($1,$2,$3,$4,$5) as revision';
  const records = JSON.stringify({ studyPlanning:[{name:'Disponibilidade fictícia'}] });
  await assert.rejects(asUser(db,b,sql,[a,0,crypto.randomUUID(),records,'[]']),{code:'42501'});
  const [event] = await asUser(db,a,"insert into agenda(titulo,inicio) values ('Trabalho fictício','2027-03-01T21:00Z') returning id");
  await assert.rejects(asUser(db,a,sql,[a,0,crypto.randomUUID(),records,'[]']),{code:'40001'});
  assert.deepEqual(await asUser(db,a,'select revision from mvo_workspaces'),[]);
  const agenda = JSON.stringify([[event.id,'2027-03-01T21:00:00.000Z',null,false]]);
  const retry = crypto.randomUUID();
  assert.equal(Number((await asUser(db,a,sql,[a,0,retry,records,agenda]))[0].revision),1);
  await asUser(db,a,"update agenda set inicio='2027-03-01T22:00Z' where id=$1",[event.id]);
  assert.equal(Number((await asUser(db,a,sql,[a,0,retry,records,agenda]))[0].revision),1);
  assert.deepEqual(await asUser(db,b,'select revision from mvo_workspaces'),[]);
});

test('plano segmentado reverte todos os segmentos diante de conflito e repete a operação uma só vez', async t=>{
  const db = await database(t);
  const ids = Array.from({length:20},()=>crypto.randomUUID());
  const existing = await asUser(db,a,"insert into agenda(titulo,inicio,fim) values ('Fictício direto','2027-03-05 10:00Z','2027-03-05 11:00Z') returning id");
  const late = {id:ids.at(-1),table:'agenda',before:null,fields:{titulo:'Proposta fictícia',inicio:'2027-03-05T10:30Z',fim:'2027-03-05T12:00Z',
    descricao:'Proposta da revisão fictícia'}};
  const actions = ids.slice(0,-1).map((id,i)=>({table:'habitos',id,before:null,fields:{nome:'Teste ' + i}}));
  const op = crypto.randomUUID();
  const sql = 'select mvo_commit_annual_plan($1,0,$2,$3::jsonb,$4::jsonb)';
  const args = (actions)=>[a,op,'{"rituais":[]}',JSON.stringify(actions)];
  await assert.rejects(asUser(db,a,sql,args([...actions,late])),{code:'23P01'});
  assert.deepEqual(await asUser(db,a,'select id from habitos'),[]);
  assert.deepEqual(await asUser(db,a,'select revision from mvo_workspaces'),[]);
  await assert.rejects(asUser(db,b,sql,args(actions)),{code:'42501'});
  await asUser(db,a,"update agenda set status='cancelado' where id=$1",[existing[0].id]);
  await asUser(db,a,sql,args([...actions,late]));
  await asUser(db,a,sql,args([...actions,late]));
  assert.equal((await asUser(db,a,'select id from habitos')).length,19);
  assert.deepEqual(await asUser(db,b,'select id from habitos'),[]);
  await asUser(db,a,"update agenda set descricao='Observação editada' where id=$1",[late.id]);
  await assert.rejects(asUser(db,a,"insert into agenda(titulo,inicio) values ('Conflito direto','2027-03-05T11:00Z')"),{code:'23P01'});
  await assert.rejects(asUser(db,a,"update agenda set status='agendado' where id=$1",[existing[0].id]),{code:'23P01'});
  await asUser(db,b,"insert into agenda(titulo,inicio) values ('Outro titular','2027-03-05T11:00Z')");
});

test('protege série não materializada e respeita cancelamento ou mudança individual',async t=>{
  const db = await database(t);
  const id = crypto.randomUUID();
  const rule = {id,name:'Série fictícia',start:'2027-01-04',validFrom:'2027-01-04',end:'2027-12-31',
    time:'09:00',zone:'America/Sao_Paulo',frequency:'semanal',interval:2,count:16,weekdays:[1,3],duration:3600000,protected:true};
  const save = (revision,rules)=>asUser(db,a,'select mvo_commit_workspace($1,$2,$3,$4)',[a,revision,crypto.randomUUID(),JSON.stringify({agendaRules:rules})]);
  const add = (owner,day)=>asUser(db,owner,"insert into agenda(titulo,inicio) values ('Teste direto',$1) returning id",[day]);
  await save(0,[rule]);
  await assert.rejects(add(a,'2027-01-20 12:30Z'),{code:'23P01'});
  await add(b,'2027-01-20 12:30Z');
  // Uma ocorrência normal continua bloqueada fora das 30 datas projetadas no cliente.
  await assert.rejects(add(a,'2027-02-17 12:30Z'),{code:'23P01'});
  await add(a,'2027-02-10 12:30Z');
  // O cancelamento individual impede a projeção daquele dia.
  await asUser(db,a,"insert into agenda(titulo,inicio,status,serie_id,serie_ocorrencia,serie_excecao) values ('Cancelado','2027-01-20 12:00Z','cancelado',$1,'2027-01-20',true)",[id]);
  await add(a,'2027-01-20 12:30Z');
  const version = {...rule,id:crypto.randomUUID(),root:id,validFrom:'2027-02-01',time:'15:00'};
  await save(1,[rule,version]);
  await add(a,'2027-02-17 12:45Z');
  await assert.rejects(add(a,'2027-02-17 18:15Z'),{code:'23P01'});
  await assert.rejects(save(2,[rule,version,{...rule,id:crypto.randomUUID(),name:'Outra série'}]),{code:'23P01'});
});
