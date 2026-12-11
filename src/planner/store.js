import { templates } from '../life/catalog.js';
import { UserError } from '../errors.js';

const collections = new Set(['checklists', 'checklistItems', 'checklistMarks', 'goals', 'progress', 'projects', 'tasks', 'courses', 'subjects', 'topics', 'sessions', 'books', 'quotes', 'readingGoals', ...Object.keys(templates)]);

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
      const result = apply(data);
      storage.setItem(key(owner), JSON.stringify(data));
      return result;
    };
    return locks ? locks.request(key(owner), persist) : persist();
  }
  return {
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
