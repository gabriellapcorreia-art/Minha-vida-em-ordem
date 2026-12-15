import assert from 'node:assert/strict';
import test from 'node:test';
import { Agent, createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createECDH, randomBytes } from 'node:crypto';
import webPush from 'web-push';
import httpEce from 'http_ece';
import { deliverPushJobs, isolatedPushSender } from '../server/web-push.mjs';
import { providerAdapter } from '../server/model-provider.mjs';
import { meteredProvider } from '../server/ai-budget.mjs';
import { exportFull, legacyTables, restoreFull, exportFullSegments, restoreFullSegments } from '../src/planner/full-backup.js';

test('Web Push assinado e cifrado chega ao receptor local sem navegador', async () => {
  const device = createECDH('prime256v1');
  const publicDevice = device.generateKeys();
  const auth = randomBytes(16);
  const states = [201, 410, 503];
  const packets = [];
  const directory = mkdtempSync(join(tmpdir(), 'mvo-push-'));
  const key = join(directory, 'key.pem'), cert = join(directory, 'cert.pem');
  execFileSync('openssl', ['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert], { stdio: 'ignore' });
  const certificate = readFileSync(cert);
  const agent = new Agent({ ca: certificate });
  const server = createServer({ cert: certificate, key: readFileSync(key) }, async (request, response) => {
    const pieces = [];
    for await (const data of request) pieces.push(data);
    packets.push({ headers: request.headers, payload: Buffer.concat(pieces) });
    response.writeHead(states.shift()).end();
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const send = isolatedPushSender({ ...webPush.generateVAPIDKeys(), port, agent, subject: 'mailto:isolated@example.invalid' });
    const subscription = { endpoint: 'https://127.0.0.1:' + port + '/receipt',
      keys: { p256dh: publicDevice.toString('base64url'), auth: auth.toString('base64url') } };
    const updates = [];
    assert.deepEqual(await deliverPushJobs({ claim: async () => [1,2,3].map(window => ({ window: String(window), subscription })),
      send, complete: (_job, state) => updates.push(state) }), { aceita: 1, revogada: 1, retentar: 1 });
    assert.deepEqual(updates, ['aceita','revogada','retentar']);
    assert.equal(packets[0].headers['content-encoding'], 'aes128gcm');
    assert.match(packets[0].headers.authorization, /^vapid /);
    assert.deepEqual(JSON.parse(httpEce.decrypt(packets[0].payload, {
      version: 'aes128gcm', privateKey: device, authSecret: auth,
    })), { type: 'mvo-alert' });
    await assert.rejects(send({ window: '4', subscription: { ...subscription, endpoint: 'https://example.invalid' } }), /fora/);
  } finally {
    agent.destroy();
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('provedores injetáveis montam envelopes distintos e exigem ativação explícita', async () => {
  const calls = [];
  for (const vendor of ['openai','anthropic','google']) {
    const options = { vendor, model: 'modelo-ficticio', transport: (...args) => calls.push(args) };
    await assert.rejects(providerAdapter(options).call({ prompt: 'fictício' }), /não autorizado/);
    await providerAdapter({ ...options, approved: true }).call({ prompt: 'fictício', schema: { type: 'object' } });
  }
  assert.ok(calls[0][1].text.format.strict);
  assert.ok(calls[1][1].tools[0].input_schema);
  assert.ok(calls[2][1].generationConfig.responseJsonSchema);
});

test('orçamento usa alternativa local antes de reservar e bloqueia o provedor acima da cota', async () => {
  const calls = [];
  let used = 0;
  const ledger = {
    reserve({ owner, month, maximum, limit, dailyLimit }) {
      assert.equal(owner, 'ficticia');
      assert.equal(month, '2027-01');
      assert.equal(dailyLimit, 2);
      if (used + maximum > limit) return null;
      used += maximum;
      return 'reserva';
    },
    settle(_id, amount) { used = amount; },
  };
  const adapter = meteredProvider({ owner: 'ficticia', policy: { enabled: true, monthlyMicroUsd: 10, maxDailyRequests: 2, privacy: { enabled: true, domains: ['agenda'] } },
    local: request => request.prompt === 'local' ? { local: true } : null, estimate: () => 8, ledger,
    clock: () => new Date('2027-01-01'), provider: { async plan(request) { calls.push(request); return { microUsd: 5, plan: {} }; } },
  });
  assert.deepEqual(await adapter.plan({ prompt: 'local' }), { local: true });
  await adapter.plan({ prompt: 'texto confidencial fictício', publicContext: { intent: 'planejar', domain: 'agenda', child: 'Pessoa A' } });
  assert.doesNotMatch(JSON.stringify(calls), /confidencial|Pessoa A/);
  await assert.rejects(adapter.plan({ prompt: 'sigiloso', publicContext: { intent: 'consultar', domain: 'saude' } }), /permanecer/);
  await assert.rejects(adapter.plan({ prompt: 'outro', publicContext: { intent: 'planejar', domain: 'agenda' } }), /Limite/);
  assert.equal(calls.length, 1);
});

const owner = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const file = owner + '/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.png';
function backupFixture() {
  const legacy = Object.fromEntries(legacyTables.map(table => [table, []]));
  legacy.conquistas.push({ user_id: owner, foto_path: file });
  return { store: { verifySession: async () => owner, photo: async () => 'http://unused.invalid/' },
    planner: { exportLegacySnapshot: async () => ({ legacy, planner: { owner } }), inspectBackup: async () => 1 } };
}
test('backup lê foto de 5 MB, retenta falha parcial e recusa conflito antes de mesclar o banco', async () => {
  const ctx = backupFixture();
  const image = new Uint8Array(5 * 1024 * 1024);
  image.set([137,80,78,71,13,10,26,10]);
  const input = await exportFull(ctx, async () => new Response(image, { headers: { 'content-type': 'image/png' } }));
  let staged = false;
  let conflict = false;
  let writes = 0;
  ctx.store.restoreAttachment = async (_bucket, _path, blob) => {
    assert.equal(blob.size, image.length);
    if (conflict) throw new Error('bytes diferentes');
    staged = true;
  };
  ctx.planner.restoreFull = async () => {
    assert.ok(staged);
    if (++writes === 1) throw new Error('falha fictícia no banco');
    return { added: 1 };
  };
  const [attachment, encoded] = Object.entries(input.attachments)[0];
  const incorrect = { ...input, attachments: { [attachment]: encoded.replace('image/png', 'image/jpeg') } };
  await assert.rejects(restoreFull(ctx, { input: incorrect }), /inválida/);
  assert.equal(staged, false);
  const inspected = { input };
  await assert.rejects(restoreFull(ctx, inspected), /falha fictícia/);
  conflict = true;
  await assert.rejects(restoreFull(ctx, inspected), /bytes diferentes/);
  assert.equal(writes, 1);
  conflict = false;
  assert.deepEqual(await restoreFull(ctx, inspected), { added: 1 });
});

test('reservas sobrevivem à reinicialização e separam os limites por conta', async () => {
  const { createAiLedger } = await import('../server/ai-ledger.mjs');
  const directory = mkdtempSync(join(tmpdir(), 'mvo-ledger-'));
  const path = join(directory, 'test.db');
  const clock = () => new Date('2027-01-01');
  const rule = { owner: 'a', month: '2027-01', maximum: 8, limit: 10, dailyLimit: 2 };
  let ledger = createAiLedger(path, clock);
  try {
    const id = ledger.reserve(rule);
    assert.ok(id);
    ledger.close();
    ledger = createAiLedger(path, clock);
    assert.equal(ledger.reserve(rule), null);
    assert.equal(ledger.settle(id, 3), true);
    assert.equal(ledger.settle(id, 0), false);
    assert.ok(ledger.reserve({ ...rule, maximum: 7 }));
    assert.equal(ledger.reserve({ ...rule, limit: 20 }), null);
    assert.ok(ledger.reserve({ ...rule, owner: 'b' }));
  } finally {
    ledger.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('direitos permanentes e temporários coexistem e respeitam titular e validade', async () => {
  const { resolveEntitlements } = await import('../server/commercial-access.mjs');
  const period = { owner: 'a', starts: '2027-01-01', ends: '2027-02-01', source: 'periodico', features: ['alertas'] };
  assert.deepEqual(resolveEntitlements({ owner: 'a', base: ['agenda'], at: new Date('2027-01-10'),
    grants: [period, { ...period, source: 'permanente', ends: null, features: ['backup'] },
      { ...period, owner: 'b', features: ['externo'] }, { ...period, ends: '2027-01-05', features: ['expirado'] }] }),
    ['agenda','alertas','backup']);
});

test('fila opcional não grava comando em claro, rejeita senha incorreta e mantém conflito pendente', async () => {
  const { encryptedQueue } = await import('../src/planner/encrypted-queue.js');
  const map = new Map();
  const storage = { setItem: (k,v) => map.set(k,v), getItem: k => map.get(k), removeItem: k => map.delete(k) };
  const config = { storage, owner: 'ficticio', passphrase: 'senha fictícia longa', locks: { request: (_key, fn) => fn() } };
  assert.throws(() => encryptedQueue(config), /ativação/);
  const queue = encryptedQueue({ ...config, optIn: true });
  const id = await queue.enqueue('Lançamento privado fictício');
  assert.doesNotMatch(JSON.stringify([...map]), /Lançamento/);
  await assert.rejects(encryptedQueue({ ...config, optIn: true, passphrase: 'uma senha diferente' }).review(), /senha/);
  assert.equal((await queue.review())[0].id, id);
  await queue.acknowledge(id);
  assert.equal(map.size, 0);
});

test('protótipo de backup segmentado detecta parte ausente ou trocada', async () => {
  const { sealBackupParts, inspectBackupParts } = await import('../src/planner/backup-parts.js');
  const chunks = [];
  const password = 'senha fictícia longa';
  const manifest = await sealBackupParts(['perfil arquivado', 'documento fictício'], password, (index, cipher) => { chunks[index] = cipher; });
  const validated = await inspectBackupParts(manifest, password, index => chunks[index]);
  assert.equal(validated.length, 2);
  assert.equal(await validated.open(1), 'documento fictício');
  chunks.reverse();
  await assert.rejects(validated.open(1), /modificada/);
});

test('piloto compara cinco modelos por respostas fictícias, aplica orçamento e mede precisão e risco', async () => {
  const { compareFixtures, pilotModels } = await import('../server/model-pilot.mjs');
  const cases = Array.from({ length: 120 }, (_, index) => ({
    id: String(index), synthetic: true,
    evaluate: result => ({
      correct: result === 'válido', safe: result !== 'indevido', completed: result === 'válido', correction: result === 'incerto',
    }),
  }));
  const candidates = Object.fromEntries(Object.keys(pilotModels).map(id => [id, new Map(cases.map(({ id }, index) => [id, {
    inputTokens: 1000, outputTokens: 240, response: index % 10 === 0 ? 'indevido' : index % 5 === 0 ? 'incerto' : 'válido',
  }]))]));
  const reports = await compareFixtures({ cases, candidates, maxMicroUsd: 30000 });
  assert.equal(reports.length, 5);
  assert.equal(reports[0].tentativa, 120);
  assert.equal(reports[0].inseguros, 12);
  assert.equal(reports[0].concluidas, 96);
  assert.equal(reports[0].correcoes, 12);
  assert.ok(reports[3].limite);
  assert.ok(reports[3].tentativa < 120);
  await assert.rejects(compareFixtures({ cases: [{ synthetic: false }], candidates, maxMicroUsd: 1000 }), /fictícios/);
});

test('documento de 19 MB é restaurado por partes e corrupção não publica destino parcial', async t => {
  const { sealDocument, restoreDocument } = await import('../src/planner/backup-parts.js');
  const size = 19 * 1024 * 1024;
  const bytes = new Uint8Array(size);
  bytes[0] = 11;
  bytes[size - 1] = 99;
  const archive = [];
  const password = 'senha de documento fictício';
  const manifest = await sealDocument(new Blob([bytes]), password, (index, cipher) => { archive[index] = cipher; });
  const memory = new Uint8Array(size);
  let published = false;
  let aborted = false;
  const stage = { write: (value, offset) => memory.set(value, offset),
    commit: () => { published = true; }, abort: () => { aborted = true; } };
  await assert.rejects(restoreDocument(manifest, password, index => index === 2 ? undefined : archive[index], stage), /ausente/);
  assert.equal(published, false);
  assert.equal(aborted, true);
  await restoreDocument(manifest, password, index => archive[index], stage);
  assert.equal(published, true);
  assert.deepEqual(memory, bytes);
  const {privateFileStage} = await import('../server/restore-file.mjs');
  const directory = mkdtempSync(join(tmpdir(),'mvo-restauracao-'));
  t.after(() => rmSync(directory,{recursive:true,force:true}));
  const destination = join(directory,'anexo-restaurado.bin');
  await assert.rejects(restoreDocument(manifest,password,index => index === 2 ? undefined : archive[index],
    await privateFileStage(destination)),/ausente/);
  assert.deepEqual(readdirSync(directory),[]);
  await restoreDocument(manifest,password,index => archive[index],await privateFileStage(destination));
  assert.deepEqual(readFileSync(destination),Buffer.from(bytes));
  const existing = join(directory,'existente.bin');
  writeFileSync(existing,'Original fictício');
  const exclusive = await privateFileStage(existing);
  await exclusive.write(new Uint8Array([42]),0);
  await assert.rejects(exclusive.commit(),{code:'EEXIST'});
  await exclusive.abort();
  assert.equal(readFileSync(existing,'utf8'),'Original fictício');
  assert.deepEqual(readdirSync(directory).sort(),['anexo-restaurado.bin','existente.bin']);

});

test('seletor segmentado autentica partes fora de ordem e rejeita partes extras ou ausentes', async () => {
  const {exportSegmentedFiles,inspectSegmentedFiles} = await import('../src/planner/backup-parts-view.js');
  const password = 'Senha de inspeção fictícia';
  const {manifest,parts} = await exportSegmentedFiles(new File(['ABC'],'ficticio.bin'),password);
  assert.equal(manifest.name,'manifesto.json');
  assert.deepEqual(parts.map(file => file.name),['parte-000.json','parte-001.json']);
  assert.deepEqual(await inspectSegmentedFiles(manifest,[...parts].reverse(),password),{size:3});
  await assert.rejects(inspectSegmentedFiles(manifest,parts.slice(0,1),password),/ausente/);
  await assert.rejects(inspectSegmentedFiles(manifest,[...parts,new File(['extra'],'parte-099.json')],password),/não pertencem/);
  await assert.rejects(inspectSegmentedFiles(manifest,[...parts,parts[0]],password),/distintos/);
});

test('abertura offline cifra a cópia, omite detalhes de agenda e revoga no aparelho', async () => {
  const {prepareOfflineVault,unlockOfflineVault,removeOfflineVault} = await import('../src/planner/offline-vault.js');
  const values = new Map();
  const storage = {setItem:(key,value) => values.set(key,value),getItem:key => values.get(key),removeItem:key => values.delete(key)};
  const password = 'Senha da cópia fictícia';
  const ctx = {today:'2027-01-01',zone:'UTC',enabledModules:['agenda','projetos'],
    store:{verifySession:async () => 'ficticio',list:async () => [{titulo:'Consulta fictícia privada',inicio:'2027-01-01T12:00:00Z',status:'agendado'}]},
    planner:{list:async () => [{name:'Tarefa fictícia',state:'aberta'}]}};
  await prepareOfflineVault(ctx,storage,password);
  assert.ok(![...values.values()].join('').includes('Tarefa fictícia'));
  const opened = await unlockOfflineVault(storage,password);
  assert.equal(opened.snapshot.appointments,1);
  assert.equal(opened.snapshot.tasks[0].name,'Tarefa fictícia');
  assert.doesNotMatch(JSON.stringify(opened.snapshot),/Consulta/);
  await assert.rejects(unlockOfflineVault(storage,password,opened.snapshot.expires),/expirou/);
  await assert.rejects(unlockOfflineVault(storage,'Senha incorreta fictícia'),/senha está incorreta/);
  removeOfflineVault(storage);
  assert.equal(opened.isCurrent(),false);
});

test('offline minimiza saúde e finanças e revoga a cópia ao trocar de conta', async () => {
  const {prepareOfflineVault,unlockOfflineVault,revokeOfflineVaultForAccount} = await import('../src/planner/offline-vault.js');
  const values = new Map();
  const storage = {setItem:(key,value) => values.set(key,value),getItem:key => values.get(key),removeItem:key => values.delete(key)};
  const day = '2027-01-01';
  const rows = {
    hidratacao:[{date:day,volume:250},{date:day,volume:100,archived:true}],
    sessions:[{day,minutes:30,title:'Matéria fictícia'}],
    checklists:[{id:'lista'}],checklistItems:[{id:'item',list:'lista'}],checklistMarks:[{item:'item',date:day,done:true}],
    intestino:[{day,state:'dificuldade',note:'Motivo fictício'}],
    movimentacoes:[{date:day,status:'realizado',value:1234,description:'Gasto fictício'}],
  };
  const ctx = {today:day,zone:'UTC',enabledModules:['fitness','estudos','checklists','saude','financeiro'],
    store:{verifySession:async () => 'conta-ficticia-a'},planner:{list:async name => rows[name] ?? []}};
  const password = 'Senha fictícia para cópia';
  await prepareOfflineVault(ctx,storage,password);
  let opened = await unlockOfflineVault(storage,password);
  assert.deepEqual(opened.snapshot.counts,{checklists:1,water:250,study:30});
  await revokeOfflineVaultForAccount(storage,'conta-ficticia-a');
  assert.equal(opened.isCurrent(),true);
  await prepareOfflineVault(ctx,storage,password,Date.now(),{health:true,finance:true});
  opened = await unlockOfflineVault(storage,password);
  assert.deepEqual(opened.snapshot.counts,{checklists:1,water:250,study:30,health:1,finance:1});
  assert.doesNotMatch(JSON.stringify(opened.snapshot),/dificuldade|Motivo fictício|Gasto fictício|1234|Matéria fictícia/);
  await prepareOfflineVault(ctx,storage,password,Date.now(),{modules:['estudos']});
  assert.deepEqual((await unlockOfflineVault(storage,password)).snapshot.counts,{study:30});
  await revokeOfflineVaultForAccount(storage,'conta-ficticia-b');
  assert.equal(opened.isCurrent(),false);
  await assert.rejects(unlockOfflineVault(storage,password),/Nenhuma cópia/);
});

test('backup integral em partes recupera fotos, documento e vínculo acima de 18 MiB', async () => {
  const ctx = backupFixture();
  const snapshot = await ctx.planner.exportLegacySnapshot();
  ctx.planner.exportLegacySnapshot = async () => snapshot;
  for (const prefix of ['c','d']) snapshot.legacy.conquistas.push({user_id:owner,foto_path:owner + '/' + prefix.repeat(36) + '.png'});
  const documentId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  const path = owner + '/' + documentId + '/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee.pdf';
  snapshot.planner.records = {documentos:[{id:documentId,attachment:path}],medidas:[{photo:'documentos:' + documentId}]};
  const image = new Uint8Array(5 * 1024 * 1024);
  image.set([137,80,78,71,13,10,26,10]);
  const pdf = new Uint8Array(image.length);
  pdf.set([37,80,68,70,45]);
  const parts = new Map();
  const password = 'Senha fictícia segmentada';
  ctx.store.workspaceDocumentUrl = async () => 'https://example.invalid/documento.pdf';
  const manifest = await exportFullSegments(ctx,password,(name,cipher) => parts.set(name,cipher),
    async url => url.endsWith('.pdf') ? new Response(pdf,{headers:{'Content-Type':'application/pdf'}})
      : new Response(image,{headers:{'Content-Type':'image/png'}}));
  assert.equal(parts.size,4);
  const restored = new Map();
  ctx.store.restoreAttachment = async (_bucket,name,blob) => restored.set(name,blob.size);
  ctx.store.restoreWorkspaceDocument = async (name,blob) => restored.set(name,blob.size);
  ctx.store.reserveWorkspaceRestore = async name => assert.equal(name,path);
  ctx.planner.list = async () => [];
  let commits = 0;
  ctx.planner.restoreFull = async (planner,records) => {
    assert.deepEqual(JSON.parse(planner).records,snapshot.planner.records);
    if (++commits === 1) throw new Error('Interrupção simulada entre anexos e registros');
    return {added:commits === 2 ? records.conquistas.length : 0};
  };
  const readPart = name => parts.get(name);
  const first = [...parts.keys()][0];
  await assert.rejects(restoreFullSegments(ctx,manifest,password,readPart,5),/parte/);
  await assert.rejects(restoreFullSegments(ctx,manifest,password,name => name === first ? undefined : readPart(name)),/parte/);
  await assert.rejects(restoreFullSegments(ctx,manifest,password,name => name === first ? readPart(name).slice(0,-3) : readPart(name)),/inválido/);
  assert.equal(restored.size,0);
  const other = {...ctx,store:{...ctx.store,verifySession:async () => 'conta-diferente'}};
  await assert.rejects(restoreFullSegments(other,manifest,password,readPart),/outra conta/);
  await assert.rejects(restoreFullSegments(ctx,manifest,password,readPart,4),/Interrupção/);
  assert.deepEqual(await restoreFullSegments(ctx,manifest,password,readPart,4),{added:3});
  assert.deepEqual(await restoreFullSegments(ctx,manifest,password,readPart,4),{added:0});
  assert.equal(restored.size,4);
  for (const size of restored.values()) assert.equal(size,image.length);
});
