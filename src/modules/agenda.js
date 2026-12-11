import { UserError } from '../errors.js';
import { localDateTime, toInstant } from '../domain.js';
import { el, form, card, list, edit, values, required } from '../ui.js';
import { title, category, line, area, optional, dateTime, entry } from './fields.js';

export async function agenda(ctx) {
  const { store: db, today, zone, saved } = ctx;
  const [items, tasks] = await Promise.all([db.list('agenda'), ctx.planner ? ctx.planner.list('tasks') : []]);
  const taskIds = new Set(tasks.map(row => row.id));
  const status = { agendado: 'Agendado', concluido: 'Concluído', cancelado: 'Cancelado' };
  const fields = title + category +
    '<label class="check"><input type="checkbox" name="dia_inteiro"> Dia inteiro</label>' +
    line('Início', 'inicio', 'date', 'required') + line('Hora de início', 'hora_inicio', 'time') +
    line('Fim', 'fim', 'date') + line('Hora de fim', 'hora_fim', 'time') +
    line('Local', 'local', 'text', 'maxlength="150"') + area('Descrição', 'descricao');
  const editor = row => {
    const node = form(fields + (row ? '<label>Situação<select name="status"><option value="agendado">Agendado</option><option value="concluido">Concluído</option><option value="cancelado">Cancelado</option></select></label>' : ''),
      row ? 'Salvar compromisso' : 'Adicionar compromisso', async data => {
        const allDay = Boolean(data.dia_inteiro);
        const encode = (day, time) => toInstant(day + 'T' + (allDay ? '12:00' : time), zone);
        const inicio = encode(data.inicio, data.hora_inicio);
        if (!allDay && Boolean(data.fim) !== Boolean(data.hora_fim)) {
          throw new UserError('Informe a data e a hora do fim ou deixe os dois campos vazios.');
        }
        const fim = data.fim ? encode(data.fim, data.hora_fim) : null;
        if (fim && fim < inicio) throw new UserError('O fim precisa ser igual ou posterior ao início.');
        const payload = {
          titulo: required(data.titulo), categoria: optional(data.categoria) ?? 'Pessoal', inicio, fim,
          dia_inteiro: allDay, local: optional(data.local), descricao: optional(data.descricao),
        };
        if (row) await db.update('agenda', row.id, { ...payload, status: data.status || row.status });
        else await db.add('agenda', payload);
        await saved('Compromisso salvo.');
      });
    const [inicio, hora_inicio] = row ? localDateTime(row.inicio, zone).split('T') : [today, '09:00'];
    const [fim, hora_fim] = localDateTime(row?.fim, zone).split('T');
    values(node, { categoria: 'Pessoal', ...row, inicio, hora_inicio, fim, hora_fim });
    const syncTime = () => {
      const allDay = node.elements.dia_inteiro.checked;
      for (const key of ['hora_inicio', 'hora_fim']) {
        const input = node.elements[key];
        input.disabled = allDay;
        input.parentElement.hidden = allDay;
      }
      node.elements.hora_inicio.required = !allDay;
    };
    node.elements.dia_inteiro.addEventListener('change', syncTime);
    syncTime();
    return node;
  };
  return [
    card('Compromissos', list([...items].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio)), 'Sua agenda está vazia.', row => {
      const node = entry(row.titulo);
      const start = dateTime(row.inicio, zone, row.dia_inteiro);
      const end = row.fim ? ' até ' + dateTime(row.fim, zone, row.dia_inteiro) : '';
      const taskLink = el('a', 'Editar tarefa em Projetos');
      taskLink.href = '#projetos';
      node.append(el('p', [start + end, row.dia_inteiro && 'Dia inteiro', row.categoria, row.local, Object.hasOwn(status, row.status) ? status[row.status] : row.status].filter(Boolean).join(' · ')),
        el('p', row.descricao), taskIds.has(row.id) ? taskLink : edit('Editar compromisso', editor(row)));
      return node;
    })), card('Novo compromisso', editor()),
  ];
}
