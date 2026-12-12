import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const buckets = ['fotos-perfil', 'fotos-conquistas'];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQMcAAAAASUVORK5CYII=', 'base64');

export function configuration(env) {
  const target = new URL(env.MVO_TEST_URL);
  if (target.pathname !== '/' || target.username || target.password || target.search || target.hash) {
    throw new Error('Use somente a origem da API.');
  }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname);
  if (!local) {
    const ref = env.MVO_APPROVED_PROJECT;
    if (target.protocol !== 'https:' || !/^[a-z0-9]{20}$/.test(ref ?? '') ||
      target.host !== ref + '.supabase.co' || env.MVO_APPROVED_WRITES !== 'yes') {
      throw new Error('Projeto hospedado exige autorização explícita e referência correspondente.');
    }
    if (env.MVO_PROVISION_LOCAL) throw new Error('Este script só cria contas em loopback.');
  }
  const key = env.MVO_TEST_PUBLIC_KEY ?? '';
  const legacyClaim = jwtPayload(key);
  if (!key.startsWith('sb_publishable_') && legacyClaim?.role !== 'anon') {
    throw new Error('Use uma chave publicável ou anon.');
  }
  const provision = local && env.MVO_PROVISION_LOCAL === 'yes';
  const accounts = ['A', 'B'].map(letter => ({
    email: env['MVO_TEST_EMAIL_' + letter],
    password: env['MVO_TEST_PASSWORD_' + letter],
  }));
  if (!provision && (accounts.some(account => !account.email || !account.password) ||
    accounts[0].email.toLowerCase() === accounts[1].email.toLowerCase())) {
    throw new Error('Forneça duas contas fictícias diferentes e já confirmadas.');
  }
  return { base: target.origin, key, accounts, provision, plannerMigration: provision && env.MVO_TEST_PLANNER_MIGRATION === 'yes' };
}

function jwtPayload(key) {
  try { return JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()); }
  catch { return null; }
}

export async function verify(config, fetcher = fetch) {
  const { base, key, provision } = config;
  const id = randomUUID();
  const label = 'Teste fictício ' + id;
  const api = '/rest/v1/test_notes?id=eq.' + id;
  let path;
  let tokenA;
  const cleanup = [];
  let failure;
  const temporaryAccounts = ['a', 'b'].map(letter => ({
    email: 'mvo-' + letter + '-' + id + '@example.org', password: randomUUID(),
  }));

  async function request(url, { token, method = 'GET', body, headers = {} } = {}) {
    return fetcher(base + url, {
      method, headers: { apikey: key, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
      body, redirect: 'error', signal: AbortSignal.timeout(15000),
    });
  }

  function status(response, label, expected) {
    if (!expected.includes(response.status)) throw new Error(label + ' retornou HTTP ' + response.status);
  }

  const json = (object, other = {}) => ({
    ...other, body: JSON.stringify(object),
    headers: { 'Content-Type': 'application/json', ...other.headers },
  });
  const mutation = (token, method, body) => json(body, { token, method, headers: { Prefer: 'return=representation' } });
  const remove = token => ({ token, method: 'DELETE', headers: { Prefer: 'return=representation' } });

  async function authenticate(account) {
    const response = await request('/auth/v1/token?grant_type=password', json(account, { method: 'POST' }));
    status(response, 'Entrada', [200]);
    return response.json();
  }

  try {
    const accounts = provision ? temporaryAccounts : config.accounts;
    if (provision) {
      for (const account of accounts) {
        const response = await request('/auth/v1/signup', json(account, { method: 'POST' }));
        status(response, 'Cadastro local', [200, 201]);
      }
    }
    const wrongPassword = await request('/auth/v1/token?grant_type=password',
      json({ ...accounts[0], password: randomUUID() }, { method: 'POST' }));
    status(wrongPassword, 'Bloqueio de senha inválida', [400, 401]);
    const [a, b] = await Promise.all(accounts.map(authenticate));
    tokenA = a.access_token;
    const tokenB = b.access_token;
    assert.ok(tokenA && tokenB && a.user.id !== b.user.id, 'Sessões fictícias distintas');
    path = a.user.id + '/' + id + '.png';

    const session = await request('/auth/v1/user', { token: tokenA });
    status(session, 'Verificação de sessão', [200]);
    assert.ok((await session.json()).id === a.user.id, 'Sessão identificada');

    cleanup.push(async () => {
      const res = await request(api, remove(tokenA));
      status(res, 'Limpeza da nota fictícia', [200, 204]);
    });
    const add = await request('/rest/v1/test_notes', mutation(tokenA, 'POST', { id, content: label }));
    status(add, 'Criação de nota fictícia', [201]);
    assert.ok((await add.json())[0]?.id === id, 'Registro criado');


    const forgedId = randomUUID();
    cleanup.push(async () => {
      const res = await request('/rest/v1/test_notes?id=eq.' + forgedId, remove(tokenA));
      status(res, 'Limpeza da tentativa de escrita cruzada', [200, 204]);
    });
    const forged = await request('/rest/v1/test_notes',
      mutation(tokenB, 'POST', { id: forgedId, user_id: a.user.id, content: label }));
    status(forged, 'Bloqueio de criação cruzada', [401, 403]);

    const own = await request(api, { token: tokenA });
    status(own, 'Leitura da própria nota', [200]);
    assert.ok((await own.json())[0]?.content === label, 'Registro lido');
    const patched = await request(api, mutation(tokenA, 'PATCH', { content: label + ' atualizada' }));
    status(patched, 'Atualização da própria nota', [200]);
    assert.ok((await patched.json())[0]?.content === label + ' atualizada', 'Registro atualizado');

    for (const [name, options] of [
      ['Leitura cruzada', { token: tokenB }],
      ['Atualização cruzada', mutation(tokenB, 'PATCH', { content: 'Não deve gravar' })],
      ['Exclusão cruzada', remove(tokenB)],
    ]) {
      const response = await request(api, options);
      status(response, name, [200, 403, 404]);
      if (response.status === 200) assert.ok((await response.json()).length === 0, name);
    }
    const anonymous = await request(api);
    status(anonymous, 'Acesso anônimo', [200, 401, 403]);
    if (anonymous.status === 200) assert.ok((await anonymous.json()).length === 0, 'Sem leitura anônima');
    const untouched = await request(api, { token: tokenA });
    status(untouched, 'Persistência após acesso cruzado', [200]);
    assert.ok((await untouched.json())[0]?.content === label + ' atualizada', 'Nota intacta');
    const deleted = await request(api, remove(tokenA));
    status(deleted, 'Exclusão da própria nota fictícia', [200]);
    assert.ok((await deleted.json())[0]?.id === id, 'Registro excluído');
    const absent = await request(api, { token: tokenA });
    status(absent, 'Verificação da exclusão', [200]);
    assert.ok((await absent.json()).length === 0, 'Registro não encontrado');

    if (provision && config.plannerMigration) {
      // Só esta pilha descartável recebe registros para as novas migrações.
      const insert = (table, fields) => request('/rest/v1/' + table, mutation(tokenA, 'POST', fields));
      const doc = await insert('planner_records', { kind: 'documentos', title: 'Documento de teste' });
      status(doc, 'Documento fictício', [201]);
      const document = (await doc.json())[0];
      const project = await insert('planner_records', { kind: 'projects', title: 'Projeto de teste' });
      status(project, 'Projeto fictício', [201]);
      const taskId = randomUUID();
      const task = await insert('planner_tasks', { id: taskId, project_id: (await project.json())[0].id,
        title: 'Tarefa fictícia', scheduled_at: '2027-01-10T14:00:00Z' });
      status(task, 'Tarefa com agenda', [201]);
      const taskPath = '/rest/v1/planner_tasks?id=eq.' + taskId;
      const agendaPath = '/rest/v1/agenda?id=eq.' + taskId;
      const change = async (fields, expected) => {
        status(await request(taskPath, mutation(tokenA, 'PATCH', fields)), 'Atualização de tarefa', [200]);
        const response = await request(agendaPath, { token: tokenA });
        status(response, 'Agenda da tarefa', [200]);
        const events = await response.json();
        assert.ok(events.length === 1 && events[0].status === expected, 'Compromisso único e sincronizado');
      };
      await change({ scheduled_at: '2027-01-12T18:00:00Z', state: 'concluida' }, 'concluido');
      await change({ state: 'cancelada' }, 'cancelado');
      const crossed = await request('/rest/v1/planner_records?id=eq.' + document.id, { token: tokenB });
      status(crossed, 'Leitura cruzada de documento', [200]);
      assert.ok((await crossed.json()).length === 0, 'Documento oculto para outra conta');
      for (const kind of ['atendimentos','tratamentos','sintomas','diario','espiritual','social','destinos','roteiros','desejos','rituais','reminders','reminderMarks','auroraHistory']) {
        const payload = { date: '2027-01-02', reminder: randomUUID() };
        const created = await insert('planner_records', { kind, title: 'Registro fictício', payload });
        status(created, 'Persistência da coleção ' + kind, [201]);
        const id = (await created.json())[0].id;
        const denied = await request('/rest/v1/planner_records?id=eq.' + id, { token: tokenB });
        status(denied, 'Leitura cruzada da coleção ' + kind, [200]);
        assert.ok((await denied.json()).length === 0, 'Novo registro isolado');
      }
      const secondRitual = await insert('planner_records', { kind: 'rituais', title: 'Ritual duplicado', payload: { date: '2027-01-02' } });
      status(secondRitual, 'Bloqueio de ritual duplicado', [409]);
      const memory = await insert('aurora_memory', { category: 'preferencia', title: 'Fictícia', content: 'Preferência de teste' });
      status(memory, 'Memória fictícia da Aurora', [201]);
      const memoryPath = '/rest/v1/aurora_memory?id=eq.' + (await memory.json())[0].id;
      const foreign = await request(memoryPath, { token: tokenB });
      status(foreign, 'Memória de outra conta', [200]);
      assert.ok((await foreign.json()).length === 0, 'Memória da Aurora isolada');
      status(await request(memoryPath, mutation(tokenA, 'PATCH', { content: 'Revisada em teste' })), 'Correção da memória', [200]);
      status(await request(memoryPath, remove(tokenA)), 'Exclusão da memória fictícia', [200]);
      const forgedJob = await insert('aurora_check_jobs', { user_id: a.user.id, window_key: 'ficticia', due_at: '2027-03-01T00:00:00Z' });
      status(forgedJob, 'Bloqueio de escrita na fila pelo cliente', [403]);
      const directExecutor = await request('/rest/v1/rpc/aurora_apply_record_batch', json({
        owner_id: a.user.id, command_id: randomUUID(), actions: [{ type: 'hydration', date: '2027-01-02', value: 200 }], approved: true,
      }, { token: tokenA, method: 'POST' }));
      status(directExecutor, 'Cliente não pode invocar o executor privado', [403, 404]);
      status(await insert('account_experience', { nickname: 'Perfil fictício', assistant_name: 'Íris', palette: 'oceano' }),
        'Preferências da conta', [201]);
      const visibility = await request('/rest/v1/account_experience', { token: tokenB });
      status(visibility, 'Experiência de outra conta', [200]);
      assert.ok((await visibility.json()).length === 0, 'Preferências isoladas');
      const custom = await insert('custom_areas', { name: 'Projeto fictício personalizado' });
      status(custom, 'Área personalizada', [201]);
      const customId = (await custom.json())[0].id;
      const deniedItem = await request('/rest/v1/custom_area_items', mutation(tokenB, 'POST', {
        area_id: customId, title: 'Item cruzado', kind: 'tarefa',
      }));
      status(deniedItem, 'Vínculo cruzado da área bloqueado', [409]);
      const objectName = a.user.id + '/' + document.id + '/' + id + '.png';
      const objectPath = '/storage/v1/object/documentos-privados/' + objectName;
      const upload = token => request(objectPath, { token, method: 'POST', body: png, headers: { 'Content-Type': 'image/png' } });
      status(await upload(tokenB), 'Bloqueio de arquivo cruzado', [400, 401, 403, 404]);
      status(await upload(tokenA), 'Arquivo privado do proprietário', [200, 201]);
      const signed = token => request('/storage/v1/object/sign/documentos-privados/' + objectName,
        json({ expiresIn: 60 }, { token, method: 'POST' }));
      status(await signed(tokenB), 'Bloqueio de assinatura cruzada de documento', [400, 401, 403, 404]);
      const own = await signed(tokenA);
      status(own, 'Assinatura de documento pelo proprietário', [200]);
      const signedURL = (await own.json()).signedURL;
      assert.ok(typeof signedURL === 'string' && signedURL.startsWith('/object/sign/'), 'Documento recebe URL assinada');
      const file = await request('/storage/v1' + signedURL);
      status(file, 'Download de documento', [200]);
      assert.ok(Buffer.from(await file.arrayBuffer()).equals(png), 'Documento íntegro');
    }

    for (const bucket of buckets) {
      const object = '/storage/v1/object/' + bucket + '/' + path;
      const upload = token => ({ token, method: 'POST', body: png, headers: { 'Content-Type': 'image/png' } });
      cleanup.push(async () => {
        const res = await request('/storage/v1/object/' + bucket,
          json({ prefixes: [path] }, { token: tokenA, method: 'DELETE' }));
        status(res, 'Limpeza da foto fictícia', [200, 204]);
      });
      const crossedUpload = await request(object, upload(tokenB));
      status(crossedUpload, 'Bloqueio de upload cruzado', [400, 401, 403, 404]);
      status(await request(object, upload(tokenA)), 'Upload privado', [200, 201]);
      const publicPhoto = await request('/storage/v1/object/public/' + bucket + '/' + path);
      status(publicPhoto, 'Bucket privado', [400, 401, 403, 404]);
      const sign = token => request('/storage/v1/object/sign/' + bucket + '/' + path,
        json({ expiresIn: 60 }, { token, method: 'POST' }));
      status(await sign(tokenB), 'Bloqueio de assinatura cruzada', [400, 401, 403, 404]);
      const signed = await sign(tokenA);
      status(signed, 'Assinatura da própria foto', [200]);
      const value = (await signed.json()).signedURL;
      assert.ok(typeof value === 'string' && value.startsWith('/object/sign/'), 'URL assinada emitida');
      const image = await request('/storage/v1' + value);
      status(image, 'Leitura da foto assinada', [200]);
      assert.ok(Buffer.from(await image.arrayBuffer()).equals(png), 'Foto íntegra');
    }
    if (config.plannerMigration && process.env.MVO_TEST_SERVICE_KEY) {
      console.log('Auth, PostgREST e Storage legados verificados.');
      const { verifyPersistent } = await import('./persistent.mjs');
      await verifyPersistent(config, accounts);
    }
  } catch (error) {
    failure = error;
  } finally {
    for (const dispose of cleanup.reverse()) {
      try { await dispose(); } catch { failure ??= new Error('Não foi possível limpar todos os artefatos fictícios desta execução.'); }
    }
  }
  if (failure) throw failure;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await verify(configuration(process.env));
    console.log('Supabase: autenticação, CRUD sintético, isolamento e fotos privadas verificados.');
  } catch (error) {
    if (error instanceof TypeError) {
      const code = String(error.cause?.code ?? '').replace(/[^A-Z0-9_]/g, '').slice(0, 40);
      const location = error.stack?.match(/(?:persistent|supabase|full-backup|store|monitor-disposable)\.(?:mjs|js):\d+:\d+/)?.[0];
      console.error('Falha de tipo ou de conexão.', code, location ?? '');
    } else console.error(error.message);
    process.exitCode = 1;
  }
}
