import { habitScheduled, newHabitSchedule } from '../planner/habit-schedule.js';
import { dayInZone } from '../domain.js';
import { UserError } from '../errors.js';
import { statusLabels } from '../domain.js';
import { el, form, card, list, edit, values, required, checkbox } from '../ui.js';
import { name, category, line, optional, sorted, newest, brDay, entry } from './fields.js';

export async function habits(ctx) {
  const { store: db, today, zone, saved, date, dateChanged } = ctx;
  const [rows, registrations] = await Promise.all([db.list('habitos'), db.list('habitos_registros')]);
  const statuses = registrations.filter(row => row.data === date);
  const active = sorted(rows.filter(row => row.ativo !== false), 'nome');
  const periods = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite', livre: 'Livre' };
  const statusOptions = Object.entries(statusLabels).map(([value, label]) =>
    '<option value="' + value + '">' + label + '</option>').join('');
  const schedules = Boolean(ctx.planner?.canCommitMixed);
  const labels = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  const scheduleFields = schedules ? '<label>Frequência<select name="frequency"><option value="diaria">Diária</option><option value="semanal">Semanal</option><option value="alternada">Dias alternados</option><option value="dias">Dias específicos</option><option value="intervalo">Intervalo personalizado</option></select></label>' +
    line('Intervalo em dias', 'interval', 'number', 'min="1" max="365"') +
    labels.map((label, index) => '<label><input type="checkbox" name="dia_' + index + '"> ' + label + '</label>').join('') +
    '<label>Fase<select name="fase"><option value="implementacao">Implementação</option><option value="consolidacao">Consolidação</option><option value="manutencao">Manutenção</option></select></label>' : '';
  const editor = row => {
    const rule = row?.programacao?.at(-1);
    return values(form(name + category + line('Horário', 'horario', 'time') +
    '<label>Período<select name="periodo"><option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option><option value="livre">Livre</option></select></label>' +
    scheduleFields + (row ? '<label class="check"><input type="checkbox" name="ativo"> Ativo</label>' : ''),
  row ? 'Salvar hábito' : 'Criar hábito', async data => {
    const payload = { nome: required(data.nome), categoria: optional(data.categoria) ?? 'Pessoal',
      horario: data.horario || null, periodo: data.periodo };
    if (schedules) {
      payload.programacao = newHabitSchedule(row?.programacao, data, today, row?.created_at ? dayInZone(new Date(row.created_at), zone) : today);
      payload.fase = data.fase;
    }
    if (row) await db.update('habitos', row.id, { ...payload, ativo: Boolean(data.ativo) });
    else await db.add('habitos', payload);
    await saved('Hábito salvo.');
    }), { categoria: 'Pessoal', periodo: 'manha', fase: 'implementacao', ...row, ativo: row?.ativo !== false,
      frequency: rule?.mode ?? 'diaria', interval: rule?.interval ?? '', ...Object.fromEntries((rule?.days ?? []).map(day => ['dia_' + day, true])) });
  };
  const picker = values(form(line('Data do checklist', 'dia', 'date', 'required'), 'Ver dia', data => {
    if (data.dia > today) throw new UserError('Escolha hoje ou uma data anterior.');
    return dateChanged(data.dia);
  }), { dia: date });
  picker.elements.dia.max = today;
  const registered = new Map(statuses.map(row => [row.habito_id, row.status]));
  const names = new Map(rows.map(row => [row.id, row.nome]));
  const current = list(active, 'Adicione um hábito para montar seu checklist.', row => {
    const status = registered.get(row.id) ?? (habitScheduled(row, date, zone) ? 'nao_registrado' : 'nao_programado');
    const node = entry();
    const editorStatus = values(form('<label>Situação diária<select name="status">' + statusOptions + '</select></label>',
      'Salvar situação', async data => {
        await db.record(row.id, date, data.status);
        await saved('Checklist atualizado.');
      }), { status });
    node.append(checkbox(row.nome, status === 'concluido', async checked => {
      await db.record(row.id, date, checked ? 'concluido' : 'nao_concluido');
      await saved('Checklist atualizado.');
    }), el('p', [statusLabels[status], periods[row.periodo], row.horario?.slice(0, 5), row.categoria].filter(Boolean).join(' · '), 'muted'),
    edit('Mudar situação do dia', editorStatus), edit('Editar hábito', editor(row)));
    return node;
  });
  const history = list(newest(registrations, 'data'), 'Ainda não há registros.', row => {
    const node = entry(names.get(row.habito_id) ?? 'Hábito');
    node.append(el('p', brDay(row.data) + ' · ' + statusLabels[row.status]));
    if (row.observacao) node.append(el('p', row.observacao));
    return node;
  });
  const archived = list(rows.filter(row => row.ativo === false), 'Nenhum hábito inativo.', row => {
    const node = entry(row.nome);
    node.append(edit('Reativar ou editar hábito', editor(row)));
    return node;
  });
  return [card('Checklist de ' + brDay(date), picker, current), card('Novo hábito', editor()),
    card('Histórico diário', history), card('Hábitos inativos', archived)];
}
