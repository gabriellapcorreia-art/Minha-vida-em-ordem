import { ritualDay } from './ritual-day.js';
import { normalize } from '../domain.js';
import { templates } from '../life/catalog.js';
import { mergeBackup, readBackup } from './backup.js';
import { UserError } from '../errors.js';

export const collections = new Set(['checklists', 'checklistItems', 'checklistMarks', 'goals', 'progress', 'projects', 'tasks', 'courses', 'subjects', 'topics', 'sessions', 'books', 'quotes', 'readingGoals', 'rituais', 'reminders', 'reminderMarks', 'auroraHistory', 'auroraOperations', 'auroraPreferences', 'auroraMemory', 'auroraAlerts', 'experience', 'moduleLabels', 'customAreas', 'customFields', 'customEntries', 'personalInbox', 'agendaRules', 'careerRecords', 'studyAssessments', 'studyPlanning', ...Object.keys(templates)]);

function stableJson(value) {
  if (Array.isArray(value)) return value.map(stableJson);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stableJson(value[key])]));
  return value;
}

function reversibleLegacy(rows) {
  const inverses = [];
  for (const row of rows) {
    const keys = Object.keys(row.fields);
    if (row.table === 'habitos' && row.before && keys.every(key => Object.is(row.before[key], row.fields[key]))) continue;
    if (!row.before && row.table === 'habitos' && typeof row.fields.ativo === 'boolean') {
      inverses.push({ ...row, restore: { ativo:false } });
    } else if (row.table === 'habitos' && row.before && keys.includes('programacao') &&
        keys.every(key=>['programacao','frequencia','ativo','periodo','horario'].includes(key))) {
      inverses.push({...row,restore:Object.fromEntries(keys.map(key=>[key,row.before[key] ?? null]))});
    } else if (row.table === 'habitos_registros' && keys.every(key => ['habito_id','data','status'].includes(key))) {
      inverses.push({ ...row, restore: { status: row.before?.status ?? 'nao_registrado' } });
    } else if (!row.before && row.fields.revisao_origem === 0 && row.table === 'compras') {
      inverses.push({ ...row, restore: { arquivado:true } });
    } else if (!row.before && row.table === 'agenda' && (row.fields.revisao_origem ?? 0) === 0) {
      // The database assigns revision zero when the insert omits it.
      inverses.push({ ...row, fields: { ...row.fields, revisao_origem: 0 }, restore: { status:'cancelado', arquivado:true } });
    } else if (row.table === 'agenda' && row.before && keys.every(key => ['status','serie_excecao'].includes(key))) {
      inverses.push({ ...row, restore: Object.fromEntries(keys.map(key => [key, row.before[key]])) });
    } else return null;
  }
  return inverses.length ? inverses : null;
}

export function createPlanner(storage, verifyOwner, locks = globalThis.navigator?.locks, repository) {
  function key(owner) { return 'mvo-planner-2027:' + owner; }
  function bucket(data, name) {
    if (!collections.has(name)) throw new UserError('Módulo indisponível.');
    return data[name] ??= [];
  }
  async function read(owner) {
    return repository ? (await repository.read(owner)).records : JSON.parse(storage.getItem(key(owner)) ?? '{}');
  }
  const pendingLists = new Map();
  function listSnapshot(owner) {
    if (!repository) return read(owner);
    let pending = pendingLists.get(owner);
    if (!pending) {
      pending = read(owner).finally(() => {
        if (pendingLists.get(owner) === pending) pendingLists.delete(owner);
      });
      pendingLists.set(owner,pending);
    }
    return pending;
  }
  async function change(apply, commit) {
    const owner = await verifyOwner();
    if (repository) {
      const id = crypto.randomUUID();
      for (let attempt = 0; attempt < 4; attempt++) {
        if (await verifyOwner() !== owner) throw new UserError('Sessão inválida.');
        const { revision, records } = await repository.read(owner);
        const result = apply(records, owner);
        if (await verifyOwner() !== owner) throw new UserError('Sessão inválida.');
        if (await (commit ?? repository.commit)(owner, revision, id, records)) {
          pendingLists.delete(owner);
          return result;
        }
      }
      throw new UserError('O espaço mudou em outro dispositivo. Atualize e tente novamente.');
    }
    const persist = async () => {
      if (await verifyOwner() !== owner) throw new UserError('Sessão inválida.');
      const data = await read(owner);
      const result = apply(data, owner);
      storage.setItem(key(owner), JSON.stringify(data));
      return result;
    };
    return locks ? locks.request(key(owner), persist) : persist();
  }
  return {
    async exportBackup() {
      const owner = await verifyOwner();
      const records = await read(owner);
      delete records.auroraOperations;
      return { format: 'mvo-planner', version: 1, owner, records };
    },
    canRestoreLegacy: Boolean(repository?.restore),
    async exportLegacySnapshot() {
      if (!repository?.backup) return null;
      const owner = await verifyOwner();
      const snapshot = await repository.backup();
      if (snapshot.owner !== owner || await verifyOwner() !== owner) throw new UserError('Sessão inválida.');
      return snapshot;
    },
    restoreFull(raw, legacy) {
      if (!repository?.restore) throw new UserError('Restauração completa exige a prévia com Supabase descartável.');
      return change((current, owner) => mergeBackup(current, readBackup(raw, owner, collections)),
        (owner, revision, id, records) => repository.restore(owner, revision, id, records, legacy));
    },
    async inspectBackup(raw) {
      const data = readBackup(raw, await verifyOwner(), collections);
      return Object.values(data).reduce((count, rows) => count + rows.length, 0);
    },
    restoreBackup(raw) {
      return change((current, owner) => mergeBackup(current, readBackup(raw, owner, collections)));
    },
    async list(name) {
      if (!collections.has(name)) throw new UserError('Módulo indisponível.');
      const snapshot = await listSnapshot(await verifyOwner());
      return structuredClone(snapshot[name] ?? []);
    },
    save(name, fields, id, validate) {
      return change(data => {
        const rows = bucket(data, name);
        const index = id ? rows.findIndex(row => row.id === id) : -1;
        if (id && index === -1) throw new UserError('Registro indisponível.');
        const row = { ...rows[index], ...fields, id: id ?? crypto.randomUUID() };
        validate?.(row, name => bucket(data, name));
        if (id) rows[index] = row;
        else rows.push(row);
        return row;
      });
    },
    canCommitMixed: Boolean(repository?.commitMixed),
    materializeAgenda(actions, expectedRules) {
      if (!repository?.commitMixed) throw new UserError('Agenda autenticada indisponível.');
      return change(data => {
        if (JSON.stringify(bucket(data, 'agendaRules')) !== JSON.stringify(expectedRules)) {
          throw new UserError('A regra da série mudou em outra sessão. Atualize a Agenda.');
        }
      }, (owner, revision, operation, records) => repository.commitMixed(owner, revision, operation, records, actions));
    },
    commitAurora(operation, changes, legacy = [], checks = [], agendaVersion, expectedOwner) {
      if (legacy.length && !repository?.commitMixed) throw new UserError('Use a prévia autenticada para executar este lote com a agenda ou registros antigos.');
      if (agendaVersion && repository && !repository.commitStudyPlan) throw new UserError('Planejamento autenticado indisponível.');
      if (agendaVersion && legacy.length) throw new UserError('Aplique as mudanças da Agenda antes de propor um estudo.');
      return change((data,owner) => {
        if (expectedOwner && owner !== expectedOwner) throw new UserError('A sessão mudou desde a prévia.');
        const operations = bucket(data, 'auroraOperations');
        if (operations.some(row => row.id === operation)) return { applied: 0, duplicate: true };
        for (const check of checks) {
          const collection = bucket(data, check.kind);
          const current = check.filter ? collection.filter(row => Object.entries(check.filter).every(([key,value]) => row[key] === value))
            : collection.find(row => row.id === check.before.id);
          if (JSON.stringify(current) !== JSON.stringify(check.filter ? check.rows : check.before)) {
            throw new UserError('Um registro vinculado mudou desde o planejamento. Revise o lote.');
          }
        }
        const journal = [];
        for (const patch of changes) {
          const rows = bucket(data, patch.kind);
          const index = rows.findIndex(item => patch.identity ? Object.entries(patch.identity).every(([key, value]) => item[key] === value) : item.id === patch.id);
          const before = rows[index] ?? null;
          if (JSON.stringify(before) !== JSON.stringify(patch.before)) {
            throw new UserError('Um registro mudou desde o planejamento. Revise o plano e tente novamente.');
          }
          const after = { ...before, ...patch.fields, ...(!patch.identity && { id: patch.id }) };
          patch.validate?.(after, name => bucket(data, name));
          if (index < 0 && patch.kind === 'movimentacoes' && rows.some(row => row.date === after.date &&
              row.value === after.value && row.type === after.type && row.status === after.status && normalize(row.name) === normalize(after.name))) {
            throw new UserError('Já existe uma despesa igual hoje. Confira na Central financeira.');
          }
          if (index < 0) rows.push(after);
          else rows[index] = after;
          journal.push({ kind: patch.kind, id: patch.id, before, after, ...(patch.identity && { identity: patch.identity }) });
        }
        const date = new Date().toISOString();
        const applied = changes.filter(patch => !patch.silent).length + legacy.length;
        operations.push({ id: operation, date, count: applied, journal, undoChecks:checks.filter(check => check.undo).map(({kind,before}) => ({kind,before})), ...(legacy.length && { mixed: true, legacyUndo: reversibleLegacy(legacy) }) });
        bucket(data, 'auroraHistory').push({ id: operation, action: 'lote', target: operation, date });
        return { applied, duplicate: false };
      }, agendaVersion && repository ? (owner, revision, _retry, records) => repository.commitStudyPlan(owner, revision, operation, records, agendaVersion) :
        legacy.length ? (owner, revision, _retry, records) => repository.commitMixed(owner, revision, operation, records, legacy) : undefined);
    },
    async undoAurora(operation) {
      const account = await verifyOwner();
      const snapshot = bucket(await read(account), 'auroraOperations').find(row => row.id === operation);
      if (!snapshot || snapshot.undone || snapshot.mixed && !snapshot.legacyUndo) throw new UserError('Operação indisponível para desfazer.');
      const inverses = [];
      for (const step of snapshot.legacyUndo ?? []) {
        const original = await repository.readLegacy(account, step.table, step.id);
        const expected = { ...step.before, ...step.fields };
        if (!step.before && step.table === 'habitos_registros' && original?.revisao_origem != null) expected.revisao_origem = 0;
        if (step.before?.revisao_origem != null) expected.revisao_origem = step.before.revisao_origem + 1;
        if (!step.before && step.table === 'compras' && (original?.comprado || original?.arquivado)) {
          throw new UserError('A reposição já foi atendida ou arquivada. Nenhum registro foi desfeito.');
        }
        if (!original || Object.keys(expected).some(key => {
          if (step.table === 'agenda' && ['inicio','fim'].includes(key) && expected[key] && original[key]) {
            return Date.parse(expected[key]) !== Date.parse(original[key]);
          }
          return JSON.stringify(stableJson(expected[key])) !== JSON.stringify(stableJson(original[key]));
        })) {
          throw new UserError('Há alterações posteriores. Nenhum registro foi desfeito.');
        }
        inverses.push({ table: step.table, id: step.id, before: original, fields: step.restore });
      }
      if (await verifyOwner() !== account) throw new UserError('Sessão inválida.');
      const undoId = crypto.randomUUID();
      return change((data, owner) => {
        if (owner !== account) throw new UserError('Sessão inválida.');
        const audit = bucket(data, 'auroraOperations').find(row => row.id === operation);
        if (!audit || audit.undone || JSON.stringify(audit) !== JSON.stringify(snapshot)) throw new UserError('Operação indisponível para desfazer.');
        for (const check of audit.undoChecks ?? []) {
          if (JSON.stringify(bucket(data,check.kind).find(row => row.id === check.before.id)) !== JSON.stringify(check.before)) {
            throw new UserError('A origem mudou depois da conclusão. Nenhum registro foi desfeito.');
          }
        }
        if (audit.journal.some(patch => patch.kind === 'rituais' && patch.after.kind === 'planejamento-importado')) {
          const refs = new Set([...audit.journal,...(audit.legacyUndo ?? [])].map(row=>row.id));
          const referencesImport = value => typeof value === 'string' && refs.has(value.split(':').at(-1));
          const hasNewLink = Object.entries(data).some(([kind,rows]) =>
            !['auroraOperations','auroraHistory'].includes(kind) && rows.some(row => !refs.has(row.id) &&
              Object.values(row).some(value => referencesImport(value) || Array.isArray(value) && value.some(referencesImport))));
          if (hasNewLink) throw new UserError('Outros registros já usam este planejamento. Nenhuma alteração foi desfeita.');
        }
        for (const patch of [...audit.journal].reverse()) {
          const rows = bucket(data, patch.kind);
          const index = rows.findIndex(row => patch.identity ? Object.entries(patch.identity).every(([key, value]) => row[key] === value) : row.id === patch.id);
          if (JSON.stringify(rows[index]) !== JSON.stringify(patch.after)) {
            throw new UserError('Há alterações posteriores. Nenhum registro foi desfeito.');
          }
          if (patch.before) rows[index] = patch.before;
          else rows.splice(index, 1);
        }
        audit.undone = true;
        audit.journal = [];
        delete audit.legacyUndo;
        bucket(data, 'auroraHistory').push({ id: undoId, action: 'desfazer', target: operation, date: new Date().toISOString() });
      }, inverses.length ? (owner, revision, _retry, records) => {
        if (owner !== account) throw new UserError('Sessão inválida.');
        return repository.commitMixed(owner, revision, undoId, records, inverses);
      } : undefined);
    },
    forgetAurora(id) {
      return change(data => {
        const records = bucket(data, 'auroraMemory');
        const index = records.findIndex(row => row.id === id);
        if (index < 0) throw new UserError('Memória indisponível.');
        records.splice(index, 1);
      });
    },
    saveAuroraAlerts(window, candidates) {
      return change(data => {
        const alerts = bucket(data, 'auroraAlerts');
        if (alerts.some(row => row.window === window)) return false;
        alerts.push({ id: crypto.randomUUID(), window, alerts: candidates.map(row => row.message), keys: candidates.map(row => row.key) });
        if (alerts.length > 100) alerts.splice(0, alerts.length - 100);
        return true;
      });
    },
    recordAction(kind, fields, action, actionId) {
      return change(data => {
        const logs = bucket(data, 'auroraHistory');
        if (logs.some(row => row.id === actionId)) return;
        const row = { ...fields, id: crypto.randomUUID() };
        bucket(data, kind).push(row);
        logs.push({ id: actionId, action, target: row.id, date: new Date().toISOString() });
        return row;
      });
    },
    saveDay(date, fields) {
      return change(data => {
        const days = bucket(data, 'rituais');
        const current = ritualDay(days,date);
        if (current) Object.assign(current, fields);
        else days.push({ id: crypto.randomUUID(), date, ...fields, kind:'dia' });
      });
    },
    markReminder(reminder, date, done) {
      return change(data => {
        if (!bucket(data, 'reminders').some(row => row.id === reminder)) throw new UserError('Lembrete indisponível.');
        const marks = bucket(data, 'reminderMarks');
        const current = marks.find(row => row.reminder === reminder && row.date === date);
        if (current) { current.done = done; delete current.skipped; }
        else marks.push({ reminder, date, done });
      });
    },
    mark(item, date, done) {
      return change(data => {
        if (!bucket(data, 'checklistItems').some(row => row.id === item && row.kind === 'manual')) {
          throw new UserError('Item de checklist indisponível.');
        }
        const marks = bucket(data, 'checklistMarks');
        const current = marks.find(row => row.item === item && row.date === date);
        if (current) current.done = done;
        else marks.push({ item, date, done });
      });
    },
  };
}
