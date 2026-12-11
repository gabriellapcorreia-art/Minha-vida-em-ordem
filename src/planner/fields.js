import { form, values, edit } from '../ui.js';

export { line, area, entry, optional, brDay } from '../modules/fields.js';
export { card, list, el, required, checkbox } from '../ui.js';

export function select(label, name, options, empty) {
  const entries = options instanceof Map ? [...options] : Object.entries(options);
  const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  return '<label>' + label + '<select name="' + name + '"' + (empty ? '' : ' required') + '>' +
    (empty ? '<option value="">' + escape(empty) + '</option>' : '') +
    entries.map(([key, text]) => '<option value="' + escape(key) + '">' + escape(text) + '</option>').join('') +
    '</select></label>';
}

export function multiSelect(label, name, choices) {
  return select(label, name, choices).replace(' required>', ' multiple size="4">');
}

export const options = (rows, label = 'name') => new Map(rows.map(row => [row.id, row[label]]));
export const editor = (fields, button, initial, save) => values(form(fields, button, save), initial ?? {});
export const editForm = (label, fields, button, initial, save) => edit(label, editor(fields, button, initial, save));
export const checked = value => value === 'on';
export const text = value => value.trim();
export const titleField = '<label>Nome<input name="name" required maxlength="150"></label>';
export const fromStore = async (ctx, kind, key) => ctx.enabledModules.includes(key) ? ctx.store.list(kind) : [];

