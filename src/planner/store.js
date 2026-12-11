import { templates } from '../life/catalog.js';
import { mergeBackup, readBackup } from './backup.js';
import { UserError } from '../errors.js';

const collections = new Set(['checklists', 'checklistItems', 'checklistMarks', 'goals', 'progress', 'projects', 'tasks', 'courses', 'subjects', 'topics', 'sessions', 'books', 'quotes', 'readingGoals', 'rituais', 'reminders', 'reminderMarks', 'auroraHistory', ...Object.keys(templates)]);

export function createPlanner(storage, verifyOwner, locks = globalThis.navigator?.locks) {
  function key(owner) { return 'mvo-planner-2027:' + owner; }
  function bucket(data, name) {
    if (!collections.has(name)) throw new UserError('Módulo indisponível.');
    return data[name] ??= [];
  }
  function read(owner) { return JSON.parse(storage.getItem(key(owner)) ?? '{}'); }
  async function change(apply) {
    const owner = await verifyOwner();
    const persist = async () => {
      if (await verifyOwner() !== owner) throw new UserError('Sessão inválida.');
      const data = read(owner);
      const result = apply(data, owner);
      storage.setItem(key(owner), JSON.stringify(data));
      return result;
    };
    return locks ? locks.request(key(owner), persist) : persist();
  }
  return {
    async exportBackup() {
      const owner = await verifyOwner();
      return { format: 'mvo-planner', version: 1, owner, records: read(owner) };
    },
    async inspectBackup(raw) {
      const data = readBackup(raw, await verifyOwner(), collections);
      return Object.values(data).reduce((count, rows) => count + rows.length, 0);
    },
    restoreBackup(raw) {
      return change((current, owner) => mergeBackup(current, readBackup(raw, owner, collections)));
    },
    async list(name) { return bucket(read(await verifyOwner()), name); },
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
        const current = days.find(row => row.date === date);
        if (current) Object.assign(current, fields);
        else days.push({ id: crypto.randomUUID(), date, ...fields });
      });
    },
    markReminder(reminder, date, done) {
      return change(data => {
        if (!bucket(data, 'reminders').some(row => row.id === reminder)) throw new UserError('Lembrete indisponível.');
        const marks = bucket(data, 'reminderMarks');
        const current = marks.find(row => row.reminder === reminder && row.date === date);
        if (current) current.done = done;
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
