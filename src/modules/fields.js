import { localDateTime } from '../domain.js';
import { el } from '../ui.js';

export const line = (label, name, type = 'text', options = '') =>
  '<label>' + label + '<input name="' + name + '" type="' + type + '" ' + options + '></label>';
export const area = (label, name) => '<label>' + label + '<textarea name="' + name + '" maxlength="2000"></textarea></label>';
export const file = line('Foto (JPEG, PNG ou WebP)', 'foto', 'file', 'accept="image/jpeg,image/png,image/webp"');
export const title = line('Título', 'titulo', 'text', 'required maxlength="150"');
export const name = line('Nome', 'nome', 'text', 'required maxlength="150"');
export const category = line('Categoria', 'categoria', 'text', 'maxlength="80"');
export const entry = title => {
  const node = el('li', null, 'entry');
  if (title) node.append(el('h3', title));
  return node;
};
export const sorted = (rows, key) => [...rows].sort((a, b) => a[key].localeCompare(b[key], 'pt-BR'));
export const newest = (rows, key) => sorted(rows, key).reverse();
export const brDay = day => day.split('-').reverse().join('/');
export const dateTime = (value, zone, allDay) => {
  const local = localDateTime(value, zone);
  const [day, time] = local.split('T');
  return brDay(day) + (allDay ? '' : ' às ' + time);
};
export const optional = value => value.trim() || null;

