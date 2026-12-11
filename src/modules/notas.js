import { el, form, card, list, required } from '../ui.js';
import { newest, dateTime, entry } from './fields.js';

export async function notes(ctx) {
  const rows = await ctx.store.list('test_notes');
  const noteForm = form('<label>Anotação<textarea name="content" required maxlength="500"></textarea></label>', 'Salvar nota', async data => {
    await ctx.store.add('test_notes', { content: required(data.content) });
    await ctx.saved('Nota salva.');
  });
  return [card('Minhas notas', list(newest(rows, 'created_at'), 'Nenhuma nota cadastrada.', row => {
    const node = entry();
    node.append(el('p', row.content), el('small', dateTime(row.created_at, ctx.zone)));
    return node;
  })), card('Nova nota', noteForm)];
}
