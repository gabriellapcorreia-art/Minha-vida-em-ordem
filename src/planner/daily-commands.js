import { recentAgendaRules } from './agenda-rules.js';
import { prepareChecklistBatch } from './checklist-batch.js';
import { validateActiveChecklistItem } from './checklist-items.js';
import { prepareLegacy } from './assistant-legacy.js';
import { nextDay, normalize } from '../domain.js';
import { UserError } from '../errors.js';
import { agendaReminder, reminderOccurs, reminderFrequencies, seriesReminderOccurrences } from './reminder-rules.js';

const routes = { lembrete: 'lembretes', checklist: 'checklists', hidratacao: 'fitness' };
const collection = { lembrete: 'reminders', checklist: 'checklists', hidratacao: 'hidratacao' };

export function dailyCommand(text) {
  const utterance = normalize(text).replace(/[.!]$/, '');
  const full = /^fiz (?:todo )?o checklist (?:d[aeo] )?(.+)$/.exec(utterance);
  if (full) return { verb: 'concluir', target: 'checklist', detail: full[1] };
  const allHabits = /^(?:fiz|conclui) todos os meus habitos de hoje(?:,? (?:exceto|menos) (.+))?$/.exec(utterance);
  if (allHabits) return { verb: 'concluir', target: 'habitos', detail: '', except: allHabits[1] };
  const except = /^(?:conclui|fiz) tudo,? menos (.+)$/.exec(utterance);
  if (except) return { verb: 'concluir', target: 'checklist', detail: '', except: except[1], contextual: true };
  const match = text.match(/^(consultar|criar|editar|corrigir|concluir|cancelar|reabrir|reagendar|arquivar|reativar|adicionar|vincular)\s+(lembrete|checklist|hidrata[çc][ãa]o)(?:\s*:\s*(.*))?$/iu);
  if (!match) return null;
  return { verb: normalize(match[1]), target: normalize(match[2]), detail: match[3]?.trim() ?? '' };
}

function select(rows, title) {
  const matches = rows.filter(row => normalize(row.name) === normalize(title));
  if (matches.length !== 1) throw new UserError('Informe o título exato de um único registro.');
  return matches[0];
}

function date(value, today) {
  const relative = normalize(value ?? '');
  if (!relative || relative === 'hoje') return today;
  if (relative === 'amanha') return nextDay(today);
  if (relative === 'depois de amanha') return nextDay(nextDay(today));
  if (relative === 'ontem') return new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(relative) && Number.isFinite(Date.parse(relative)) &&
      new Date(relative).toISOString().slice(0, 10) === relative) return relative;
  throw new UserError('Informe uma data válida.');
}

const time = value => {
  const match = /^(\d{1,2})(?::([0-5]\d)|h([0-5]\d)?)$/i.exec(value ?? '');
  if (!match || Number(match[1]) > 23) throw new UserError('Informe um horário válido, por exemplo 14h ou 14:30.');
  return match[1].padStart(2, '0') + ':' + (match[2] ?? match[3] ?? '00');
};

export async function prepareDaily(ctx, action, plan) {
  const { target, verb } = action;
  if (target === 'habitos') return prepareChecklistBatch(ctx, plan, { habitsOnly: true, except: action.except });
  if (!ctx.enabledModules.includes(routes[target])) throw new UserError('Este módulo está desativado.');
  const kind = collection[target];
  const parts = action.detail.split('|').map(value => value.trim());
  const [inputTitle, value, extra] = parts;
  const title = action.contextual ? ctx.lastChecklist : inputTitle;
  if (action.contextual && !title) throw new UserError('Informe o nome do checklist antes de indicar a exceção.');
  if (parts.length > 3) throw new UserError('Confira os campos do comando.');
  const rows = await ctx.planner.list(kind);
  const events = target === 'lembrete' && ctx.enabledModules.includes('agenda') ? await ctx.store.list('agenda') : [];

  function patch(fields, before = null, table = kind, extra = {}) {
    plan.changes.push({ kind: table, id: before?.id ?? crypto.randomUUID(), before, fields, ...extra });
  }
  function result(message) {
    plan.reads ??= [];
    plan.reads.push(message);
  }
  function mark(table, key, entity, day, done, skipped = false) {
    const identity = { [key]: entity, date: day };
    const previous = table === 'reminderMarks' ? reminderMarks : checklistMarks;
    patch({ ...identity, done, ...(table === 'reminderMarks' && { skipped }) },
      previous.find(row => row[key] === entity && row.date === day) ?? null, table, { identity });
  }

  const reminderMarks = target === 'lembrete' ? await ctx.planner.list('reminderMarks') : [];
  const checklistMarks = target === 'checklist' ? await ctx.planner.list('checklistMarks') : [];
  if (target === 'hidratacao') {
    const day = date(verb === 'consultar' ? title : value, ctx.today);
    const entries = rows.filter(row => row.date === day && !row.archived);
    if (verb === 'consultar') {
      result(day + ' · ' + entries.reduce((sum, row) => sum + row.volume, 0) + ' ml · ' +
        entries.map(row => row.volume + ' ml').join(', '));
      return;
    }
    const [volume, replacement] = title.split(/\s+(?:para|por)\s+/i).map(token => Number(token.replace(/\s*ml$/i, '')));
    const matches = entries.filter(row => row.volume === volume && (!action.recordId || row.id === action.recordId));
    if (matches.length !== 1) throw new UserError('Identifique um único registro de hidratação pelo volume e dia.');
    if (verb === 'corrigir' && Number.isInteger(replacement) && replacement > 0 && replacement <= 10000000) {
      patch({ volume: replacement }, matches[0]);
    } else if (verb === 'arquivar' || verb === 'cancelar') {
      patch({ archived: true }, matches[0]);
      plan.requiresConfirmation = true;
    } else throw new UserError('Use “corrigir hidratação: 250 ml para 300 ml” ou “arquivar hidratação: 250 ml”.');
  } else if (verb === 'consultar') {
    const selected = title ? [select(rows, title)] : rows.filter(row => !row.archived);
    if (target === 'checklist' && title) plan.checklistContext = selected[0].name;
    if (target === 'lembrete') {
      result(selected.length + ' lembrete(s) · ' + selected.slice(0, 8).map(row => [row.name, row.date, row.time].filter(Boolean).join(' ')).join(', '));
    } else {
      const items = await ctx.planner.list('checklistItems');
      result(selected.length + ' checklist(s) · ' + selected.slice(0, 8).map(row => row.name + ': ' +
        items.filter(item => item.list === row.id && !item.archived).map(item => [item.name ?? 'item vinculado', item.due].filter(Boolean).join(' · ')).join(', ')).join(' · '));
    }
    return;
  } else if (verb === 'criar') {
    if (!title || title.length > 100) throw new UserError('Informe um título de até 100 caracteres.');
    const fields = target === 'lembrete' ? { name: title, date: date(value, ctx.today), time: time(extra), frequency: 'nenhuma' } : { name: title };
    patch(fields, null, kind, { validate: (row, list) => {
      if (list(kind).some(item => !item.archived && normalize(item.name) === normalize(row.name))) throw new UserError('Já existe um registro ativo com esse título.');
    } });
  } else {
    const row = select(rows, title);
    if ((verb === 'arquivar' || verb === 'reativar') && (target !== 'checklist' || !value)) {
      patch({ archived: verb === 'arquivar' }, row);
      plan.requiresConfirmation ||= verb === 'arquivar';
    } else if (target === 'lembrete') {
      if (row.archived) throw new UserError('Reative o lembrete antes de alterar.');
      if (verb === 'vincular' && value) {
        const collection = /^s[ée]rie\s+(.+)$/i.exec(value);
        const linked = collection && ctx.enabledModules.includes('agenda') ? select(
          recentAgendaRules(await ctx.planner.list('agendaRules')).filter(item => !item.archived && !item.cancelled), collection[1]) : null;
        const origin = linked ? null : select(events.filter(item => item.status === 'agendado').map(item => ({ name: item.titulo, id: item.id })), value);
        const source = linked ? 'serie:' + (linked.root ?? linked.id) : 'agenda:' + origin.id;
        const fields = linked ? { source, date: linked.start, time: linked.time, frequency: 'nenhuma' } : agendaReminder({ source }, events, ctx.zone);
        patch(fields, row, kind, { validate: (record, list) => {
          if (list('reminders').some(other => other.id !== row.id && other.source === record.source && !other.archived)) {
            throw new UserError('Já existe um lembrete para esse compromisso.');
          }
        } });
      } else if (verb === 'concluir' || verb === 'cancelar') {
        const day = date(value, ctx.today);
        const scheduled = row.source?.startsWith('serie:') ? seriesReminderOccurrences(row, events, day, ctx.zone).length > 0
          : reminderOccurs(agendaReminder(row, events, ctx.zone), day);
        if (verb === 'concluir' && day > ctx.today || !scheduled) throw new UserError('O lembrete não ocorre em uma data elegível.');
        mark('reminderMarks', 'reminder', row.id, day, verb === 'concluir', verb === 'cancelar');
        plan.requiresConfirmation ||= verb === 'cancelar';
      } else if (verb === 'reagendar' && value && !row.source) {
        const day = date(value, ctx.today);
        if (row.end && day > row.end) throw new UserError('A nova data está depois do fim da recorrência.');
        patch({ date: day, ...(extra && { time: time(extra) }) }, row);
      } else if (verb === 'editar' && value && value.length <= 150) {
        patch({ name: value }, row);
      } else if (verb === 'corrigir' && value && Object.hasOwn(reminderFrequencies, normalize(value)) && !row.source) {
        patch({ frequency: normalize(value) }, row);
      } else throw new UserError('Confira a alteração. Horários vinculados são alterados na origem.');
    } else {
      if (row.archived) throw new UserError('Reative a lista antes de alterar.');
      const items = (await ctx.planner.list('checklistItems')).filter(item => item.list === row.id && Boolean(item.archived) === (verb === 'reativar'));
      if (verb === 'concluir' && !value) return prepareChecklistBatch(ctx, plan, { list: row, items, marks: checklistMarks, except: action.except });
      if (verb === 'adicionar' && value?.length && value.length <= 150) {
        patch({ kind: 'manual', list: row.id, name: value, ...(extra && { due: date(extra, ctx.today) }) }, null, 'checklistItems', { validate: validateActiveChecklistItem });
      } else if (verb === 'vincular' && value && extra && ['habito','agenda'].includes(normalize(value))) {
        const habit = normalize(value) === 'habito';
        if (!ctx.enabledModules.includes(habit ? 'habitos' : 'agenda')) throw new UserError('Ative o módulo de origem.');
        const linked = select((await ctx.store.list(habit ? 'habitos' : 'agenda')).filter(item => item.ativo !== false && item.status !== 'cancelado')
          .map(item => ({ id: item.id, name: habit ? item.nome : item.titulo })), extra);
        const refType = habit ? 'habit' : 'event';
        patch({ kind: refType, list: row.id, reference: linked.id }, null, 'checklistItems', { validate: validateActiveChecklistItem });
      } else if (verb === 'editar' && value?.length && value.length <= 100) {
        patch({ name: value }, row);
      } else if (['concluir','reabrir','cancelar','corrigir','arquivar','reativar','reagendar'].includes(verb) && value) {
        const related = new Map();
        for (const [type, route, table, key] of [['habit','habitos','habitos','nome'], ['event','agenda','agenda','titulo']]) {
          if (ctx.enabledModules.includes(route) && items.some(item => item.kind === type)) {
            for (const record of await ctx.store.list(table)) {
              if (record.ativo !== false && record.status !== 'cancelado') related.set(type + ':' + record.id, record[key]);
            }
          }
        }
        const titled = items.map(item => ({ ...item, name: item.name ?? related.get(item.kind + ':' + item.reference) }))
          .filter(item => item.name);
        const candidate = select(titled, value);
        const item = items.find(item => item.id === candidate.id);
        if (verb === 'corrigir' && item.kind === 'manual' && extra?.length && extra.length <= 150) patch({ name: extra }, item, 'checklistItems', { validate: validateActiveChecklistItem });
        else if (verb === 'cancelar' || verb === 'arquivar') { patch({ archived: true }, item, 'checklistItems'); plan.requiresConfirmation = true; }
        else if (verb === 'reativar') patch({ archived: false }, item, 'checklistItems', { validate: validateActiveChecklistItem });
        else if (verb === 'reagendar') {
          if (item.kind !== 'manual' || !extra) throw new UserError('Informe o prazo de um item avulso. Reagende vínculos no módulo de origem.');
          patch({ due: date(extra, ctx.today) }, item, 'checklistItems', { validate: validateActiveChecklistItem });
        } else if (verb === 'concluir' || verb === 'reabrir') {
          const day = date(extra, ctx.today);
          if (day > ctx.today) throw new UserError('Escolha hoje ou um dia anterior.');
          if (item.kind === 'manual') mark('checklistMarks', 'item', item.id, day, verb === 'concluir');
          else if (!ctx.planner.canCommitMixed) throw new UserError('Use a tela do checklist ou a prévia autenticada para concluir um item vinculado.');
          else if (item.kind === 'habit') await prepareLegacy(ctx, { type: 'habit', name: candidate.name, day, reference: item.reference, clear: verb === 'reabrir', guardHabit: true }, plan);
          else {
            if (extra) throw new UserError('A data da conclusão segue o compromisso vinculado.');
            await prepareLegacy(ctx, { type: 'event-change', verb, detail: candidate.name, reference: item.reference }, plan);
          }
        } else throw new UserError('Informe o novo título do item.');
      } else throw new UserError('Informe o nome e o item com |. Se o item é vinculado, altere a situação pela origem.');
    }
  }
  plan.steps.push(verb + ' ' + target + (title ? ' · ' + title : '') + (target === 'checklist' && value && ['cancelar', 'arquivar', 'reativar'].includes(verb) ? ' · ' + value : ''));
}
