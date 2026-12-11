import { el, form, card, list, edit, values, required, photo } from '../ui.js';
import { title, category, line, area, file, optional, newest, brDay, entry } from './fields.js';

export async function achievements(ctx) {
  const { store: db, today, saved } = ctx;
  const rows = await db.list('conquistas');
  const editor = row => {
    let pendingPhoto;
    let pendingPath;
    return values(form(title + category + line('Data', 'data_conquista', 'date', 'required') +
      area('Descrição', 'descricao') + area('Reflexão', 'reflexao') + file,
    row ? 'Salvar conquista' : 'Guardar conquista', async data => {
      const payload = {
        titulo: required(data.titulo), categoria: optional(data.categoria) ?? 'Pessoal',
        data_conquista: data.data_conquista, descricao: optional(data.descricao), reflexao: optional(data.reflexao),
      };
      if (data.foto.size) {
        const fingerprint = [data.foto.name, data.foto.lastModified, data.foto.size, data.foto.type].join('|');
        if (pendingPhoto !== fingerprint) {
          pendingPath = await db.upload('fotos-conquistas', data.foto);
          pendingPhoto = fingerprint;
        }
        payload.foto_path = pendingPath;
      }
      const record = row ? await db.update('conquistas', row.id, payload) : await db.add('conquistas', payload);
      await saved('Conquista guardada no pote.', record.id);
    }), row ?? { data_conquista: today, categoria: 'Pessoal' });
  };
  return [card('Memórias guardadas', list(newest(rows, 'data_conquista'), 'Guarde sua primeira conquista.', row => {
    const node = entry();
    if (row.id === ctx.highlight) node.classList.add('celebrate');
    node.append(photo(db, 'fotos-conquistas', row.foto_path, 'Foto da conquista ' + row.titulo, 'photo'),
      el('h3', row.titulo), el('p', brDay(row.data_conquista) + ' · ' + row.categoria, 'muted'),
      el('p', row.descricao), el('p', row.reflexao), edit('Editar conquista', editor(row)));
    return node;
  }, 'entries grid')), card('Nova conquista', editor())];
}
