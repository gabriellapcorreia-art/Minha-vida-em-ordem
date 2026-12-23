import { goalProgress } from '../../src/planner/rules.js';
import { habitScheduled } from '../../src/planner/habit-schedule.js';
import { prepareReviewActions } from '../../src/planner/review-actions.js';
import { applyPlanningImport, preparePlanningImport } from '../../src/planner/planning-import.js';
import { verifyTestAccess } from './test-access.mjs';
import { openArea, accountAction } from '../navigation.cjs';
import { workspaceDocumentStage } from '../../src/planner/document-restore.js';
import { restoreDocument, sealDocument } from '../../src/planner/backup-parts.js';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { buildHomologation } from '../homologation-build.mjs';
import { verifyAllGroupsMonth } from './all-groups-month.mjs';
import { verifyGroupFourMonth } from './group-four-month.mjs';
import { verifyLifeMonth } from './life-month.mjs';
import { syncLifeEvent, validateLifeRecord } from '../../src/life/operations.js';
import { goalCorrection } from '../../src/planner/goals.js';
import { verifyProductivityMonth } from './productivity-month.mjs';
import { materializeAgenda } from '../../src/planner/agenda-rules.js';
import { decideHabitReminder, habitReminderModels } from '../../src/planner/habit-reminders.js';
import { verifyDailyWeek } from './daily-week.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { spawn } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createPlanner, collections } from '../../src/planner/store.js';
import { createStore } from '../../src/store.js';
import { supabaseRepository } from '../../src/planner/supabase-repository.js';
import { dayInZone } from '../../src/domain.js';
import { prepareBatch, executeBatch } from '../../src/planner/aurora-executor.js';
import { pushQueue } from '../../server/push-queue.mjs';
import { defaultAlerts } from '../../src/planner/aurora-monitor.js';
import { exportFull, inspectFull, restoreFull, exportFullSegments, restoreFullSegments } from '../../src/planner/full-backup.js';
import { sealBackup, openBackup } from '../../src/planner/encrypted-backup.js';
import { monitorClient, scheduledCycle } from '../../server/monitor-disposable.mjs';

const unlock = result => { if (result.error) throw result.error; return result.data; };
const client = (base, key) => createClient(base, key, { auth: { persistSession: false, autoRefreshToken: false } });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGOc4pXDwMDAxMDAwMDAAAAPygFOEnAE6gAAAABJRU5ErkJggg==', 'base64');

export async function verifyPersistent(config, accounts, env = process.env) {
  if (!config.provision || !config.plannerMigration || env.MVO_DISPOSABLE !== 'yes') return;
  const first = client(config.base, config.key);
  const second = client(config.base, config.key);
  const stranger = client(config.base, config.key);
  await Promise.all([first, second, stranger].map((db, index) => db.auth
    .signInWithPassword(accounts[index < 2 ? 0 : 1]).then(unlock)));
  console.log('Etapa descartável concluída: autenticação em três sessões.');
  const owner = unlock(await first.auth.getUser()).user.id;
  const ownerB = unlock(await stranger.auth.getUser()).user.id;
  const core = createStore(first, owner);
  const coreB = createStore(stranger, ownerB);
  const make = (db, store) => createPlanner(null, store.verifySession, null, supabaseRepository(db));
  const p1 = make(first, core);
  const p2 = make(second, createStore(second, owner));
  const pB = make(stranger, coreB);
  const today = dayInZone(new Date());
  const seed = {
    experience: { configured: true, nickname: 'Perfil fictício', assistant: 'Íris', palette: 'oceano', proactivity: 'ativa',
      theme: 'automatico', style: 'direto', enabled: ['financeiro', 'metas', 'projetos', 'agenda', 'lembretes', 'backup', 'aurora-config', 'estudos', 'biblioteca', 'conquistas'] },
    checklistMarks: { item: crypto.randomUUID(), date: today }, reminderMarks: { reminder: crypto.randomUUID(), date: today },
    goals: { state: 'ativa', mode: 'manual', target: 10, deadline: today },
    tasks: { state: 'aberta', deadline: today }, lembretes: {},
    reminders: { date: today, frequency: 'nenhuma' }, movimentacoes: { type: 'despesa', value: 200, date: today, status: 'realizado' },
    auroraPreferences: { ...defaultAlerts, enabled: true, at: '00:00', budget: 100, areas: ['financas','metas','projetos','agenda','lembretes'] },
    // Operações existentes na auditoria não são parte da exportação de dados ativos.
    auroraOperations: { journal: [], count: 0, date: new Date().toISOString() },
  };
  const rows = await Promise.all([p1.save('personalInbox', { name: 'Sessão 1' }), p2.save('personalInbox', { name: 'Sessão 2' })]);
  assert.equal((await p2.list('personalInbox')).length, 2, 'Concorrência entre dispositivos preserva as duas gravações');
  for (const kind of collections) {
    if (kind === 'personalInbox') continue;
    const result = await p1.save(kind, { name: 'Exemplo ' + kind, ...seed[kind] });
    assert.ok((await p2.list(kind)).some(row => row.id === result.id), 'Persistência e sincronização de ' + kind);
    await p2.save(kind, { done: true }, result.id);
    assert.ok((await p1.list(kind)).some(row => row.id === result.id && row.done), 'Edição persistida de ' + kind);
    assert.ok(!(await pB.list(kind)).length, 'Coleção isolada ' + kind);
  }
  console.log('Etapa descartável concluída: persistência das coleções.');
  const attempted = await stranger.rpc('mvo_commit_workspace', {
    owner_id: owner, expected_revision: 0, operation_id: crypto.randomUUID(), new_records: {},
  });
  assert.equal(attempted.error?.code, '42501');
  const renewed = unlock(await second.auth.refreshSession());
  assert.equal(renewed.user.id, owner);
  assert.ok((await p2.list('personalInbox')).some(row => row.id === rows[0].id), 'Leitura após renovar sessão');

  const conversation = { planner: p1, store: core, today, zone: 'America/Sao_Paulo', enabledModules: ['agenda','financeiro','projetos'] };
  const mixed = await prepareBatch(conversation, 'marcar revisão fictícia amanhã às 14h; gastei 12 reais com caderno');
  assert.equal((await executeBatch(p1, mixed)).applied, 2);
  assert.equal((await executeBatch(p1, mixed)).duplicate, true);
  const [event] = await core.list('agenda');
  const cancel = await prepareBatch(conversation, 'cancelar compromisso: revisão fictícia');
  assert.equal((await executeBatch(p1, cancel, true)).applied, 1);
  assert.equal((await core.list('agenda')).find(row => row.id === event.id).status, 'cancelado');
  const task = await p1.save('tasks', { name: 'Tarefa com vínculo fictício', state: 'aberta', deadline: today });
  await core.add('agenda', { id: task.id, titulo: task.name, inicio: new Date(today + 'T15:00:00Z').toISOString() });
  const linked = await prepareBatch(conversation, 'adiar compromisso: Tarefa com vínculo fictício | data=amanhã | hora=15:30');
  assert.equal((await executeBatch(p1, linked)).applied, 2);
  const updatedTask = (await p2.list('tasks')).find(row => row.id === task.id);
  assert.equal(updatedTask.agendaTime, '15:30');
  assert.equal((await core.list('agenda')).filter(row => row.id === task.id).length, 1);
  const daily = { ...conversation, enabledModules: [...conversation.enabledModules, 'fitness','lembretes','habitos','checklists'] };
  const habits = await prepareBatch(daily, 'criar hábitos: Alongamento fictício; criar lembrete: Preparar água | amanhã | 08h');
  assert.equal((await executeBatch(p1, habits)).applied, 2);
  const schedule = await prepareBatch(daily, 'reagendar hábitos: Alongamento fictício | 17h; bebi 275 ml');
  assert.equal((await executeBatch(p1, schedule)).applied, 2);
  assert.equal((await core.list('habitos')).find(row => row.nome === 'Alongamento fictício').periodo, 'tarde');
  assert.match((await executeBatch(p2, await prepareBatch({ ...daily, planner: p2 }, 'consultar hidratação'))).reads[0], /275 ml/);
  for (const command of ['criar checklist: Rotina fictícia', 'vincular checklist: Rotina fictícia | hábito | Alongamento fictício',
    'concluir checklist: Rotina fictícia | Alongamento fictício']) {
    await executeBatch(p1, await prepareBatch(daily, command));
  }
  assert.equal((await core.list('habitos_registros')).filter(row => row.status === 'concluido').length, 1);
  for (const command of ['adicionar checklist: Rotina fictícia | Garrafa | hoje', 'concluir checklist: Rotina fictícia | Garrafa',
    'arquivar checklist: Rotina fictícia | Garrafa', 'reativar checklist: Rotina fictícia | Garrafa']) {
    await executeBatch(p1, await prepareBatch(daily, command), true);
  }
  const previous = (await p1.list('checklistItems')).find(row => row.name === 'Garrafa');
  const pending = await prepareBatch(daily, 'reagendar checklist: Rotina fictícia | Garrafa | amanhã');
  await executeBatch(p2, await prepareBatch({ ...daily, planner: p2 }, 'reagendar checklist: Rotina fictícia | Garrafa | depois de amanhã'));
  await assert.rejects(executeBatch(p1, pending), /mudou/);
  assert.ok((await p1.list('checklistMarks')).some(row => row.item === previous.id && row.date === today && row.done));
  console.log('Reativação, histórico e conflito de prazo no checklist verificados.');
  await executeBatch(p1, await prepareBatch(daily, 'criar hábitos: Vitaminas; criar checklist: Manhã'));
  const vitamins = (await core.list('habitos')).find(row => row.nome === 'Vitaminas');
  await executeBatch(p1, await prepareBatch(daily, 'adicionar checklist: Manhã | Água; vincular checklist: Manhã | hábito | Vitaminas'));
  const staleChecklist = await prepareBatch(daily, 'Fiz todo o checklist da manhã.');
  const otherStore = createStore(second, owner);
  await otherStore.update('habitos', vitamins.id, { categoria: 'Fictícia' });
  await assert.rejects(executeBatch(p1, staleChecklist), /outro dispositivo|mudou/);
  const [morning] = (await p1.list('checklists')).filter(row => row.name === 'Manhã');
  const [water] = (await p1.list('checklistItems')).filter(row => row.list === morning.id && row.kind === 'manual');
  assert.equal((await p1.list('checklistMarks')).some(mark => mark.item === water.id), false);
  const finishedChecklist = await prepareBatch(daily, 'Fiz todo o checklist da manhã.');
  await executeBatch(p1, finishedChecklist);
  await p1.undoAurora(finishedChecklist.id);
  assert.equal((await core.list('habitos_registros')).find(row => row.habito_id === vitamins.id).status, 'nao_registrado');
  assert.equal((await p1.list('checklistMarks')).some(mark => mark.item === water.id), false);
  await executeBatch(p1, await prepareBatch(daily, 'Fiz todo o checklist da manhã.'));
  await executeBatch(p1, await prepareBatch(daily, 'Na verdade, ainda não tomei minhas vitaminas.'));
  assert.equal((await core.list('habitos_registros')).find(row => row.habito_id === vitamins.id).status, 'nao_concluido');
  console.log('Checklist misto verificou origem concorrente, reversão integral e correção de hábito.');
  await executeBatch(p1, await prepareBatch(daily, 'marcar série: Revisão semanal | amanhã às 14:00 | semanal | 3'));
  const series = (await core.list('agenda')).filter(row => row.titulo === 'Revisão semanal');
  assert.equal(series.length, 3);
  assert.equal(new Set(series.map(row => row.serie_id)).size, 1);
  const occurrence = series.sort((a, b) => a.serie_ocorrencia.localeCompare(b.serie_ocorrencia))[0];
  await executeBatch(p1, await prepareBatch(daily, 'renomear série: Revisão semanal | Encontro semanal'));
  assert.equal((await core.list('agenda')).filter(row => row.serie_id === occurrence.serie_id && row.titulo === 'Encontro semanal').length, 3);
  await executeBatch(p1, await prepareBatch(daily, 'arquivar compromisso: Encontro semanal | ocorrencia=' + occurrence.serie_ocorrencia), true);
  assert.equal((await core.list('agenda')).find(row => row.id === occurrence.id).arquivado, true);
  await executeBatch(p1, await prepareBatch(daily, 'reativar compromisso: Encontro semanal | ocorrencia=' + occurrence.serie_ocorrencia));
  const recoveredOccurrence = (await core.list('agenda')).find(row => row.id === occurrence.id);
  assert.equal(recoveredOccurrence.arquivado, false);
  assert.equal(recoveredOccurrence.serie_excecao, true);
  await executeBatch(p1, await prepareBatch(daily, 'reagendar série: Encontro semanal | 16:30'));
  const remaining = (await core.list('agenda')).filter(row => row.serie_id === occurrence.serie_id && !row.serie_excecao);
  assert.equal(remaining.length, 2);
  assert.ok(remaining.every(row => new Date(row.inicio).toISOString().includes('T19:30')));
  console.log('Agenda validou criação e edição em lote das ocorrências recorrentes.');
  const limitRemoved = await prepareBatch(daily, 'marcar série: Diário longo | amanhã às 08:00 | diária | 60');
  await executeBatch(p1, limitRemoved);
  const secondDaily = { ...daily, planner: p2, store: otherStore };
  await Promise.all([materializeAgenda(daily), materializeAgenda(secondDaily)]);
  const [longRule] = (await p2.list('agendaRules')).filter(row => row.name === 'Diário longo');
  const initialRows = (await core.list('agenda')).filter(row => row.serie_id === longRule.id);
  assert.equal(initialRows.length, 30);
  assert.equal(new Set(initialRows.map(row => row.serie_ocorrencia)).size, 30);
  await executeBatch(p1, await prepareBatch(daily, 'reagendar série: Diário longo | 09:20'));
  await materializeAgenda(secondDaily);
  const newRows = (await otherStore.list('agenda')).filter(row => row.serie_id === longRule.id);
  assert.deepEqual(new Set(newRows.map(row => row.id)), new Set(initialRows.map(row => row.id)));
  assert.ok(newRows.every(row => new Date(row.inicio).toISOString().includes('T12:20')));
  console.log('Agenda aberta materializou janela única sob concorrência e preservou identidades.');
  const migration = await prepareBatch(daily, 'alterar regra da série: Encontro semanal | semanal | sem fim | 1');
  await assert.rejects(executeBatch(p1, migration), /Confirme/);
  await executeBatch(p1, migration, true);
  await materializeAgenda(secondDaily);
  const migrated = (await otherStore.list('agenda')).filter(row => row.serie_id === occurrence.serie_id);
  assert.ok(migrated.some(row => row.id === occurrence.id && row.serie_excecao));
  assert.equal(new Set(migrated.map(row => row.serie_ocorrencia)).size, migrated.length);
  console.log('A adoção da série antiga preservou IDs, exceções e confirmação.');


  await executeBatch(p1, await prepareBatch(daily, 'programar hábito: Vitaminas | dias | seg, qua, sex'));
  const changedHabit = (await otherStore.list('habitos')).find(row => row.id === vitamins.id);
  assert.deepEqual(changedHabit.programacao.at(-1).days, [1,3,5]);
  assert.equal((await otherStore.list('habitos_registros')).find(row => row.habito_id === vitamins.id).status, 'nao_concluido');
  console.log('Programação do hábito foi sincronizada sem alterar marca anterior.');




  console.log('Lotes por conversa, replay, vínculo e atualização legada verificados.');

  console.log('Etapa descartável concluída: renovação e isolamento.');
  const image = new Blob([png], { type: 'image/png' });
  const attachment = await core.upload('fotos-conquistas', image);
  const photoWin = await core.add('conquistas', { titulo: 'Foto fictícia', foto_path: attachment });
  const note = await core.add('test_notes', { content: 'Linha fictícia recuperável' });
  const ctx = { planner: p1, store: core };
  const backupDocument = await p1.save('documentos',{name:'Documento fictício do backup integral',category:'Teste'});
  const backupPath = owner + '/' + backupDocument.id + '/' + crypto.randomUUID() + '.pdf';
  const pdf = new Blob(['%PDF-1.4\nTeste fictício'],{type:'application/pdf'});
  await core.restoreWorkspaceDocument(backupPath,pdf);
  await p1.save('documentos',{attachment:backupPath},backupDocument.id);
  const linkedMeasure = await p1.save('medidas',{name:'Vínculo fictício do backup integral',photo:'documentos:' + backupDocument.id});
  const full = await exportFull(ctx);
  const missing = structuredClone(full);
  delete missing.attachments['documentos-privados/' + backupPath];
  await assert.rejects(inspectFull(ctx,missing),/inválida/);

  const password = 'senha fictícia de restauração';
  const parts = new Map();
  const manifest = await exportFullSegments(ctx,password,(name,part) => parts.set(name,part));
  const readPart = name => parts.get(name);
  await assert.rejects(restoreFullSegments({planner:pB,store:coreB},manifest,password,readPart),/outra conta/);
  const sealed = await sealBackup(JSON.stringify(full), password);
  const fromFile = JSON.parse(await openBackup(sealed, password));
  await assert.rejects(inspectFull({ planner: pB, store: coreB }, fromFile), /outra conta/);
  delete fromFile.legacy.conquistas[0]?.arquivado;
  delete fromFile.legacy.agenda[0]?.arquivado;
  delete fromFile.legacy.agenda[0]?.serie_excecao;
  delete fromFile.legacy.habitos[0]?.programacao;
  const inspection = await inspectFull(ctx, fromFile);
  unlock(await first.from('test_notes').delete().eq('id', note.id));
  unlock(await first.storage.from('fotos-conquistas').remove([attachment]));
  const privileged = client(config.base,env.MVO_TEST_SERVICE_KEY);
  unlock(await privileged.storage.from('documentos-privados').remove([backupPath]));
  const backupState = unlock(await first.from('mvo_workspaces').select('records,revision').eq('user_id',owner).single());
  const records = {...backupState.records,
    documentos:backupState.records.documentos.filter(row => row.id !== backupDocument.id),
    medidas:backupState.records.medidas.filter(row => row.id !== linkedMeasure.id)};
  unlock(await first.rpc('mvo_commit_workspace',{owner_id:owner,expected_revision:backupState.revision,
    operation_id:crypto.randomUUID(),new_records:records}));
  assert.ok((await first.storage.from('documentos-privados').upload(backupPath,pdf,{upsert:false,contentType:'application/pdf'})).error,
    'Sem documento nem reserva, não se pode gravar');
  assert.ok((await stranger.rpc('mvo_reserve_attachment_restore',{object_path:backupPath})).error);
  const interrupted = { ...ctx, planner:{...p1,restoreFull:async () => { throw new Error('Interrupção fictícia após preparar anexos'); }} };
  await assert.rejects(restoreFullSegments(interrupted,manifest,password,readPart,parts.size),/Interrupção/);
  assert.ok(!(await p2.list('documentos')).some(row => row.id === backupDocument.id));
  await restoreFullSegments(ctx,manifest,password,readPart,parts.size);
  assert.equal((await p2.list('documentos')).find(row => row.id === backupDocument.id).attachment,backupPath);
  assert.equal((await p2.list('medidas')).find(row => row.id === linkedMeasure.id).photo,'documentos:' + backupDocument.id);
  assert.equal(await (await core.workspaceDocumentBlob(backupPath)).text(),await pdf.text());
  assert.ok((await stranger.storage.from('documentos-privados').download(backupPath)).error);
  console.log('Backup integral restaurou documento, PDF e vínculo após interrupção em conta isolada.');

  await restoreFullSegments(ctx,manifest,password,readPart,parts.size);
  await restoreFull(ctx, inspection);
  assert.equal((await core.list('test_notes')).filter(row => row.id === note.id).length, 1);
  const recovered = await fetch(await core.photo('fotos-conquistas', attachment));
  assert.ok(Buffer.from(await recovered.arrayBuffer()).equals(png), 'Foto recuperada sem alteração');
  assert.ok(!(await coreB.list('conquistas')).length, 'Backup permanece privado');

  const replacement = await otherStore.upload('fotos-conquistas', image);
  assert.notEqual(replacement, attachment);
  await otherStore.update('conquistas', photoWin.id, { foto_path: replacement });
  assert.equal((await core.list('conquistas')).find(row => row.id === photoWin.id).foto_path, replacement);
  await assert.rejects(coreB.photo('fotos-conquistas', replacement));
  await core.update('conquistas', photoWin.id, { foto_path: null });
  await otherStore.update('conquistas', photoWin.id, { arquivado: true });
  const preserved = (await core.list('conquistas')).find(row => row.id === photoWin.id);
  assert.equal(preserved.foto_path, null);
  assert.equal(preserved.arquivado, true);
  assert.equal(preserved.titulo, 'Foto fictícia');
  console.log('Etapa descartável concluída: restauração com foto.');
  const worker = monitorClient(env);
  const fictional = { endpoint: 'https://127.0.0.1:44003/device-test', keys: { auth: 'fake', p256dh: 'fake' } };
  await core.pushDevice(fictional, true);
  assert.equal(unlock(await stranger.from('mvo_push_devices').select('id')).length, 0);
  let delivered = 0;
  const cycle = await scheduledCycle(worker, new Date(), async () => { delivered++; return 'aceita'; });
  assert.equal(delivered, 1);
  const outbox = pushQueue(worker);
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  const recurring = await p1.save('reminders', { name: 'Entrega fictícia', date: tomorrow, time: '10:00', frequency: 'diaria' });
  const key = 'lembrete:' + recurring.id + ':' + tomorrow;
  await scheduledCycle(worker);
  const matching = async () => unlock(await worker.from('mvo_push_outbox').select('due_at,state').eq('user_id', owner).eq('window_key', key));
  const [delivery] = await matching();
  assert.equal(delivery.state, 'pendente');
  await p1.save('reminders', { time: '11:00' }, recurring.id);
  await scheduledCycle(worker);
  assert.equal((await matching()).length, 1);
  assert.equal(Date.parse((await matching())[0].due_at) - Date.parse(delivery.due_at), 3600000);
  await p1.save('reminders', { archived: true }, recurring.id);
  await scheduledCycle(worker);
  assert.equal((await matching())[0].state, 'cancelada');
  console.log('Fila sincronizou ocorrência de lembrete sem duplicar e cancelou após arquivamento.');

  await outbox.enqueue(owner, 'ficticia:cancelar', new Date());
  await outbox.revise(owner, 'ficticia:cancelar', null);
  await outbox.enqueue(owner, 'ficticia:reagendar', new Date());
  await outbox.revise(owner, 'ficticia:reagendar', new Date(Date.now() + 3600000));
  assert.equal((await outbox.drain(async () => 'aceita')).aceita, 0);
  console.log('Inscrição isolada, entrega simulada, cancelamento e reagendamento verificados.');
  const [settings] = await p1.list('experience');
  await p1.save('experience', { enabled: [...settings.enabled, 'habitos'] }, settings.id);
  await core.add('habitos', { nome: 'Leitura para fila', fase: 'manutencao' });
  const reminderContext = { ...ctx, today: tomorrow, zone: 'America/Sao_Paulo' };
  const chosen = async () => (await habitReminderModels(reminderContext)).find(model => model.habit.nome === 'Leitura para fila');
  await decideHabitReminder(reminderContext, await chosen(), 'custom', { mode: 'programados', time: '21:00' }, true);
  await scheduledCycle(worker);
  const habitKey = 'lembrete:' + (await chosen()).current.id + ':' + tomorrow;
  const state = async () => unlock(await worker.from('mvo_push_outbox').select('state').eq('user_id', owner).eq('window_key', habitKey))[0]?.state;
  assert.equal(await state(), 'pendente');
  await decideHabitReminder(reminderContext, await chosen(), 'custom', { mode: 'desligado', time: '21:00' }, true);
  await scheduledCycle(worker);
  assert.equal(await state(), 'cancelada');
  await decideHabitReminder(reminderContext, await chosen(), 'restore', {}, true);
  await scheduledCycle(worker);
  assert.equal(await state(), 'pendente');
  console.log('Preferência de lembrete aprovada, cancelada e restaurada na fila real descartável.');
  await executeBatch(p1, await prepareBatch(daily, 'criar lembrete: Aviso de série | amanhã | 15h'));
  await executeBatch(p1, await prepareBatch(daily, 'vincular lembrete: Aviso de série | série Diário longo'));
  const linkedReminder = (await p1.list('reminders')).find(row => row.name === 'Aviso de série');
  await scheduledCycle(worker);
  const matches = async () => unlock(await worker.from('mvo_push_outbox').select('window_key,state,due_at')
    .eq('user_id', owner).like('window_key', 'lembrete:' + linkedReminder.id + ':%'));
  const [queued] = await matches();
  assert.equal(queued.state, 'pendente');
  await executeBatch(p1, await prepareBatch(daily, 'cancelar série: Diário longo'), true);
  await scheduledCycle(worker);
  assert.ok((await matches()).every(row => row.state === 'cancelada'));
  console.log('A fila seguiu a projeção de uma série e cancelou a entrega sem abrir a Agenda.');
  const focus = { ...daily, enabledModules: [...daily.enabledModules, 'metas'] };
  const productivity = await prepareBatch(focus,
    'criar projeto: Feira fictícia | orçamento=100; criar meta: Fechamento fictício | cálculo=projetos | projetos=Feira fictícia; criar tarefa: Feira fictícia | Reservar sala | prazo=amanhã');
  assert.equal((await executeBatch(p1, productivity)).applied, 4);
  const [productivityTask] = (await p2.list('tasks')).filter(row => row.name === 'Reservar sala');
  await executeBatch(p2, await prepareBatch({ ...focus, planner: p2, store: otherStore }, 'concluir tarefa: Feira fictícia | Reservar sala'));
  assert.deepEqual((await core.list('agenda')).filter(row => row.id === productivityTask.id).map(row => row.status), ['concluido']);
  const result = await executeBatch(p1, await prepareBatch(focus, 'consultar meta: Fechamento fictício'));
  assert.match(result.reads[0], /calculado · 1 de 1 tarefas/);
  console.log('Metas, projetos, tarefas e Agenda gravados juntos, com progresso calculado na segunda sessão.');
  const proposal = await prepareBatch(focus, 'planejar meta: Fechamento fictício | projeto=Plano de revisão | etapas=Listar custos, Rever critérios');
  await assert.rejects(executeBatch(p1, proposal), /Confirme/);
  assert.ok(!(await p2.list('projects')).some(row => row.name === 'Plano de revisão'));
  await executeBatch(p1, proposal, true);
  assert.ok((await p2.list('projects')).some(row => row.name === 'Plano de revisão'));
  console.log('Rascunho de plano gravado em conjunto somente após aprovação.');
  await executeBatch(p1, await prepareBatch(focus, 'criar meta: Progresso fictício | alvo=50; progresso meta: Progresso fictício | valor=12'));
  const correction = await prepareBatch(focus, 'corrigir progresso da meta: Progresso fictício | data=' + today + ' | valor=10 | motivo=Contagem revisada');
  await executeBatch(p1, correction, true);
  const readable = await executeBatch(p2, await prepareBatch({ ...focus, planner: p2 }, 'consultar meta: Progresso fictício'));
  assert.match(readable.reads[0], /informado · 10 de 50/);
  console.log('Correção de progresso consultada em outra sessão com trilha preservada.');
  const priorDay = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  await executeBatch(p1, await prepareBatch(focus, 'criar tarefa: Feira fictícia | Revisar custos | prazo=' + priorDay + ' | custo=20'));
  const replan = await prepareBatch(focus, 'replanejar projeto: Feira fictícia | hora=18:00 | minutos=30');
  await assert.rejects(executeBatch(p1, replan), /Confirme/);
  assert.equal((await p2.list('tasks')).find(row => row.name === 'Revisar custos').deadline, priorDay);
  await executeBatch(p1, replan, true);
  const deadline = (await p2.list('tasks')).find(row => row.name === 'Revisar custos');
  assert.ok(deadline.deadline > today);
  assert.equal((await core.list('agenda')).filter(row => row.id === deadline.id).length, 1);
  console.log('Replanejamento preservou o prazo antes da confirmação e gravou uma só ocorrência.');
  const study = { ...focus, enabledModules: [...focus.enabledModules, 'estudos'] };
  await executeBatch(p1, await prepareBatch(study, 'criar curso: Curso de teste; criar disciplina: Curso de teste | Direito; criar assunto: Direito | Direito Penal'));
  await executeBatch(p1, await prepareBatch(study, 'Estudei duas horas de Direito Penal hoje; Fiz 20 questões e acertei 14.'));
  const studySecond = { ...study, planner: p2 };
  const scheduled = await prepareBatch(studySecond, 'programar revisões: Direito Penal | 1,3,7,15');
  await assert.rejects(executeBatch(p2, scheduled), /Confirme/);
  await executeBatch(p2, scheduled, true);
  assert.equal((await p1.list('reminders')).filter(row => row.studyTopic).length, 4);
  assert.ok((await p1.list('sessions')).some(row => row.minutes === 120 && row.correct === 14));
  console.log('Estudos e revisão espaçada validados em duas sessões.');
  const reading = { ...study, enabledModules: [...study.enabledModules, 'biblioteca'] };
  await executeBatch(p1, await prepareBatch(reading, 'cadastrar livro: Leitura fictícia; retomar livro: Leitura fictícia; Li dez páginas hoje.'));
  await executeBatch(p2, await prepareBatch({ ...reading, planner: p2 }, 'Estou em 35% do livro.'));
  await executeBatch(p1, await prepareBatch(reading, 'Terminei esse livro e dou cinco estrelas.'));
  const recordedBook = (await p2.list('books')).find(row => row.name === 'Leitura fictícia');
  assert.deepEqual([recordedBook.current, recordedBook.progressPercent, recordedBook.rating], [10, 35, 5]);
  assert.equal((await pB.list('books')).length, 0);
  console.log('Biblioteca preservou páginas, percentual, avaliação e isolamento.');
  const wins = { ...reading, enabledModules: [...reading.enabledModules, 'conquistas'] };
  await executeBatch(p1, await prepareBatch(wins, 'registrar conquista: Entrega fictícia | ' + priorDay + ' | Trabalho revisado'));
  await executeBatch(p2, await prepareBatch({ ...wins, planner: p2, store: otherStore }, 'vincular conquista: Entrega fictícia | Projeto | Feira fictícia'));
  const achievement = (await core.list('conquistas')).find(row => row.titulo === 'Entrega fictícia');
  assert.equal(achievement.vinculo_tipo, 'projects');
  const archiveWin = await prepareBatch(wins, 'arquivar conquista: Entrega fictícia');
  await assert.rejects(executeBatch(p1, archiveWin), /Confirme/);
  await executeBatch(p1, archiveWin, true);
  assert.equal((await otherStore.list('conquistas')).find(row => row.id === achievement.id).arquivado, true);
  assert.equal((await coreB.list('conquistas')).length, 0);
  console.log('Pote preservou conquista retroativa, vínculo, arquivamento e isolamento.');
  const career = { ...wins, enabledModules: [...wins.enabledModules, 'documentos'] };
  const document = await p1.save('documentos', { name: 'Declaração fictícia' });
  await executeBatch(p1, await prepareBatch(career, 'cadastrar carreira: Certificado | Curso de teste | Organização fictícia'));
  await executeBatch(p2, await prepareBatch({ ...career, planner: p2 }, 'vincular carreira: Curso de teste | Declaração fictícia'));
  assert.equal((await p1.list('careerRecords')).find(row => row.name === 'Curso de teste').document, document.id);
  assert.equal((await pB.list('careerRecords')).length, 0);
  console.log('Registro de carreira permaneceu associado ao documento privado da mesma conta.');










  assert.ok(cycle.completed > 0, 'Monitor processa sem navegador');
  assert.ok((await p2.list('auroraAlerts')).some(row => row.alerts?.some(message => /orçamento/.test(message))),
    'Alertas sincronizados com outra sessão');
  assert.equal((await scheduledCycle(worker)).completed, 0, 'Monitor não repete a janela');

  console.log('Etapa descartável concluída: monitor no servidor.');
  await verifyMobile(config, accounts[0], p2, otherStore, stranger);
  assert.ok(!(await pB.list('documentos')).some(row => row.name.startsWith('Foto física fictícia')));
  assert.ok(!(await pB.list('medidas')).some(row => row.name === 'Medida corporal móvel fictícia'));
  assert.ok(!(await pB.list('diario')).some(row => row.name === 'Diário móvel fictício'));

  const another = client(config.base, config.key);
  unlock(await another.auth.signInWithPassword(accounts[1]));
  const pB2 = make(another, createStore(another, ownerB));
  await verifyDailyWeek(pB, pB2, coreB, today, async () => { unlock(await another.auth.refreshSession()); });
  console.log('Semana fictícia passou em duas sessões com reconexão, correções e balanço diário.');
  const fixtureContext = {planner:p1,store:core,userId:owner,enabledModules:['agenda','habitos'],zone:'America/Sao_Paulo'};
  const example = await readFile(new URL('../fixtures/planejamento-2027-ficticio.json',import.meta.url),'utf8');
  const packagePlan = await preparePlanningImport(fixtureContext,example.replaceAll('2027','2028'));
  await assert.rejects(applyPlanningImport({...fixtureContext,userId:ownerB,planner:pB},packagePlan,true),/conta/);
  assert.equal(packagePlan.areas.length,13);
  assert.ok(packagePlan.projectedOccurrences > 1000);
  assert.equal(packagePlan.legacy.filter(row=>row.table === 'habitos').length,15);
  assert.equal(packagePlan.legacy.filter(row=>row.table === 'agenda').length,1);
  await applyPlanningImport(fixtureContext,packagePlan,true);
  assert.equal((await applyPlanningImport({...fixtureContext,planner:p2,store:otherStore},packagePlan,true)).duplicate,true);
  const projectImport = (await p2.list('projects')).find(row=>row.importPackage === 'homologacao-ficticia');
  assert.ok(projectImport);
  assert.ok(!(await pB.list('projects')).some(row=>row.id === projectImport.id));
  const importedEvent = (await otherStore.list('agenda')).find(row=>row.titulo === 'Revisão de importação fictícia');
  const importedHabit = (await otherStore.list('habitos')).find(row=>row.nome === 'Revisar catálogo fictício');
  assert.ok(importedEvent && importedHabit);
  assert.equal((await p2.list('tasks')).find(row=>row.name === 'Primeiro passo fictício do ano').id,importedEvent.id);
  assert.equal((await p2.list('goals')).find(row=>row.name === 'Meta fictícia de constância').habits[0],importedHabit.id);
  const annual = await prepareBatch({...fixtureContext,today:'2028-01-08'},'Resuma meu planejamento de 2028');
  assert.match(annual.reads.join(' '),/Prioridades centrais.*Janeiro/s);

  const waiting = (await core.list('habitos')).find(row=>row.nome === 'Hábito fictício após a prova');
  assert.equal(habitScheduled(waiting,'2028-03-01',fixtureContext.zone),false);
  assert.equal((await p2.list('agendaRules')).filter(row=>row.name === 'Série semanal fictícia do ano').length,1);
  assert.ok((await p2.list('rituais')).some(row=>row.kind === 'avaliacao-planejada' && row.goal));
  assert.ok(!(await core.list('agenda')).some(row=>row.titulo === 'Série semanal fictícia do ano'));
  await assert.rejects(otherStore.add('agenda',{titulo:'Conflito futuro de teste',inicio:'2028-07-10T12:10:00Z',fim:'2028-07-10T12:20:00Z'}),/horário/i);

  const confirmedContext = {...fixtureContext,today:'2028-03-01',enabledModules:['agenda','habitos','evolucao']};
  const goal = (await p2.list('goals')).find(row=>row.name === 'Meta fictícia de constância');
  const indicator = async () => goalProgress(goal,{logs:[],tasks:[],habits:await otherStore.list('habitos'),
    records:await otherStore.list('habitos_registros'),today:'2028-03-01'}).value;
  assert.equal(await indicator(),0);
  await core.record(importedHabit.id,'2028-01-15','concluido');
  assert.equal(await indicator(),1);
  const entry = await prepareBatch(confirmedContext,'Registrar resultado da avaliação: Avaliação fictícia do trimestre | hoje | 3 sessões');
  await assert.rejects(executeBatch(p1,entry),/Confirme/);
  await executeBatch(p1,entry,true);
  const consultation = await prepareBatch({...confirmedContext,planner:p2},'Consultar avaliações do planejamento: trimestre');
  assert.match(consultation.reads.join(' '),/3 sessões/);
  const annualSnapshot = JSON.stringify(await p1.exportBackup());
  await assert.rejects(pB.restoreBackup(annualSnapshot),/desta conta/);
  assert.equal((await p2.restoreBackup(annualSnapshot)).added,0);
  await p2.undoAurora(entry.id);
  await materializeAgenda({...confirmedContext,today:'2028-07-10'},{from:'2028-07-10',through:'2028-07-10'});
  const materialized = (await otherStore.list('agenda')).find(row=>row.titulo === 'Série semanal fictícia do ano');
  assert.ok(materialized);
  const activation = await prepareBatch(confirmedContext,'Confirmar acontecimento: Prova fictícia anual | hoje');
  await executeBatch(p1,activation,true);
  const released = (await otherStore.list('habitos')).find(row=>row.id === waiting.id);
  assert.equal(habitScheduled(released,'2028-03-01',fixtureContext.zone),true);
  await p2.undoAurora(activation.id);
  await p2.undoAurora(packagePlan.id);
  assert.ok(!(await p1.list('projects')).some(row=>row.id === projectImport.id));
  assert.equal((await core.list('agenda')).find(row=>row.id === importedEvent.id)?.arquivado,true);
  assert.equal((await core.list('habitos')).find(row=>row.id === importedHabit.id)?.ativo,false);
  assert.equal((await p1.list('agendaRules')).filter(row=>row.name === 'Série semanal fictícia do ano').length,0);
  assert.equal((await core.list('agenda')).find(row=>row.id === materialized.id)?.arquivado,true);
  console.log('Plano anual segmentado preservou vínculos, bloqueou repetição e reverteu compromissos, hábitos e séries na conta titular.');

  const raceCtx = {...fixtureContext,today:'2028-01-08'};
  const firstProposal = await prepareReviewActions(raceCtx,[{type:'agenda',name:'Reserva de teste concorrente',date:'2028-01-09',time:'17:00',minutes:30}],'semana · 2028-01-03');
  const racing = await Promise.allSettled([
    executeBatch(p1,firstProposal,true),
    otherStore.add('agenda',{titulo:'Inclusão direta concorrente fictícia',inicio:'2028-01-09T20:10:00Z',fim:'2028-01-09T20:45:00Z'}),
  ]);
  assert.equal(racing.filter(result=>result.status === 'fulfilled').length,1);
  assert.match(racing.find(result=>result.status === 'rejected').reason.message,/horário/i);
  console.log('Inclusões simultâneas por sessões distintas respeitaram a reserva confirmada na gravação.');
  const seriesRaceId = crypto.randomUUID();
  const ruleId = crypto.randomUUID();
  const seriesRace = Promise.allSettled([
    p1.commitAurora(seriesRaceId,[{kind:'agendaRules',id:ruleId,before:null,fields:{
      id:ruleId,name:'Série futura concorrente fictícia',frequency:'semanal',interval:1,weekdays:[],protected:true,
      start:'2028-02-18',validFrom:'2028-02-18',end:'2028-12-15',time:'17:30',zone:fixtureContext.zone,duration:1800000,
    }}]),
    otherStore.add('agenda',{titulo:'Inclusão direta contra série fictícia',inicio:'2028-02-18T20:40:00Z',fim:'2028-02-18T21:10:00Z'}),
  ]);
  const seriesRaceResults = await seriesRace;
  assert.equal(seriesRaceResults.filter(result=>result.status === 'fulfilled').length,1);
  assert.match(seriesRaceResults.find(result=>result.status === 'rejected').reason.message,/horário/i);
  if (seriesRaceResults[0].status === 'fulfilled') await p2.undoAurora(seriesRaceId);
  console.log('Inclusão direta e série ainda não materializada concorreram sob a mesma trava no servidor.');


  await verifyProductivityMonth(pB, pB2, coreB, createStore(another, ownerB));
  assert.ok(!(await p1.list('projects')).some(row => row.name === 'Portfólio mensal'));
  console.log('Mês fictício de produtividade passou em duas sessões isoladas.');
  const childA = await p1.save('dependentes',{name:'Espaço fictício A'});
  await p1.save('dependentes',{name:'Espaço fictício B'});
  const health = await p1.save('atendimentos',{name:'Consulta fictícia familiar',date:today});
  const familyDocument = await p1.save('documentos',{name:'Documento escolar fictício'});
  const familyHabit = await core.add('habitos',{nome:'Leitura familiar fictícia'});
  const familyCtx = {planner:p1,store:core,today,zone:'America/Sao_Paulo',enabledModules:['filhos','agenda','saude','documentos','habitos']};
  const aboard = await prepareBatch(familyCtx,'criar familia: Acompanhamento fictício | filho=Espaço fictício A | type=saude | data=hoje | frequência=nenhuma | situação=previsto | health=Consulta fictícia familiar | document=Documento escolar fictício | habit=Leitura familiar fictícia');
  await executeBatch(p1,aboard,true);
  const family = (await p2.list('familia')).find(row => row.name === 'Acompanhamento fictício');
  assert.equal(family.health,'atendimentos:' + health.id);
  assert.equal(family.document,'documentos:' + familyDocument.id);
  assert.equal(family.habit,'habitos:' + familyHabit.id);
  await syncLifeEvent(familyCtx,family,'Filhos');
  await p1.save('familia',{scheduled:true},family.id);
  await executeBatch(p1,await prepareBatch(familyCtx,'reagendar familia: Acompanhamento fictício | filho=Espaço fictício A | data=amanhã'),true);
  await executeBatch(p1,await prepareBatch(familyCtx,'arquivar familia: Acompanhamento fictício | filho=Espaço fictício A'),true);
  assert.equal((await otherStore.list('agenda')).find(row => row.id === family.id).status,'cancelado');
  assert.equal((await p2.list('familia')).find(row => row.id === family.id).status,'arquivado');
  assert.ok((await p2.list('auroraHistory')).some(row => row.target === family.id && row.action === 'family_record_edit'));
  assert.equal((await pB.list('dependentes')).length,0);
  await assert.rejects(pB.save('familia',{...family,child:'dependentes:' + childA.id},undefined,
    (row,list) => validateLifeRecord('familia',row,list)),/Vínculo não disponível/);
  await assert.rejects(prepareBatch({...familyCtx,enabledModules:[]},'consultar dependentes'),/desativado/);
  const school = await p1.save('familia',{name:'Escola semanal fictícia',child:'dependentes:' + childA.id,
    date:today,type:'escolar',recurring:'semanal',status:'previsto'});
  await syncLifeEvent(familyCtx,school,'Filhos');
  await p1.save('familia',{scheduled:true},school.id);
  const repeat = await prepareBatch(familyCtx,'repetir familia: Escola semanal fictícia | filho=Espaço fictício A');
  await executeBatch(p1,repeat,true);
  const schoolOccurrence = (await p2.list('familia')).find(row => row.origin === school.id);
  await executeBatch(p1,await prepareBatch(familyCtx,
    'concluir familia: Escola semanal fictícia | filho=Espaço fictício A | ocorrencia=' + schoolOccurrence.date),true);
  assert.equal((await otherStore.list('agenda')).find(row => row.id === schoolOccurrence.id).status,'concluido');
  assert.equal((await p2.list('familia')).find(row => row.id === school.id).status,'previsto');
  assert.equal((await otherStore.list('agenda')).filter(row => row.id === schoolOccurrence.id).length,1);
  console.log('Vínculos familiares verificados em duas sessões e uma conta sem dependentes.');
  const healthCtx = {...familyCtx,enabledModules:['saude']};
  const bowel = await prepareBatch(healthCtx,'Ontem consegui duas vezes, mas tive dificuldade.');
  await executeBatch(p1,bowel,true);
  const bowelRows = (await p2.list('intestino')).filter(row => row.state === 'dificuldade');
  assert.equal(bowelRows.length,2);
  assert.notEqual(bowelRows[0].id,bowelRows[1].id);
  assert.equal((await pB.list('intestino')).length,0);
  await executeBatch(p1,await prepareBatch(healthCtx,'Hoje não consegui evacuar.'),true);
  await executeBatch(p1,await prepareBatch(healthCtx,'Comi arroz e feijão às 12:30'),true);
  const food = (await p2.list('refeicoes')).find(row => row.food === 'arroz e feijão');
  assert.equal(food.time,'12:30');
  assert.equal((await pB.list('refeicoes')).length,0);
  const medicine = await p1.save('tratamentos',{name:'Medicamento fictício observado',type:'medicamento',date:today,
    instruction:'Orientação recebida fictícia'});
  await executeBatch(p1,await prepareBatch(healthCtx,'criar utilizacoes: Utilização fictícia | treatment=Medicamento fictício observado | data=hoje | time=08:00 | outcome=utilizado'),true);
  assert.ok((await p2.list('utilizacoes')).some(row => row.treatment === 'tratamentos:' + medicine.id));
  assert.equal((await p2.list('tratamentos')).find(row => row.id === medicine.id).instruction,'Orientação recebida fictícia');
  assert.equal((await pB.list('utilizacoes')).length,0);
  const changeUse = await prepareBatch(healthCtx,'editar utilizacoes: Utilização fictícia | outcome=omitido');
  await assert.rejects(executeBatch(p1,changeUse),/Confirme/);
  await executeBatch(p1,changeUse,true);
  const editedUse = (await p2.list('utilizacoes')).find(row => row.treatment === 'tratamentos:' + medicine.id);
  assert.equal(editedUse.outcome,'omitido');
  assert.ok((await p2.list('auroraHistory')).some(row => row.target === editedUse.id && row.previous?.outcome === 'utilizado'));

  const healthBackup = await p1.exportBackup();
  assert.equal(healthBackup.records.intestino.filter(row => row.state === 'ausencia').length,1);
  const healthCipher = await sealBackup(JSON.stringify(healthBackup),password);
  const healthPlain = await openBackup(healthCipher,password);
  assert.ok(await p2.inspectBackup(healthPlain));
  await assert.rejects(pB.inspectBackup(healthPlain),/desta conta/);
  console.log('Saúde Intestinal e correções de utilização preservadas no backup com isolamento de contas.');
  const careCtx = {...familyCtx,enabledModules:['beleza','casa']};
  await p1.save('cuidados',{name:'Lavagem alternada fictícia',type:'lavagem',date:today,intervalDays:2,status:'previsto'});
  const care = await executeBatch(p2,await prepareBatch({...careCtx,planner:p2},'Qual a etapa capilar de hoje?'));
  assert.match(care.reads.join(' '),/Lavagem alternada fictícia/);
  assert.equal((await pB.list('cuidados')).length,0);
  await p1.save('treinos',{name:'Treino fictício realizado',modality:'Artes marciais',date:today,status:'realizado'});
  await p1.save('treinos',{name:'Treino fictício cancelado',modality:'Academia',date:today,status:'cancelado'});
  const training = await executeBatch(p2,await prepareBatch({...familyCtx,planner:p2,enabledModules:['fitness']},
    'Como foram meus treinos nesta semana?'));
  assert.match(training.reads[0],/1 realizado.*1 cancelado/);
  const fitnessGoalCtx = {...familyCtx,enabledModules:['fitness','metas']};
  await executeBatch(p1,await prepareBatch(fitnessGoalCtx,'criar meta: Meta física fictícia | cálculo=treinos | alvo=3'));
  const goalRead = await executeBatch(p2,await prepareBatch({...fitnessGoalCtx,planner:p2},'consultar meta: Meta física fictícia'));
  assert.match(goalRead.reads[0],/1 de 3 dias de treino/);



  const checkup = await p1.save('atendimentos',{name:'Check-up fictício integrado',type:'checkup',specialty:'Clínica',
    date:today,time:'15:00',status:'previsto',scheduled:true});
  const checkupCtx = {...healthCtx,enabledModules:['saude','agenda']};
  await syncLifeEvent(checkupCtx,checkup,'Saúde');
  const originalEvent = (await core.list('agenda')).find(row => row.id === checkup.id);
  await core.update('agenda',checkup.id,{fim:new Date(Date.parse(originalEvent.inicio) + 30 * 60000).toISOString()});
  const rescheduleHealth = await prepareBatch(checkupCtx,'reagendar atendimentos: Check-up fictício integrado | data=amanhã');
  await executeBatch(p1,rescheduleHealth,true);
  const updatedEvent = (await otherStore.list('agenda')).find(row => row.id === checkup.id);
  assert.equal(Date.parse(updatedEvent.fim) - Date.parse(updatedEvent.inicio),30 * 60000);
  assert.notEqual(updatedEvent.inicio,originalEvent.inicio);
  await executeBatch(p1,await prepareBatch(checkupCtx,'concluir atendimentos: Check-up fictício integrado'),true);
  assert.equal((await otherStore.list('agenda')).find(row => row.id === checkup.id).status,'concluido');
  assert.equal((await p2.list('atendimentos')).find(row => row.id === checkup.id).status,'realizado');
  const houseHabit = await core.add('habitos',{nome:'Rotina doméstica fictícia',ativo:true});
  const housePurchase = await core.add('compras',{nome:'Reposição fictícia',comprado:true});
  const house = await p1.save('tarefasdomesticas',{name:'Arrumar cômodo fictício',date:today,status:'previsto',recurring:'diaria',
    habit:'habitos:' + houseHabit.id,restock:'compras:' + housePurchase.id,scheduled:true});
  const houseCtx = { planner:p1,store:core,today,zone:'America/Sao_Paulo',enabledModules:['casa','habitos','agenda','compras'] };
  await syncLifeEvent(houseCtx,house,'Organização da casa');
  const housePlan = await prepareBatch(houseCtx,'Concluir tarefa de casa: Arrumar cômodo fictício');
  await p2.save('tarefasdomesticas',{note:'Alteração em outra sessão'},house.id);
  await assert.rejects(executeBatch(p1,housePlan),/mudou/);
  assert.equal((await core.list('agenda')).find(row => row.id === house.id).status,'agendado');
  const completion = await prepareBatch(houseCtx,'Fiz a tarefa da casa Arrumar cômodo fictício.');
  await executeBatch(p1,completion);
  const houseSecond = createStore(second,owner);
  assert.equal((await p2.list('tarefasdomesticas')).find(row => row.id === house.id).status,'realizado');
  assert.equal((await houseSecond.list('agenda')).find(row => row.id === house.id).status,'concluido');
  assert.equal((await houseSecond.list('habitos_registros')).find(row => row.habito_id === houseHabit.id).status,'concluido');
  assert.equal((await houseSecond.list('compras')).filter(row => row.nome === 'Reposição fictícia' && !row.comprado).length,1);
  assert.equal((await executeBatch(p1,await prepareBatch(houseCtx,'Concluir tarefa de casa: Arrumar cômodo fictício'))).applied,0);
  assert.equal((await pB.list('tarefasdomesticas')).length,0);
  const housePending = (await houseSecond.list('compras')).find(row => row.nome === 'Reposição fictícia' && !row.comprado);
  await p2.undoAurora(completion.id);
  assert.equal((await p2.list('tarefasdomesticas')).find(row => row.id === house.id).status,'previsto');
  assert.equal((await houseSecond.list('agenda')).find(row => row.id === house.id).status,'agendado');
  assert.equal((await houseSecond.list('habitos_registros')).find(row => row.habito_id === houseHabit.id).status,'nao_registrado');
  assert.equal((await houseSecond.list('compras')).find(row => row.id === housePending.id).arquivado,true);
  assert.equal((await houseSecond.list('compras')).find(row => row.id === housePurchase.id).comprado,true);
  const redo = await prepareBatch(houseCtx,'Concluir tarefa de casa: Arrumar cômodo fictício');
  await executeBatch(p1,redo);
  const newPending = (await houseSecond.list('compras')).find(row => row.nome === 'Reposição fictícia' && !row.comprado && !row.arquivado);
  await houseSecond.update('compras',newPending.id,{observacao:'Alterado por outra sessão'});
  await assert.rejects(p1.undoAurora(redo.id),/alterações posteriores/i);
  await houseSecond.update('compras',newPending.id,{comprado:true});
  await assert.rejects(p1.undoAurora(redo.id),/atendida/);
  assert.equal((await p2.list('tarefasdomesticas')).find(row => row.id === house.id).status,'realizado');
  assert.equal((await houseSecond.list('agenda')).find(row => row.id === house.id).status,'concluido');
  console.log('Etapa descartável concluída: reversão doméstica preservou a compra original e abortou em conflito.');

  const forecastCtx = {...houseCtx,enabledModules:['beleza']};
  await p1.save('cuidados',{name:'Lavagem para previsão fictícia',date:today,recurring:'diaria',type:'lavagem',status:'realizado'});
  const forecast = await executeBatch(p2,await prepareBatch({...forecastCtx,planner:p2},'Qual a etapa capilar de amanhã?'));
  assert.ok(forecast.reads.some(line => line.includes('Lavagem para previsão fictícia (previsto)')));
  const offset = days => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0,10);
  const anchor = await p1.save('cuidados',{name:'Lavagem para adiamento fictício',date:today,recurring:'semanal',type:'lavagem',status:'realizado'});
  const delay = await prepareBatch(forecastCtx,'Adiar etapa capilar: Lavagem para adiamento fictício | ' + offset(7) + ' | ' + offset(8));
  await executeBatch(p1,delay,true);
  assert.deepEqual((await p2.list('cuidados')).filter(row => row.origin === anchor.id).map(row => [row.date,row.status]),
    [[offset(7),'cancelado'],[offset(8),'previsto']]);
  const revision = await prepareBatch(forecastCtx,'Replanejar etapa capilar: Lavagem para adiamento fictício | ' + offset(7) + ' | 3 dias');
  await assert.rejects(executeBatch(p1,revision),/Confirme/);
  await executeBatch(p1,revision,true);
  const adjusted = await p2.list('cuidados');
  assert.equal(adjusted.find(row => row.id === anchor.id).until,offset(7));
  assert.ok(adjusted.some(row => row.seriesRoot === anchor.id && row.date === offset(7) && row.intervalDays === 3));
  const procedure = await p1.save('cuidados',{name:'Procedimento fictício com Agenda',type:'procedimento',
    date:today,time:'11:30',recurring:'nenhuma',status:'previsto',scheduled:true});
  const product = await p1.save('produtos',{name:'Produto de teste para procedimento'});
  const editCare = {...forecastCtx,enabledModules:['beleza','agenda']};
  await syncLifeEvent(editCare,procedure,'Beleza e autocuidado');
  await executeBatch(p1,await prepareBatch(editCare,'editar cuidados: Procedimento fictício com Agenda | produto vinculado=Produto de teste para procedimento | horário opcional=12:30'),true);
  assert.equal((await p2.list('cuidados')).find(row => row.id === procedure.id).product,'produtos:' + product.id);
  assert.ok((await otherStore.list('agenda')).find(row => row.id === procedure.id).inicio.includes('15:30'));
  assert.ok((await p2.list('auroraHistory')).some(row => row.target === procedure.id && row.previousTime === '11:30'));
  const careHabit = await core.add('habitos',{nome:'Hábito fictício de autocuidado'});
  const linkedCare = await p1.save('cuidados',{name:'Série capilar fictícia vinculada',type:'nutricao',
    date:today,time:'13:00',status:'realizado',scheduled:true,recurring:'semanal',habit:'habitos:' + careHabit.id});
  const linkedCtx = {...forecastCtx,enabledModules:['beleza','agenda','habitos']};
  await syncLifeEvent(linkedCtx,linkedCare,'Beleza e autocuidado');
  const linkedRevision = await prepareBatch(linkedCtx,'Replanejar etapa capilar: Série capilar fictícia vinculada | ' + offset(1) + ' | 3 dias | produto=Produto de teste para procedimento');
  await executeBatch(p1,linkedRevision,true);
  const replacementCare = (await p2.list('cuidados')).find(row => row.seriesRoot === linkedCare.id);
  assert.equal((await otherStore.list('agenda')).filter(row => row.id === replacementCare.id).length,1);
  assert.equal(replacementCare.product,'produtos:' + product.id);
  const careChecklist = await p1.save('checklists',{name:'Checklist fictício de autocuidado'});
  await p1.save('checklistItems',{list:careChecklist.id,kind:'event',reference:replacementCare.id});
  await p1.save('checklistItems',{list:careChecklist.id,kind:'habit',reference:careHabit.id});
  const careBatch = await prepareBatch({...linkedCtx,today:offset(1),enabledModules:[...linkedCtx.enabledModules,'checklists']},
    'Concluir checklist: Checklist fictício de autocuidado');
  await executeBatch(p1,careBatch);
  assert.equal((await otherStore.list('agenda')).find(row => row.id === replacementCare.id).status,'concluido');
  assert.ok((await otherStore.list('habitos_registros')).some(row => row.habito_id === careHabit.id && row.status === 'concluido'));
  assert.equal((await p2.list('cuidados')).find(row => row.id === linkedCare.id).status,'realizado');
  const exception = await prepareBatch(linkedCtx,'Ajustar etapa capilar: Série capilar fictícia vinculada | ' + offset(4) + ' | lamelar');
  await executeBatch(p1,exception,true);
  const linkedException = (await p2.list('cuidados')).find(row => row.origin === linkedCare.id && row.type === 'lamelar');
  const moveException = await prepareBatch(linkedCtx,'Adiar etapa capilar: Capilar · lamelar | ' + offset(4) + ' | ' + offset(5));
  await executeBatch(p1,moveException,true);
  const movedCare = (await otherStore.list('agenda')).filter(row => row.id === linkedException.id);
  assert.equal(movedCare.length,1);
  assert.ok(movedCare[0].inicio.startsWith(offset(5)));






  await verifyLifeMonth(p1,p2,pB,core,otherStore);
  await verifyGroupFourMonth(p1,p2,pB,core,otherStore);
  await verifyAllGroupsMonth(p1,p2,pB,core,otherStore);
  const linkedDocument = await p1.save('documentos',{name:'Anexo segmentado fictício'});
  const photoLink = await p1.save('medidas',{name:'Medida fictícia vinculada',photo:'documentos:' + linkedDocument.id});
  const object = crypto.randomUUID();
  const pass = 'Senha de restauração fictícia 2027';
  const makeArchive = async bytes => {
    const parts = [];
    const manifest = await sealDocument(new Blob([bytes],{type:'image/png'}),pass,(index,cipher) => {parts[index] = cipher;},
      32,{owner,document:linkedDocument.id,object});
    return {manifest,parts};
  };
  const archive = await makeArchive(png);
  const restore = (ctx,holder,copy = archive,read = index => copy.parts[index]) =>
    restoreDocument(copy.manifest,pass,read,workspaceDocumentStage(ctx,holder));
  await assert.rejects(restore({store:coreB,planner:pB},ownerB),/não pertence/);
  const destination = {store:core,planner:p1};
  await assert.rejects(restore(destination,owner,archive,index => index === 2 ? undefined : archive.parts[index]),/ausente/);
  await assert.rejects(restore(destination,owner,archive,index => index === 2 ? archive.parts[1] : archive.parts[index]),/modificada/);
  assert.equal((await p2.list('documentos')).find(row => row.id === linkedDocument.id).attachment,undefined);
  await assert.rejects(restore({store:core,planner:{list:p1.list,commitAurora:async () => {
    throw new Error('Interrupção fictícia após envio');
  }}},owner),/Interrupção/);
  await restore(destination,owner);
  await restore(destination,owner);
  const restoredPath = (await p2.list('documentos')).find(row => row.id === linkedDocument.id).attachment;
  assert.equal(restoredPath,owner + '/' + linkedDocument.id + '/' + object + '.png');
  const altered = new Uint8Array(png);
  altered[altered.length - 1] ^= 1;
  await assert.rejects(restore(destination,owner,await makeArchive(altered)),/anexo diferente/);
  assert.deepEqual(new Uint8Array(await (await fetch(await core.workspaceDocumentUrl(restoredPath))).arrayBuffer()),new Uint8Array(png));
  const foreignAttachment = await stranger.storage.from('documentos-privados').download(restoredPath);
  assert.ok(foreignAttachment.error);
  assert.equal((await p2.list('medidas')).find(row => row.id === photoLink.id).photo,'documentos:' + linkedDocument.id);
  console.log('Acervo segmentado: titular, partes, retomada, repetição, isolamento e vínculo preservado.');
  const spiritualCtx = {...houseCtx,enabledModules:['espiritualidade','agenda']};
  const spiritual = await p1.save('espiritual',{name:'Compromisso espiritual fictício',date:'2027-07-31',time:'10:30',
    type:'compromisso',recurring:'mensal',status:'previsto',scheduled:true});
  await syncLifeEvent(spiritualCtx,spiritual,'Espiritualidade');
  await executeBatch(p1,await prepareBatch(spiritualCtx,'Repetir espiritual: Compromisso espiritual fictício'),true);
  const spiritualCopy = (await p2.list('espiritual')).find(row => row.origin === spiritual.id);
  assert.equal(spiritualCopy.date,'2027-08-31');
  await executeBatch(p1,await prepareBatch(spiritualCtx,
    'Reagendar espiritual: Compromisso espiritual fictício | ocorrencia=2027-08-31 | data=2027-09-02'),true);
  await executeBatch(p1,await prepareBatch(spiritualCtx,
    'Arquivar espiritual: Compromisso espiritual fictício | ocorrencia=2027-09-02'),true);
  assert.equal((await p2.list('espiritual')).find(row => row.id === spiritualCopy.id).status,'arquivado');
  assert.ok((await otherStore.list('agenda')).some(row => row.id === spiritualCopy.id && row.inicio.startsWith('2027-09-02') && row.status === 'cancelado'));
  assert.ok(!(await pB.list('espiritual')).some(row => row.id === spiritualCopy.id));
  const socialCtx = {...houseCtx,today:'2027-02-01',enabledModules:['social','agenda']};
  const birthday = await p1.save('social',{name:'Aniversário fictício de teste',date:'2020-02-29',
    type:'aniversario',time:'10:00',status:'previsto',scheduled:true});
  await syncLifeEvent(socialCtx,birthday,'Relacionamentos e vida social');
  assert.ok((await otherStore.list('agenda')).find(row => row.id === birthday.id).inicio.startsWith('2028-02-29'));
  await executeBatch(p1,await prepareBatch(socialCtx,'Reagendar social: Aniversário fictício de teste | data=2028-03-01'),true);
  assert.equal((await p2.list('social')).find(row => row.id === birthday.id).date,'2020-02-29');
  assert.ok((await otherStore.list('agenda')).find(row => row.id === birthday.id).inicio.startsWith('2028-03-01'));
  const travelCtx = {...houseCtx,enabledModules:['viagens','agenda','financeiro']};
  const trip = await p1.save('destinos',{name:'Viagem fictícia de integração',city:'Destino fictício',state:'reservado',budget:100});
  const travelExpense = await p1.save('movimentacoes',{name:'Despesa fictícia de reserva',date:today,type:'despesa',status:'realizado',value:40});
  const tripPlan = await p1.save('roteiros',{name:'Reserva fictícia de integração',trip:'destinos:' + trip.id,type:'reserva',
    date:today,time:'12:30',status:'previsto',scheduled:true,finance:'movimentacoes:' + travelExpense.id});
  await p1.save('roteiros',{name:'Roteiro fictício que cita a mesma reserva',trip:'destinos:' + trip.id,type:'roteiro',
    date:today,status:'previsto',finance:'movimentacoes:' + travelExpense.id});
  await syncLifeEvent(travelCtx,tripPlan,'Viagens e experiências');
  await executeBatch(p1,await prepareBatch(travelCtx,'Reagendar roteiros: Reserva fictícia de integração | data=amanhã'),true);
  assert.equal((await otherStore.list('agenda')).filter(row => row.id === tripPlan.id && row.inicio.startsWith(offset(1))).length,1);
  const travelRead = await executeBatch(p2,await prepareBatch({...travelCtx,planner:p2},'Consultar destinos: Viagem fictícia de integração'));
  assert.match(travelRead.reads.join(' '),/Despesas registradas.*40,00/);
  assert.ok(!(await pB.list('destinos')).some(row => row.id === trip.id));
  const wishCtx = {...houseCtx,enabledModules:['desejos','financeiro']};
  const wish = await p1.save('desejos',{name:'Desejo fictício de integração',state:'planejado',due:today,value:15});
  const command = 'Planejar compra de desejo: Desejo fictício de integração';
  const staleWish = await prepareBatch({...wishCtx,planner:p2},command);
  await executeBatch(p1,await prepareBatch(wishCtx,command),true);
  await assert.rejects(executeBatch(p2,staleWish,true),/mudou/);
  const forecasts = (await p2.list('movimentacoes')).filter(row => row.origin === wish.id);
  assert.equal(forecasts.length,1);
  assert.equal(forecasts[0].status,'previsto');
  const wishBuyCtx = {...wishCtx,enabledModules:[...wishCtx.enabledModules,'compras']};
  const shoppingLink = await prepareBatch(wishBuyCtx,'Adicionar desejo às compras: Desejo fictício de integração');
  await executeBatch(p1,shoppingLink);
  const linkedWish = (await p2.list('desejos')).find(row => row.id === wish.id);
  assert.ok((await otherStore.list('compras')).some(row => row.id === linkedWish.shoppingId && !row.comprado));
  await assert.rejects(prepareBatch(wishBuyCtx,'Adicionar desejo às compras: Desejo fictício de integração'),/já tem/);
  await executeBatch(p1,await prepareBatch(wishBuyCtx,'Concluir compras: Desejo fictício de integração'));
  assert.equal((await p2.list('desejos')).find(row => row.id === wish.id).state,'adquirido');
  assert.equal((await p2.list('movimentacoes')).find(row => row.id === forecasts[0].id).status,'previsto');

  const privateCtx = {...houseCtx,enabledModules:['documentos']};
  const privateDoc = await p1.save('documentos',{name:'Anexo privado fictício de arquivo',image:'data:image/png;base64,' + png.toString('base64')});
  const localArea = await p1.save('customAreas',{name:'Área fictícia para arquivamento'});
  const localItem = await p1.save('customEntries',{name:'Item privado fictício',area:localArea.id});
  await executeBatch(p1,await prepareBatch(privateCtx,'Arquivar documentos: Anexo privado fictício de arquivo'),true);
  await executeBatch(p1,await prepareBatch(privateCtx,'Arquivar área Área fictícia para arquivamento: Item privado fictício'),true);
  assert.equal((await p2.list('documentos')).find(row => row.id === privateDoc.id).image,privateDoc.image);
  assert.equal((await p2.list('customEntries')).find(row => row.id === localItem.id).archived,true);
  assert.ok(!(await pB.list('documentos')).some(row => row.id === privateDoc.id));
  assert.ok(!(await pB.list('customEntries')).some(row => row.id === localItem.id));





  const plannedDay = '2027-12-25';
  const setupId = crypto.randomUUID();
  await p1.commitAurora(crypto.randomUUID(),[{
    kind:'rituais',id:setupId,identity:{kind:'rotina-adaptavel'},before:null,
    fields:{id:setupId,kind:'rotina-adaptavel',settings:{defaults:{feriado:'minima'},activities:{},holidays:[plannedDay]}},
  }]);
  await p1.saveDay(plannedDay,{adaptableRoutine:{version:'minima',excluded:[]}});
  await p2.saveDay(plannedDay,{weeklyReflection:{reflection:'Reflexão fictícia de integração',next:'Descansar'}});
  const merged = (await p1.list('rituais')).find(row => row.date === plannedDay);
  assert.equal(merged.adaptableRoutine.version,'minima');
  assert.equal(merged.weeklyReflection.next,'Descansar');
  assert.ok(!(await pB.list('rituais')).some(row => row.id === setupId || row.id === merged.id));
  const ritualSnapshot = JSON.stringify(await p1.exportBackup());
  assert.equal((await p2.restoreBackup(ritualSnapshot)).added,0);
  console.log('Versão da rotina e reflexão persistem em duas sessões, com isolamento e restauração idempotente.');
  const origin = await p1.save('projects',{name:'Projeto fictício para celebrar',state:'concluido',completedDay:today});
  const celebrationCtx = {planner:p1,store:core,today,zone:'America/Sao_Paulo',enabledModules:['projetos','conquistas']};
  const celebration = await prepareBatch(celebrationCtx,'Celebrar projeto: Projeto fictício para celebrar');
  assert.equal(celebration.requiresConfirmation,true);
  assert.equal((await core.list('conquistas')).some(row => row.vinculo_id === origin.id),false);
  await executeBatch(p1,celebration,true);
  assert.equal((await otherStore.list('conquistas')).filter(row => row.vinculo_id === origin.id && row.vinculo_tipo === 'projects').length,1);
  const replayCelebration = await prepareBatch(celebrationCtx,'Celebrar projeto: Projeto fictício para celebrar');
  assert.equal(replayCelebration.legacy.length,0);


  console.log('Persistência, sessões, backup com foto, monitor sem app e prévia autenticada verificados.');
}

async function verifyMobile(config, account, otherDevice, otherStore, stranger) {
  const { MVO_TEST_SERVICE_KEY: ignored, ...previewEnv } = process.env;
  const directory = await mkdtemp(join(tmpdir(),'mvo-homologacao-'));
  const bundle = join(directory,'bundle');
  const cert = join(directory,'test.crt');
  const key = join(directory,'test.key');
  await buildHomologation({out:bundle,url:'/backend',key:config.key,version:'teste-1',loopback:true});
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'});
  const child = spawn(process.execPath, [fileURLToPath(new URL('../preview.mjs', import.meta.url))], {
    env: { ...previewEnv, PORT: '0', MVO_PREVIEW_SUPABASE_ORIGIN: config.base, MVO_PREVIEW_PUBLIC_KEY: config.key, MVO_DISPOSABLE: 'yes',
      MVO_PREVIEW_STATIC_DIR:bundle,MVO_PREVIEW_TLS_CERT:cert,MVO_PREVIEW_TLS_KEY:key },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let browser;
  try {
    const port = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Servidor mobile não iniciou.')), 5000);
      child.on('exit', () => { clearTimeout(timeout); reject(new Error('Servidor mobile encerrou.')); });
      child.stdout.on('data', bytes => {
        const match = String(bytes).match(/porta (\d+)/);
        if (match) { clearTimeout(timeout); resolve(match[1]); }
      });
    });
    const publicKey = new X509Certificate(await readFile(cert)).publicKey.export({type:'spki',format:'der'});
    const pin = createHash('sha256').update(publicKey).digest('base64');
    browser = await chromium.launch({ args: ['--no-sandbox', '--ignore-certificate-errors-spki-list=' + pin] });
    const browserContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await browserContext.newPage();
    const origin = 'https://127.0.0.1:' + port;
    await verifyTestAccess(browser,origin,config,process.env.MVO_TEST_SERVICE_KEY);
    await page.goto(origin + '/#agenda');
    assert.ok(await page.evaluate(() => isSecureContext));
    const packageManifest = await (await page.request.get(origin + '/manifest.webmanifest',{ignoreHTTPSErrors:true})).json();
    assert.deepEqual([packageManifest.start_url,packageManifest.scope,packageManifest.display],['/','/','standalone']);
    for (const icon of packageManifest.icons) {
      const embedded = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(icon.src);
      assert.ok(embedded || icon.src.startsWith('/'));
      const response = await page.request.get(origin + (embedded ? '/apple-touch-icon.png' : icon.src),{ignoreHTTPSErrors:true});
      assert.equal(response.status(),200);
      const bytes = await response.body();
      if (embedded) assert.deepEqual(bytes,Buffer.from(embedded[1],'base64'));
      assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],icon.sizes.split('x').map(Number));
    }
    assert.equal((await page.request.get(origin + '/src/deployment.js',{ignoreHTTPSErrors:true})).status(),404);
    await page.getByRole('link',{name:'Começar minha jornada',exact:true}).click();
    await page.getByLabel('E-mail').fill(account.email);
    await page.getByLabel('Senha').fill(account.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await openArea(page,'inicio');
    await page.getByRole('heading', { name: /Bo[ma] (dia|tarde|noite), Perfil fictício!/ }).waitFor({ timeout: 10000 });
    const ready = await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active),
      undefined,{timeout:10000});
    await ready.dispose();
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    assert.equal(scope,origin + '/');
    const [settings] = await otherDevice.list('experience');
    await otherDevice.save('experience', { nickname: 'Perfil sincronizado', enabled:[...new Set([...settings.enabled,'filhos','fitness','documentos','pessoal','compras','desejos','beleza','checklists','habitos'])] }, settings.id);
    await accountAction(page,'Atualizar dados');
    await page.getByText('Dados sincronizados.', { exact: true }).waitFor();
    await page.getByRole('heading', { name: /Bo[ma] (dia|tarde|noite), Perfil sincronizado!/ }).waitFor({ timeout: 10000 });
    const navigation = await page.locator('nav').evaluate(node => ({height:node.clientHeight,viewport:innerHeight,
      overflow:document.documentElement.scrollWidth > innerWidth}));
    assert.ok(navigation.height <= navigation.viewport * .28);
    assert.equal(navigation.overflow,false);

    await page.reload();
    await page.getByRole('heading', { name: /Bo[ma] (dia|tarde|noite), Perfil sincronizado!/ }).waitFor({ timeout: 10000 });
    const wishDay = dayInZone(new Date());
    const mobileBuy = {planner:otherDevice,store:otherStore,today:wishDay,zone:'America/Sao_Paulo',enabledModules:['compras','desejos','financeiro']};
    const mobileWish = await otherDevice.save('desejos',{name:'Compra móvel fictícia vinculada',state:'planejado',due:wishDay,value:24});
    const untouched = await otherDevice.save('desejos',{name:'Desejo móvel independente',state:'adquirido'});
    await executeBatch(otherDevice,await prepareBatch(mobileBuy,'Planejar compra de desejo: ' + mobileWish.name),true);
    await executeBatch(otherDevice,await prepareBatch(mobileBuy,'Adicionar desejo às compras: ' + mobileWish.name));
    await executeBatch(otherDevice,await prepareBatch(mobileBuy,'Concluir compras: ' + mobileWish.name));
    await otherDevice.save('desejos',{note:'Alteração posterior fictícia'},mobileWish.id);
    await openArea(page,'compras');
    await page.getByRole('checkbox',{name:mobileWish.name,exact:true}).uncheck();
    await page.getByText('Lista atualizada.',{exact:true}).waitFor();
    const reversed = (await otherDevice.list('desejos')).find(row => row.id === mobileWish.id);
    assert.equal(reversed.state,'planejado');
    assert.equal(reversed.note,'Alteração posterior fictícia');
    assert.equal((await otherDevice.list('desejos')).find(row => row.id === untouched.id).state,'adquirido');
    const [forecast] = (await otherDevice.list('movimentacoes')).filter(row => row.origin === mobileWish.id);
    assert.deepEqual([forecast.status,forecast.value],['previsto',24]);
    assert.ok((await otherDevice.list('auroraHistory')).some(row => row.target === mobileWish.id && row.action === 'wish_purchase_reversed'));

    const mobileChild = await otherDevice.save('dependentes',{name:'Espaço móvel fictício',relation:'Dependente'});
    await openArea(page,'filhos');
    const familyForm = page.getByRole('heading',{name:'Rotina, escola e desenvolvimento',exact:true}).locator('..').locator(':scope > details');
    await familyForm.getByText('Novo registro',{exact:true}).click();
    const kinds = await familyForm.locator('select[name=type] option').evaluateAll(options => options.map(option => option.value));
    for (const value of ['escolar','extra','saude','vitamina','despesa','previdencia','conexao']) assert.ok(kinds.includes(value));
    await familyForm.getByLabel('Título',{exact:true}).fill('Atividade móvel fictícia');
    await familyForm.locator('select[name=child]').selectOption('dependentes:' + mobileChild.id);
    await familyForm.locator('select[name=type]').selectOption('extra');
    await familyForm.locator('input[name=date]').fill(dayInZone(new Date()));
    await familyForm.locator('select[name=recurring]').selectOption('semanal');
    await familyForm.getByRole('button',{name:'Adicionar registro',exact:true}).click();
    const familyEntry = page.getByRole('heading',{name:'Atividade móvel fictícia',exact:true}).locator('..');
    await familyEntry.getByText('Editar registro',{exact:true}).click();
    await familyEntry.locator('select[name=status]').selectOption('realizado');
    await familyEntry.getByRole('button',{name:'Salvar registro',exact:true}).click();
    await familyEntry.locator('.life-context').filter({hasText:/\bRealizado\b/}).waitFor();
    const mobileFamily = (await otherDevice.list('familia')).find(row => row.name === 'Atividade móvel fictícia');
    assert.deepEqual([mobileFamily.child,mobileFamily.type,mobileFamily.recurring,mobileFamily.status],
      ['dependentes:' + mobileChild.id,'extra','semanal','realizado']);
    const secondMobileChild = await otherDevice.save('dependentes',{name:'Outro espaço móvel fictício',relation:'Dependente'});
    const todayMobile = dayInZone(new Date());
    const schoolDoc = await otherDevice.save('documentos',{name:'Arquivo escolar móvel fictício',date:todayMobile});
    const medical = await otherDevice.save('atendimentos',{name:'Consulta familiar móvel fictícia',type:'consulta',date:todayMobile,
      specialty:'Clínica',status:'previsto'});
    const vitamin = await otherDevice.save('tratamentos',{name:'Vitamina móvel fictícia',type:'suplemento',date:todayMobile,
      instruction:'Transcrição fictícia',recurring:'nenhuma'});
    const plannedExpense = await otherDevice.save('movimentacoes',{name:'Despesa escolar móvel fictícia',date:todayMobile,
      type:'despesa',value:12,scope:'pessoal',status:'previsto'});
    const reserve = await otherDevice.save('reservas',{name:'Reserva familiar móvel fictícia',type:'reserva',scope:'pessoal'});
    await accountAction(page,'Atualizar dados');
    await page.getByText('Dados sincronizados.',{exact:true}).waitFor();
    const cases = [
      ['escolar','document','documentos:' + schoolDoc.id],
      ['saude','health','atendimentos:' + medical.id],
      ['vitamina','health','tratamentos:' + vitamin.id],
      ['despesa','finance','movimentacoes:' + plannedExpense.id],
      ['previdencia','finance','reservas:' + reserve.id],
      ['desenvolvimento'], ['tarefa'], ['conexao'],
    ];
    for (const [type,field,reference] of cases) {
      await familyForm.getByText('Novo registro',{exact:true}).click();
      const name = 'Família móvel fictícia · ' + type;
      await familyForm.getByLabel('Título',{exact:true}).fill(name);
      await familyForm.locator('select[name=child]').selectOption('dependentes:' + secondMobileChild.id);
      await familyForm.locator('select[name=type]').selectOption(type);
      await familyForm.locator('input[name=date]').fill(todayMobile);
      if (field) await familyForm.locator('select[name=' + field + ']').selectOption(reference);
      await familyForm.getByRole('button',{name:'Adicionar registro',exact:true}).click();
      await page.getByRole('heading',{name,exact:true}).waitFor();
      const savedFamily = (await otherDevice.list('familia')).find(row => row.name === name);
      assert.deepEqual([savedFamily.type,savedFamily.child],[type,'dependentes:' + secondMobileChild.id]);
      if (field) assert.equal(savedFamily[field],reference);
    }
    const mobileSchool = page.getByRole('heading',{name:'Família móvel fictícia · escolar',exact:true}).locator('..');
    await mobileSchool.getByText('Editar registro',{exact:true}).click();
    await mobileSchool.locator('select[name=recurring]').selectOption('semanal');
    await mobileSchool.getByRole('button',{name:'Salvar registro',exact:true}).click();
    await mobileSchool.getByText('Frequência · Semanal',{exact:true}).waitFor();
    await mobileSchool.getByRole('button',{name:'Criar próxima ocorrência',exact:true}).click();
    await page.getByRole('heading',{name:'Família móvel fictícia · escolar',exact:true}).nth(1).waitFor();
    const schoolRows = (await otherDevice.list('familia')).filter(row => row.name === 'Família móvel fictícia · escolar');
    assert.equal(schoolRows.length,2);
    assert.ok(schoolRows.every(row => row.document === 'documentos:' + schoolDoc.id));
    console.log('Interface móvel registrou modalidades familiares em espaços distintos e preservou as referências.');


    const privateEntry = await otherDevice.save('diario',{name:'Diário móvel fictício',date:todayMobile,type:'diario',
      mood:'bom',note:'Texto fictício de teste'});
    await openArea(page,'pessoal');
    const diaryEntry = page.getByRole('heading',{name:privateEntry.name,exact:true}).locator('..');
    await diaryEntry.getByText('Arquivar entrada',{exact:true}).click();
    await diaryEntry.getByRole('button',{name:'Confirmar arquivo',exact:true}).click();
    await diaryEntry.getByText('Entrada arquivada',{exact:true}).waitFor();
    assert.equal((await otherDevice.list('diario')).find(row => row.id === privateEntry.id).archived,true);
    await diaryEntry.getByText('Reativar entrada',{exact:true}).click();
    await diaryEntry.getByRole('button',{name:'Confirmar reativação',exact:true}).click();
    await diaryEntry.getByText('Entrada arquivada',{exact:true}).waitFor({state:'detached'});
    assert.equal((await otherDevice.list('diario')).find(row => row.id === privateEntry.id).note,'Texto fictício de teste');

    const checklistDay = dayInZone(new Date());
    const ritualHabit = await otherStore.add('habitos',{nome:'Hábito fictício de cuidado integrado',periodo:'noite',ativo:true});
    const ritualCare = await otherDevice.save('cuidados',{name:'Cuidado fictício no checklist',type:'skincare_noite',
      date:checklistDay,time:'19:30',status:'previsto',habit:'habitos:' + ritualHabit.id});
    await openArea(page,'checklists');
    const ritual = page.getByRole('checkbox',{name:'Cuidado fictício no checklist · Autocuidado',exact:true});
    await ritual.waitFor();
    assert.equal(await page.getByRole('checkbox',{name:ritualHabit.nome,exact:true}).count(),0);
    await ritual.check();
    await page.getByText('Autocuidado e vínculos atualizados.',{exact:true}).waitFor();
    assert.equal((await otherDevice.list('cuidados')).find(row => row.id === ritualCare.id).status,'realizado');
    assert.equal((await otherStore.list('habitos_registros')).filter(row => row.habito_id === ritualHabit.id &&
      row.data === checklistDay && row.status === 'concluido').length,1);

    await openArea(page,'documentos');
    const photoNames = ['Foto física fictícia inicial','Foto física fictícia substituta'];
    const photoCard = page.getByRole('heading',{name:'Documentos privados',exact:true}).locator('..');
    for (const name of photoNames) {
      const docForm = photoCard.locator(':scope > details');
      await docForm.getByText('Novo registro',{exact:true}).click();
      await docForm.getByLabel('Título',{exact:true}).fill(name);
      await docForm.locator('input[name=privateFile]').setInputFiles({name:'imagem-ficticia.png',mimeType:'image/png',buffer:png});
      await docForm.getByRole('button',{name:'Adicionar registro',exact:true}).click();
      await photoCard.getByRole('heading',{name,exact:true}).waitFor();
    }
    const originals = (await otherDevice.list('documentos')).filter(row => photoNames.includes(row.name));
    const source = originals.find(row => row.name === photoNames[1]);
    const editing = photoCard.getByRole('heading',{name:source.name,exact:true}).locator('..');
    await editing.getByText('Editar registro',{exact:true}).click();
    await editing.locator('input[name=privateFile]').setInputFiles({name:'substituta-ficticia.png',mimeType:'image/png',buffer:png});
    await editing.getByRole('button',{name:'Salvar registro',exact:true}).click();
    await editing.locator('input[name=privateFile]').waitFor({state:'hidden'});
    await page.getByText('Documento privado salvo.',{exact:true}).waitFor();
    const priorFile = await otherStore.workspaceDocumentBlob(source.attachment);
    assert.deepEqual(Buffer.from(await priorFile.arrayBuffer()),png);
    const photos = (await otherDevice.list('documentos')).filter(row => photoNames.includes(row.name));
    assert.notEqual(photos.find(row => row.id === source.id).attachment,source.attachment);
    for (const photo of photos) {
      assert.equal(photo.attachment.split('/')[1],photo.id);
      assert.deepEqual(Buffer.from(await (await otherStore.workspaceDocumentBlob(photo.attachment)).arrayBuffer()),png);
      assert.ok((await stranger.storage.from('documentos-privados').download(photo.attachment)).error);
    }
    await openArea(page,'fitness');
    const measures = page.getByRole('heading',{name:'Medidas e bioimpedância',exact:true}).locator('..');
    const measuresForm = measures.locator(':scope > details');
    await measuresForm.getByText('Novo registro',{exact:true}).click();
    await measuresForm.getByLabel('Título',{exact:true}).fill('Medida corporal móvel fictícia');
    await measuresForm.locator('input[name=weight]').fill('61');
    await measuresForm.locator('input[name=fat]').fill('23');
    await measuresForm.locator('select[name=photo]').selectOption('documentos:' + photos.find(row => row.name === photoNames[0]).id);
    await measuresForm.getByRole('button',{name:'Adicionar registro',exact:true}).click();
    const measured = measures.getByRole('heading',{name:'Medida corporal móvel fictícia',exact:true}).locator('..');
    const photoImage = measured.getByRole('img',{name:'Foto vinculada a Medida corporal móvel fictícia'});
    await photoImage.waitFor();
    await page.waitForFunction(() => [...document.images].some(image => image.alt === "Foto vinculada a Medida corporal móvel fictícia" && image.complete && image.naturalWidth > 0));
    for (const reference of ['documentos:' + photos.find(row => row.name === photoNames[1]).id,'']) {
      await measured.getByText('Editar registro',{exact:true}).click();
      await measured.locator('select[name=photo]').selectOption(reference);
      await measured.getByRole('button',{name:'Salvar registro',exact:true}).click();
      if (reference) await measured.getByText('Foto de evolução · ' + photoNames[1],{exact:true}).waitFor();
      else await photoImage.waitFor({state:'detached'});
    }
    const body = (await otherDevice.list('medidas')).find(row => row.name === 'Medida corporal móvel fictícia');
    assert.deepEqual([body.weight,body.fat,body.photo],[61,23,'']);
    const photoBackup = await otherDevice.exportBackup();
    const owner = await otherStore.verifySession();
    const memory = new Map();
    const restored = createPlanner({getItem:key => memory.get(key),setItem:(key,value) => memory.set(key,value)},async () => owner,null);
    const testPassword = 'Senha fictícia de foto corporal 2027';
    await restored.restoreBackup(await openBackup(await sealBackup(JSON.stringify(photoBackup),testPassword),testPassword));
    for (const photo of photos) assert.equal((await restored.list('documentos')).find(row => row.id === photo.id).attachment,photo.attachment);
    assert.equal((await restored.list('medidas')).find(row => row.id === body.id).photo,'');
    console.log('Fotos fictícias de evolução: upload móvel, visualização, substituição, desvinculação e restauração cifrada.');

    await openArea(page,'agenda');
    const create = page.getByRole('heading', { name: 'Novo compromisso' }).locator('..');
    await page.getByRole('button',{name:'Adicionar à agenda'}).click();
    await create.getByLabel('Título', { exact: true }).fill('Série pela interface');
    const recurrence = create.locator('select[name=recorrencia]');
    assert.equal(await recurrence.getAttribute('aria-label'), 'Repetição');
    await recurrence.selectOption('diaria');
    await create.getByLabel('Número de ocorrências').fill('2');
    await create.getByRole('button', { name: 'Adicionar compromisso' }).click();
    await page.getByText('Compromisso salvo.', { exact: true }).waitFor({ timeout: 10000 });
    const eventsList = page.getByRole('heading', { name: 'Compromissos', exact: true }).locator('..');
    await eventsList.getByRole('button', { name: 'Todos os compromissos' }).click();
    assert.equal(await eventsList.getByRole('heading', { name: 'Série pela interface', exact: true }).count(), 2);
    await openArea(page,'aurora-config');
    await page.getByRole('heading', { name: 'Lembretes dos hábitos', exact: true }).waitFor({ timeout: 10000 });
    const habit = page.getByRole('heading', { name: 'Leitura para fila', exact: true }).locator('..');
    await habit.locator('select[name=mode]').selectOption('desligado');
    await habit.getByRole('checkbox', { name: 'Confirmo esta escolha' }).first().check();
    await habit.getByRole('button', { name: 'Personalizar lembrete', exact: true }).click();
    await page.getByText('Escolha sobre lembrete salva.', { exact: true }).waitFor({ timeout: 10000 });

    await openArea(page,'inicio');
    await page.getByRole('heading', { name: /Bo[ma] (dia|tarde|noite), Perfil sincronizado!/ }).waitFor({ timeout: 10000 });
    await openArea(page,'metas');
    const goal = page.getByRole('heading', { name: 'Progresso fictício', exact: true }).locator('..');
    await goal.getByText(/Original · substituído/).waitFor({ timeout: 10000 });
    await goal.getByRole('button', { name: 'Filtrar histórico', exact: true }).click();
    await goal.getByText(/Correção/).first().waitFor({ timeout: 10000 });
    await goal.getByText('Corrigir lançamento',{exact:true}).click();
    await goal.getByLabel('Valor corrigido',{exact:true}).fill('11');
    await goal.getByLabel('Motivo da correção',{exact:true}).fill('Correção na tela fictícia');
    const goalRow = (await otherDevice.list('goals')).find(row => row.name === 'Progresso fictício');
    const progressRows = (await otherDevice.list('progress')).filter(row => row.goal === goalRow.id);
    const currentProgress = progressRows.find(row => !progressRows.some(item => item.correctionOf === row.id));
    await otherDevice.commitAurora(crypto.randomUUID(),[goalCorrection(goalRow,currentProgress,'9','Segunda sessão fictícia')]);
    await goal.getByRole('button',{name:'Confirmar correção de progresso',exact:true}).click();
    await page.getByText('O lançamento já foi corrigido em outra sessão.',{exact:true}).waitFor();
    const cover = await otherDevice.save('documentos',{name:'Capa privada fictícia do mural'});
    const coverPath = await otherStore.verifySession() + '/' + cover.id + '/' + crypto.randomUUID() + '.png';
    await otherStore.restoreWorkspaceDocument(coverPath,new Blob([png],{type:'image/png'}));
    await otherDevice.save('documentos',{attachment:coverPath},cover.id);
    await page.reload();
    await goal.getByText('Editar meta',{exact:true}).click();
    await goal.getByLabel('Mostrar no mural dos sonhos').check();
    await goal.getByLabel('Foto privada do mural').selectOption(cover.id);
    await goal.getByRole('button',{name:'Salvar meta',exact:true}).click();
    const tile = page.locator('.dream-tile').filter({hasText:'Progresso fictício'});
    await tile.locator('img[src]').waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.dream-tile img')].some(image => image.complete && image.naturalWidth > 0));
    assert.equal((await otherDevice.list('goals')).find(row => row.id === goalRow.id).dreamPhoto,cover.id);
    await goal.getByText('Editar meta',{exact:true}).click();
    await goal.getByLabel('Foto privada do mural').selectOption('');
    await goal.getByRole('button',{name:'Salvar meta',exact:true}).click();
    await tile.locator('img').waitFor({state:'detached'});
    assert.equal((await otherDevice.list('documentos')).find(row => row.id === cover.id).attachment,coverPath);
    console.log('Mural confirmou foto do acervo privado e remoção do vínculo sem apagar o anexo.');
    await openArea(page,'estudos');
    await page.getByRole('heading', { name: 'Formação e carreira', exact: true }).waitFor({ timeout: 10000 });
    const weekCard = page.getByRole('heading',{name:'Plano semanal de estudos',exact:true}).locator('..');
    const days = weekCard.getByRole('checkbox',{name:'Segunda',exact:true});
    const starts = weekCard.getByLabel('Início da disponibilidade',{exact:true});
    const ends = weekCard.getByLabel('Fim da disponibilidade',{exact:true});
    for (const [start,end] of [['08:00','09:00'],['18:00','20:00']]) {
      await days.check();
      await starts.fill(start);
      await ends.fill(end);
      await weekCard.getByRole('button',{name:'Salvar disponibilidade',exact:true}).click();
      await weekCard.getByRole('button',{name:'Remover seg às ' + start,exact:true}).waitFor();
    }
    await weekCard.getByRole('button',{name:'Remover seg às 08:00',exact:true}).click();
    await weekCard.getByRole('button',{name:'Remover seg às 08:00',exact:true}).waitFor({state:'detached'});
    await weekCard.getByRole('button',{name:'Remover seg às 18:00',exact:true}).waitFor();
    const careerSection = page.getByRole('heading',{name:'Formação e carreira',exact:true}).locator('..');
    const careerForm = careerSection.locator(':scope > details > form');
    for (const [careerType,careerName] of [['entrevista','Entrevista móvel fictícia'],
      ['retorno','Retorno móvel fictício'],['oportunidade','Compromisso móvel fictício']]) {
      await careerSection.getByText('Adicionar registro de carreira',{exact:true}).click();
      await careerForm.getByLabel('Título de carreira',{exact:true}).fill(careerName);
      await careerForm.locator('select[name=type]').selectOption(careerType);
      const deadline = dayInZone(new Date(Date.now() + 2 * 86400000),'America/Sao_Paulo');
      await careerForm.getByLabel('Prazo de carreira',{exact:true}).fill(deadline);
      await careerForm.getByRole('button',{name:'Cadastrar registro de carreira',exact:true}).click();
      const careerEntry = page.getByRole('heading',{name:careerName,exact:true}).locator('..');
      const careerFilters = careerSection.getByRole('group',{name:'Filtrar trajetória profissional',exact:true});
      await careerFilters.getByRole('button',{name:'Formação',exact:true}).click();
      await careerEntry.waitFor({state:'hidden'});
      await careerFilters.getByRole('button',{name:'Oportunidades',exact:true}).click();
      await careerEntry.waitFor();

      await careerEntry.getByText('Lembrete do prazo',{exact:true}).click();
      await careerEntry.getByLabel('Horário do lembrete de carreira',{exact:true}).fill('13:00');
      await careerEntry.getByRole('button',{name:'Salvar lembrete de carreira',exact:true}).click();
      await page.getByText('Lembrete de carreira salvo.',{exact:true}).waitFor();
      await careerEntry.getByText('Agendar acompanhamento',{exact:true}).click();
      await careerEntry.getByLabel('Data do compromisso',{exact:true}).fill(deadline);
      await careerEntry.getByLabel('Horário de carreira',{exact:true}).fill('15:00');
      await careerEntry.getByRole('button',{name:'Confirmar compromisso de carreira',exact:true}).click();
      await page.getByText('Compromisso de carreira salvo.',{exact:true}).waitFor();
      const careerRecord = (await otherDevice.list('careerRecords')).find(row => row.name === careerName);
      const eventId = careerRecord.agendaId;
      const initial = (await otherStore.list('agenda')).find(row => row.id === eventId);
      await otherStore.update('agenda',eventId,{fim:new Date(Date.parse(initial.inicio) + 1800000).toISOString()});
      await careerEntry.getByText('Agendar acompanhamento',{exact:true}).click();
      await careerEntry.getByLabel('Horário de carreira',{exact:true}).fill('16:20');
      await careerEntry.getByRole('button',{name:'Confirmar compromisso de carreira',exact:true}).click();
      await careerEntry.getByText(/Agenda.*16:20/).waitFor();
      const moved = (await otherStore.list('agenda')).find(row => row.id === eventId);
      assert.equal(Date.parse(moved.inicio) - Date.parse(initial.inicio),4800000);
      assert.equal(Date.parse(moved.fim) - Date.parse(moved.inicio),1800000);
      await careerEntry.getByText('Cancelar acompanhamento',{exact:true}).click();
      await careerEntry.getByRole('button',{name:'Confirmar cancelamento de carreira',exact:true}).click();
      await careerEntry.getByText(/Agenda.*Cancelado/).waitFor();
      assert.equal((await otherStore.list('agenda')).find(row => row.id === eventId).status,'cancelado');
      assert.equal((await otherDevice.list('careerRecords')).find(row => row.id === careerRecord.id).agendaId,eventId);
      assert.equal((await otherDevice.list('reminders')).find(row => row.source === 'career:' + careerRecord.id).archived,false);
      await careerEntry.getByText('Editar carreira',{exact:true}).click();
      await careerEntry.locator('select[name=state]').selectOption('arquivado');
      await careerEntry.getByRole('button',{name:'Salvar carreira',exact:true}).click();
      await careerEntry.locator(':scope > p').filter({hasText:'Arquivado'}).waitFor();
    }
    await openArea(page,'conquistas');
    await page.getByText('Escolher período',{exact:true}).click();
    await page.getByRole('button', { name: 'Filtrar conquistas', exact: true }).click();
    await page.getByRole('heading', { name: 'Conquistas arquivadas', exact: true }).waitFor({ timeout: 10000 });
    const mobileWin = 'Conquista mobile fictícia';
    await page.getByText('Registrar conquista',{exact:true}).click();
    await page.getByLabel('Título', { exact:true }).fill(mobileWin);
    await page.getByRole('heading', {name:'Nova conquista',exact:true}).locator('..').getByLabel('Foto').setInputFiles({name:'ficticia.png',mimeType:'image/png',buffer:png});
    await page.getByRole('button', {name:'Guardar conquista',exact:true}).click();
    const mobilePhoto = page.getByRole('img', {name:'Foto da conquista ' + mobileWin,exact:true});
    await mobilePhoto.waitFor();
    await page.waitForFunction(name => [...document.images].some(image => image.alt === name && image.naturalWidth > 0), 'Foto da conquista ' + mobileWin);
    const mobileEntry = page.getByRole('heading', {name:mobileWin,exact:true}).locator('..');
    await mobileEntry.getByText('Editar conquista', {exact:true}).click();
    await mobileEntry.getByLabel('Remover foto atual').check();
    await mobileEntry.getByRole('button',{name:'Salvar conquista',exact:true}).click();
    await mobilePhoto.waitFor({state:'detached'});
    await mobileEntry.waitFor();
    await openArea(page,'financeiro');
    const bankCard = page.getByRole('heading',{name:'Contas bancárias e posição de caixa',exact:true}).locator('..');
    const bankForm = bankCard.locator(':scope > details');
    await bankForm.getByText('Novo registro',{exact:true}).click();
    await bankForm.getByLabel('Título',{exact:true}).fill('Conta móvel fictícia');
    await bankForm.getByLabel('Valor (R$)',{exact:true}).fill('120');
    const baseDay = dayInZone(new Date(Date.now() - 86400000));
    await bankForm.locator('input[name=date]').fill(baseDay);
    await bankForm.getByRole('button',{name:'Adicionar registro',exact:true}).click();
    await bankCard.getByRole('heading',{name:'Conta móvel fictícia',exact:true}).waitFor();
    assert.equal((await otherDevice.list('saldos')).find(row => row.name === 'Conta móvel fictícia').value,120);
    const statement = page.getByRole('heading',{name:'Conciliação de extratos',exact:true}).locator('..');
    await statement.getByText('Importar um extrato',{exact:true}).click();
    await statement.locator('select[name=bank]').selectOption({label:'Conta móvel fictícia'});
    await statement.locator('input[name=file]').setInputFiles({name:'extrato-ficticio.csv',mimeType:'text/csv',
      buffer:Buffer.from('data;descricao;valor;id\n2027-02-10;Linha móvel fictícia;-10,50;movel-001')});
    await statement.getByRole('button',{name:'Importar e conferir',exact:true}).click();
    await statement.getByRole('heading',{name:'Linha móvel fictícia',exact:true}).waitFor();
    assert.ok((await otherDevice.list('extratos')).some(row => row.externalId === 'movel-001'));
    const budgets = page.getByRole('heading',{name:'Orçamentos por categoria',exact:true}).locator('..');
    const budgetForm = budgets.locator(':scope > details');
    await budgetForm.getByText('Novo registro',{exact:true}).click();
    await budgetForm.getByLabel('Título',{exact:true}).fill('Orçamento móvel fictício');
    await budgetForm.getByLabel('Categoria do orçamento',{exact:true}).fill('Material fictício');
    await budgetForm.getByLabel('Competência do orçamento',{exact:true}).fill(dayInZone(new Date()).slice(0,7));
    await budgetForm.getByLabel('Valor (R$)',{exact:true}).fill('90');
    await budgetForm.getByRole('button',{name:'Adicionar registro',exact:true}).click();
    await budgets.getByRole('heading',{name:'Orçamento móvel fictício',exact:true}).waitFor();
    assert.equal((await otherDevice.list('orcamentos')).find(row => row.name === 'Orçamento móvel fictício').value,90);
    await page.getByRole('button',{name:'Registrar despesa',exact:true}).click();
    const quickExpense = page.getByRole('heading',{name:'Receitas e despesas',exact:true}).locator('..');
    assert.equal(await quickExpense.locator(':scope > details select[name=type]').inputValue(),'despesa');
    assert.equal(await quickExpense.locator(':scope > details input[name=name]').evaluate(input => input === document.activeElement),true);
    await quickExpense.locator(':scope > details > summary').click();
    await page.locator('.cash-value').filter({hasText:/120,00/}).waitFor();
    await page.getByRole('button',{name:'Ocultar valores do painel',exact:true}).click();
    await page.locator('.cash-value').filter({hasText:/120,00/}).waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Mostrar valores do painel',exact:true}).click();
    await page.locator('.cash-value').filter({hasText:/120,00/}).waitFor();

    const secondBank = await otherDevice.save('saldos',{name:'Conta móvel destino',scope:'pessoal',date:baseDay,value:30});
    const recurring = await otherDevice.save('contas',{name:'Assinatura móvel fictícia',scope:'pessoal',due:baseDay,
      value:10,type:'assinatura',recurring:'mensal',status:'previsto'});
    await accountAction(page,'Atualizar dados');
    await page.getByText('Dados sincronizados.',{exact:true}).waitFor();
    const transferCard = page.getByRole('heading',{name:'Transferências entre contas',exact:true}).locator('..');
    const transferForm = transferCard.locator(':scope > details');
    await transferForm.getByText('Novo registro',{exact:true}).click();
    await transferForm.getByLabel('Título',{exact:true}).fill('Transferência móvel fictícia');
    await transferForm.locator('select[name=fromBank]').selectOption({label:'Conta móvel fictícia'});
    await transferForm.locator('select[name=toBank]').selectOption('saldos:' + secondBank.id);
    await transferForm.locator('select[name=status]').selectOption('realizado');
    await transferForm.locator('input[name=value]').fill('10');
    await transferForm.getByRole('button',{name:'Adicionar registro',exact:true}).click();
    const transferEntry = transferCard.getByRole('heading',{name:'Transferência móvel fictícia',exact:true}).locator('..');
    await transferEntry.getByText('Editar registro',{exact:true}).click();
    await transferEntry.locator('input[name=value]').fill('15');
    await transferEntry.getByRole('button',{name:'Salvar registro',exact:true}).click();
    await page.getByText('Registro salvo.',{exact:true}).waitFor();
    await transferEntry.locator(':scope > p').filter({hasText:/15,00/}).waitFor();
    await page.getByText('Ver saldos por conta',{exact:true}).click();
    await page.getByText(/Conta móvel destino · .*45,00/).waitFor();
    const transferRow = (await otherDevice.list('transferencias')).find(row => row.name === 'Transferência móvel fictícia');
    assert.equal(transferRow.value,15);
    assert.ok((await otherDevice.list('auroraHistory')).some(row => row.target === transferRow.id && row.previousValue === 10));
    const adjustment = page.getByRole('heading',{name:'Alterações programadas de contas',exact:true}).locator('..').locator(':scope > details');
    await adjustment.getByText('Novo registro',{exact:true}).click();
    await adjustment.getByLabel('Título',{exact:true}).fill('Pausa móvel fictícia');
    await adjustment.locator('select[name=bill]').selectOption('contas:' + recurring.id);
    await adjustment.locator('select[name=action]').selectOption('pausar');
    await adjustment.getByRole('button',{name:'Adicionar registro',exact:true}).click();
    await page.getByRole('heading',{name:'Pausa móvel fictícia',exact:true}).waitFor();
    assert.ok((await otherDevice.list('ajustescontas')).some(row => row.name === 'Pausa móvel fictícia' && row.action === 'pausar'));
    await openArea(page,'aurora');
    await page.getByText('Mais opções',{exact:true}).click();
    const offline = page.getByRole('heading',{name:'Fila de comandos offline',exact:true}).locator('..');
    const unlockOffline = async password => {
      await offline.getByLabel('Senha da fila neste aparelho').fill(password);
      await offline.getByLabel('Este é meu dispositivo pessoal').check();
      await offline.getByRole('button',{name:'Desbloquear fila',exact:true}).click();
    };
    const queuePassword = 'Senha fictícia local 2027';
    await unlockOffline(queuePassword);
    await offline.getByLabel('Comando para revisar depois').fill('ideia: Rascunho offline fictício');
    await offline.getByRole('button',{name:'Guardar na fila criptografada',exact:true}).click();
    await offline.getByText('ideia: Rascunho offline fictício',{exact:true}).waitFor();
    assert.ok(!(await page.evaluate(() => Object.values(localStorage).join(' '))).includes('Rascunho offline fictício'));
    await offline.getByRole('button',{name:'Bloquear fila neste aparelho',exact:true}).click();
    await unlockOffline('Senha fictícia incorreta');
    await page.getByText('A senha está incorreta ou a cópia foi alterada.',{exact:true}).waitFor();
    assert.equal(await offline.getByText('ideia: Rascunho offline fictício',{exact:true}).count(),0);
    await unlockOffline(queuePassword);
    await offline.getByRole('button',{name:'Revisar para sincronizar',exact:true}).click();
    await offline.getByRole('button',{name:'Confirmar envio',exact:true}).click();
    await offline.getByText('1 alteração(ões) sincronizada(s).',{exact:true}).waitFor();
    assert.equal((await otherDevice.list('projects')).filter(row => row.name === 'Rascunho offline fictício').length,1);
    await offline.getByLabel('Comando para revisar depois').fill('ideia: Confirmação fictícia perdida');
    await offline.getByRole('button',{name:'Guardar na fila criptografada',exact:true}).click();
    await offline.getByRole('button',{name:'Revisar para sincronizar',exact:true}).click();
    const rpc = '**/rest/v1/rpc/mvo_commit_workspace';
    let commitsObserved = 0;
    await page.route(rpc,async route => {
      const response = await route.fetch({ignoreHTTPSErrors:true});
      if (response.ok()) commitsObserved++;
      await route.fulfill({status:503,json:{code:'TEST_RESPONSE_LOST',message:'Resposta de teste perdida'}});
    });
    try {
      await offline.getByRole('button',{name:'Confirmar envio',exact:true}).click();
      await offline.getByText('Comando já sincronizado.',{exact:true}).waitFor();
    } finally {
      await page.unroute(rpc);
    }
    assert.equal(commitsObserved,1);
    assert.equal((await otherDevice.list('projects')).filter(row => row.name === 'Confirmação fictícia perdida').length,1);
    await offline.getByLabel('Comando para revisar depois').fill('Editar diario: Diário móvel fictício | note=Revisão pendente fictícia');
    await offline.getByRole('button',{name:'Guardar na fila criptografada',exact:true}).click();
    await offline.getByRole('button',{name:'Revisar para sincronizar',exact:true}).click();
    await offline.getByRole('button',{name:'Confirmar envio',exact:true}).waitFor();
    await otherDevice.save('diario',{note:'Revisão concorrente fictícia'},privateEntry.id);
    await offline.getByRole('button',{name:'Confirmar envio',exact:true}).click();
    await page.getByText(/Um registro mudou desde o planejamento/).waitFor();
    assert.equal((await otherDevice.list('diario')).find(row => row.id === privateEntry.id).note,'Revisão concorrente fictícia');
    await offline.getByRole('button',{name:'Bloquear fila neste aparelho',exact:true}).click();
    await unlockOffline(queuePassword);
    await offline.getByText('Editar diario: Diário móvel fictício | note=Revisão pendente fictícia',{exact:true}).waitFor();
    await offline.getByRole('button',{name:'Descartar rascunho',exact:true}).click();
    console.log('Fila móvel: conflito preservou o rascunho e a perda de resposta não repetiu a gravação.');
    await offline.getByLabel('Senha já usada na fila').fill(queuePassword);
    await offline.getByLabel(/Guardar tarefas e nomes de hábitos/).check();
    await offline.getByRole('button',{name:'Preparar abertura offline'}).click();
    await offline.getByText('Cópia offline preparada para este aparelho.',{exact:true}).waitFor();

    await openArea(page,'backup');
    const segmented = page.getByRole('heading',{name:'Inspecionar anexo segmentado',exact:true}).locator('..');
    const password = 'Senha fictícia de anexo segmentado';
    const exportCard = page.getByRole('heading',{name:'Criar cópia segmentada',exact:true}).locator('..');
    await exportCard.getByLabel('Anexo para cifrar').setInputFiles({name:'ficticio.bin',mimeType:'application/octet-stream',buffer:Buffer.from('Teste fictício')});
    await exportCard.getByLabel('Senha da cópia segmentada').fill(password);
    await exportCard.getByRole('button',{name:'Preparar cópia segmentada'}).click();
    await exportCard.getByText(/prontos para baixar/).waitFor();
    const downloadFile = async name => {
      const [download] = await Promise.all([page.waitForEvent('download'),
        exportCard.getByRole('button',{name:'Baixar ' + name,exact:true}).click()]);
      assert.equal(download.suggestedFilename(),name);
      return {name,mimeType:'application/json',buffer:await readFile(await download.path())};
    };
    const manifest = await downloadFile('manifesto.json');
    const files = [await downloadFile('parte-000.json'),await downloadFile('parte-001.json')];
    await segmented.getByLabel('Manifesto segmentado').setInputFiles(manifest);
    await segmented.getByLabel('Partes cifradas').setInputFiles(files.slice(0,1));
    await segmented.getByLabel('Senha do anexo segmentado').fill(password);
    await segmented.getByRole('button',{name:'Inspecionar partes'}).click();
    await page.getByText('Parte ausente ou modificada.',{exact:true}).waitFor();
    await segmented.getByLabel('Partes cifradas').setInputFiles([...files].reverse());
    await segmented.getByLabel('Senha do anexo segmentado').fill(password);
    await segmented.getByRole('button',{name:'Inspecionar partes'}).click();
    await segmented.getByText(/Inspeção concluída/).waitFor();
    console.log('Interface móvel autenticou manifesto e partes sem gravar anexos na conta.');
    const savedDocument = await otherDevice.save('documentos',{name:'Anexo móvel fictício já salvo'});
    const savedPath = await otherStore.verifySession() + '/' + savedDocument.id + '/' + crypto.randomUUID() + '.png';
    await otherStore.restoreWorkspaceDocument(savedPath,new Blob([png],{type:'image/png'}));
    await otherDevice.save('documentos',{attachment:savedPath},savedDocument.id);
    await page.reload();
    await exportCard.getByLabel('Documento de destino').selectOption(savedDocument.id);
    await exportCard.getByLabel('Senha da cópia segmentada').fill(password);
    await exportCard.getByRole('button',{name:'Preparar cópia segmentada'}).click();
    await exportCard.getByText(/prontos para baixar/).waitFor();
    await segmented.getByLabel('Manifesto segmentado').setInputFiles(await downloadFile('manifesto.json'));
    await segmented.getByLabel('Partes cifradas').setInputFiles([await downloadFile('parte-000.json'),await downloadFile('parte-001.json')]);
    await segmented.getByLabel('Senha do anexo segmentado').fill(password);
    await segmented.getByLabel('Restaurar no documento vinculado após conferir todas as partes').check();
    await segmented.getByRole('button',{name:'Inspecionar partes'}).click();
    await segmented.getByText(/Anexo restaurado no documento/).waitFor();
    assert.equal((await otherDevice.list('documentos')).find(row => row.id === savedDocument.id).attachment,savedPath);
    console.log('Backup móvel autenticado: anexo do acervo exportado e restaurado no vínculo original.');


    await openArea(page,'inicio');
    await page.getByRole('heading', { name: /Bo[ma] (dia|tarde|noite), Perfil sincronizado!/ }).waitFor({ timeout: 10000 });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const resources = await page.evaluate(async () => {
      const cache = await caches.open('mvo-shell-offline-teste-1');
      return (await cache.keys()).map(request => new URL(request.url).pathname);
    });
    assert.deepEqual(resources.sort(),['/public/fonts/playfairdisplay.woff2','/public/fonts/plusjakartasans.woff2','/offline.html','/src/errors.js','/src/styles.css','/src/planner/encrypted-backup.js',
      '/src/planner/encrypted-queue.js','/src/planner/offline-screen.js','/src/planner/offline-vault.js'].sort());
    await page.context().setOffline(true);
    await page.reload();
    await page.getByRole('heading', { name: 'Você está sem conexão' }).waitFor({ timeout: 10000 });
    assert.equal(await page.getByText('Perfil sincronizado').count(), 0);
    await page.getByLabel('Senha da cópia offline').fill(queuePassword);
    await page.getByRole('button',{name:'Desbloquear cópia offline'}).click();
    await page.getByText(/Cópia desbloqueada/).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-palette'),'oceano');
    await page.getByText(/Hidratação \(ml\) · /).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    await page.getByLabel('Comando para revisar').fill('ideia: Rascunho após abertura offline fictícia');
    await page.getByRole('button',{name:'Guardar rascunho'}).click();
    await page.getByText(/Rascunho cifrado/).waitFor();
    assert.ok(!(await page.evaluate(() => Object.values(localStorage).join(' '))).includes('Rascunho após abertura offline fictícia'));

    await page.context().setOffline(false);
    await page.reload();
    await page.getByRole('heading', { name: /Bo[ma] (dia|tarde|noite), Perfil sincronizado!/ }).waitFor({ timeout: 10000 });
    await openArea(page,'aurora');
    await page.getByText('Mais opções',{exact:true}).click();
    await unlockOffline(queuePassword);
    await offline.getByRole('button',{name:'Revisar para sincronizar',exact:true}).click();
    await offline.getByRole('button',{name:'Confirmar envio',exact:true}).click();
    await offline.getByText('1 alteração(ões) sincronizada(s).',{exact:true}).waitFor();
    assert.equal((await otherDevice.list('projects')).filter(row => row.name === 'Rascunho após abertura offline fictícia').length,1);
    await accountAction(page,'Sair');
    await page.getByLabel('E-mail').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('mvo-offline-vault-v1')),null);
    console.log('Abertura offline: cópia cifrada, rascunho, sincronização e revogação local na saída.');
    const workerPath = join(bundle,'mvo-sw.js');
    await writeFile(workerPath,(await readFile(workerPath,'utf8')).replace('mvo-shell-offline-teste-1','mvo-shell-offline-teste-2'));
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
    await page.close();
    const reopened = await browserContext.newPage();
    await reopened.goto(origin);
    await reopened.waitForFunction(async () => (await caches.keys()).includes('mvo-shell-offline-teste-2') &&
      !(await caches.keys()).includes('mvo-shell-offline-teste-1'));
    await reopened.getByRole('link',{name:'Começar minha jornada',exact:true}).waitFor();
    console.log('Pacote HTTPS: manifesto, ícones, login, retomada de sessão e troca de versão do cache conferidos.');


  } finally {
    if (browser) await browser.close();
    child.kill();
    await rm(directory,{recursive:true,force:true});
  }
}
