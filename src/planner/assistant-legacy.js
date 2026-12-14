import { syncWishAcquisition } from './wellbeing.js';
import { completeCare } from '../life/care-replan.js';
import { materializeAgenda } from './agenda-rules.js';
import { newHabitSchedule } from './habit-schedule.js';
import { dayInZone } from '../domain.js';
import { parseCommand, normalize, toInstant, localDateTime } from '../domain.js';
import { UserError } from '../errors.js';
import { taskDependency } from './rules.js';
import { parseAgendaChange, prepareAgendaChange } from './assistant-records.js';

const kinds = {
  agenda: ['agenda', 'titulo'], compras: ['compras', 'nome'], habitos: ['habitos', 'nome'],
  conquistas: ['conquistas', 'titulo'], notas: ['test_notes', 'content'],
};

export function legacyCommand(text, day) {
  if (/^(?:na verdade,? )?ainda nao tomei (?:as|minhas) vitaminas[.!]?$/.test(normalize(text))) {
    return { type: 'habit', name: 'Vitaminas', day, negative: true };
  }
  const schedule = /^programar habito:\s*([^|]+)\|\s*(diaria|semanal|alternada|dias|intervalo)(?:\s*\|\s*(.+))?$/.exec(normalize(text));
  if (schedule) return { type: 'legacy-record', route: 'habitos', verb: 'programar', name: schedule[1].trim(), mode: schedule[2], options: schedule[3] };
  const established = parseCommand(text, day);
  if (established) return established;
  const agenda = parseAgendaChange(text);
  if (agenda) return { ...agenda, type: 'event-change' };
  const match = text.match(/^(consultar|criar|editar|corrigir|cancelar|concluir|arquivar|reativar|reagendar)\s+(agenda|compras|h[áa]bitos|conquistas|notas)(?:\s*:\s*(.+?)(?:\s*\|\s*(.+))?)?$/iu);
  if (!match) return null;
  return { type: 'legacy-record', verb: normalize(match[1]), route: normalize(match[2]), name: match[3]?.trim(), value: match[4]?.trim() };
}

export async function prepareLegacy(ctx, action, plan) {
  const route = { event: 'agenda', 'event-change': 'agenda', purchase: 'compras', habit: 'habitos' }[action.type] ?? action.route;
  if (!ctx.enabledModules.includes(route)) throw new UserError('Este módulo está desativado.');
  const [table, key] = kinds[route];
  if (route === 'agenda' && action.verb === 'consultar') await materializeAgenda(ctx);
  const rows = (await ctx.store.list(table)).filter(row => route !== 'compras' || !row.arquivado);
  const add = (source, fields, target = table) => {
    const entry = { table: target, id: source?.id ?? crypto.randomUUID(), before: source ?? null, fields };
    if (plan.legacy.some(row => row.table === target && (row.id === entry.id ||
      !row.before && !entry.before && JSON.stringify(row.fields) === JSON.stringify(entry.fields)))) {
      throw new UserError('Há alterações repetidas no mesmo lote.');
    }
    plan.legacy.push(entry);
  };
  if (action.type === 'event-change') {
    const care = action.verb === 'concluir' && ctx.enabledModules.includes('beleza')
      ? (await ctx.planner.list('cuidados')).filter(row => row.scheduled) : [];
    const { event, patch, task } = await prepareAgendaChange(ctx, action, { linked: ctx.enabledModules.includes('projetos'),care });
    const { name, ...before } = event;
    if (action.expected && JSON.stringify(before) !== JSON.stringify(action.expected)) throw new UserError('O compromisso mudou. Revise o lote.');
    if (care.some(row => row.id === event.id)) {
      await completeCare(ctx,{id:event.id},plan);
      return;
    }
    if (task) {
      const fields = { agendaPending: false };
      if (patch.titulo) fields.name = patch.titulo;
      if (patch.status) fields.state = { concluido: 'concluida', cancelado: 'cancelada', agendado: 'aberta' }[patch.status];
      if (patch.inicio) {
        const [day, time] = localDateTime(patch.inicio, ctx.zone).split('T');
        fields.deadline = day;
        fields.agendaTime = patch.dia_inteiro ? '' : time;
      }
      plan.changes.push({ kind: 'tasks', before: task, id: task.id, fields,
        validate: (row, list) => taskDependency(row, list('tasks')) });
    }
    add(before, patch);
    plan.requiresConfirmation ||= ['cancelar','arquivar'].includes(action.verb);
    plan.steps.push('Atualizar compromisso ' + name);
    return;
  }
  const find = () => {
    const matches = rows.filter(row => normalize(row[key]) === normalize(action.name ?? '') && (route !== 'habitos' || action.verb === 'reativar' || row.ativo !== false) && (!action.reference || row.id === action.reference));
    if (matches.length !== 1) throw new UserError('Informe o título exato de um único registro.');
    return matches[0];
  };
  if (action.type === 'event') {
    const start = toInstant(action.start, ctx.zone);
    if (rows.some(row => row.status !== 'cancelado' && Date.parse(row.inicio) === Date.parse(start) && normalize(row.titulo) === normalize(action.name))) {
      throw new UserError('Esse compromisso já está na agenda.');
    }
    add(null, { titulo: action.name, inicio: start });
  } else if (action.type === 'habit' || action.verb === 'concluir' && route === 'habitos') {
    const habit = find();
    if (action.expected && JSON.stringify(habit) !== JSON.stringify(action.expected)) throw new UserError('O hábito mudou. Revise o lote.');
    const day = action.day ?? ctx.today;
    const current = (await ctx.store.list('habitos_registros')).find(row => row.data === day && row.habito_id === habit.id);
    if (action.expected && JSON.stringify(current ?? null) !== JSON.stringify(action.expectedRecord)) throw new UserError('A marcação do hábito mudou. Revise o lote.');
    const status = action.clear ? 'nao_registrado' : action.negative ? 'nao_concluido' : 'concluido';
    if (current?.status === status) throw new UserError('O hábito já está marcado dessa forma nesta data.');
    if (action.guardHabit && !plan.legacy.some(entry => entry.table === 'habitos' && entry.id === habit.id)) {
      add(habit, { ativo: habit.ativo });
    }
    add(current, { habito_id: habit.id, data: day, status }, 'habitos_registros');
  } else if (action.type === 'purchase' || action.verb === 'criar' && route !== 'agenda') {
    if (!action.name || action.name.length > (route === 'notas' ? 1000 : 150)) throw new UserError('Confira o tamanho do registro.');
    if (rows.some(row => normalize(row[key]) === normalize(action.name) && !row.comprado && !row.arquivado && row.ativo !== false)) throw new UserError('Já existe um registro com esse título.');
    add(null, { [key]: action.name });
  } else if (action.verb === 'consultar') {
    const selected = action.name ? [find()] : rows;
    plan.reads ??= [];
    plan.reads.push(route + ' · ' + selected.length + ' registro(s)' + (selected.length ? ' · ' + selected.slice(0, 5).map(row => row[key]).join(', ') : ''));
    return;
  } else if (['editar','corrigir'].includes(action.verb) && action.value && action.value.length <= (route === 'notas' ? 1000 : 150) && route !== 'agenda') {
    add(find(), { [key]: action.value });
  } else if (action.verb === 'concluir' && route === 'compras') {
    const item = find();
    if (item.comprado) return;
    const completedAt = new Date().toISOString();
    if (ctx.enabledModules.includes('desejos')) await syncWishAcquisition(ctx,item,true,plan,completedAt);
    add(item, { comprado: true, data_compra: completedAt });
  } else if (['cancelar','arquivar','reativar'].includes(action.verb) && route === 'habitos') {
    add(find(), { ativo: action.verb === 'reativar' });
    plan.requiresConfirmation ||= action.verb !== 'reativar';
  } else if (action.verb === 'programar') {
    const habit = find();
    const input = { frequency: action.mode, interval: action.options };
    if (action.mode === 'dias') {
      const lookup = ['dom','seg','ter','qua','qui','sex','sab'];
      for (const day of (action.options ?? '').split(',').map(value => value.trim())) {
        const index = lookup.indexOf(day);
        if (index < 0) throw new UserError('Use os dias abreviados, como seg, qua, sex.');
        input['dia_' + index] = true;
      }
    }
    const origin = habit.created_at ? dayInZone(new Date(habit.created_at), ctx.zone) : ctx.today;
    add(habit, { programacao: newHabitSchedule(habit.programacao, input, ctx.today, origin) });
  } else if (action.verb === 'reagendar' && route === 'habitos') {
    const match = /^(\d{1,2})(?::([0-5]\d)|h([0-5]\d)?)$/iu.exec(action.value ?? '');
    const hour = Number(match?.[1]);
    if (!match || hour > 23) throw new UserError('Informe um horário válido.');
    const horario = match[1].padStart(2, '0') + ':' + (match[2] ?? match[3] ?? '00');
    add(find(), { horario, periodo: hour < 12 ? 'manha' : hour < 18 ? 'tarde' : 'noite' });
  } else {
    throw new UserError('Use a tela do módulo para esta alteração.');
  }
  plan.steps.push('Atualizar ' + route + ' · ' + action.name);
}
