import { UserError } from '../errors.js';
import { normalize, nextDay } from '../domain.js';
import { lifeFields } from '../life/operations.js';

const uuid = () => crypto.randomUUID();
const create = (kind, fields) => ({ kind, id: uuid(), before: null, fields });
const update = (kind, row, fields) => ({ kind, id: row.id, before: row, fields });
const days = { hoje: 0, amanha: 1 };
const frequencies = { diariamente: 'diaria', semanalmente: 'semanal', mensalmente: 'mensal' };

export function parseOperation(text) {
  let match;
  if (match = text.match(/^registrar hidrata[çc][ãa]o\s+(\d+)\s*ml$/iu)) return { type: 'hydration', volume: match[1] };
  if (match = text.match(/^registrar reflex[ãa]o\s*:\s*(.+)$/iu)) return { type: 'reflection', note: match[1] };
  if (match = text.match(/^registrar despesa\s+([0-9]+(?:[.,]\d{1,2})?)\s*reais?\s*:\s*(.+)$/iu)) return { type: 'expense', amount: match[1].replace(',', '.'), name: match[2] };
  if (match = text.match(/^atualizar leitura\s*:\s*(.+?)\s+p[áa]gina\s+(\d+)$/iu)) return { type: 'reading', name: match[1], page: Number(match[2]) };
  if (match = text.match(/^concluir autocuidado\s*:\s*(.+)$/iu)) return { type: 'finish-care', name: match[1] };
  if (match = text.match(/^concluir compromisso\s*:\s*(.+)$/iu)) return { type: 'event', name: match[1] };
  if (match = text.match(/^planejar autocuidado\s*:\s*(.+?)\s+(hoje|amanh[ãa])\s+[àa]s\s+(\d{1,2})(?:h|:)(\d{2})?(?:\s+(diariamente|semanalmente|mensalmente))?$/iu)) {
    const hour = Number(match[3]), minute = Number(match[4] ?? 0);
    if (hour > 23 || minute > 59 || (text.includes(':') && /\d:$/.test(text))) throw new UserError('Informe um horário válido.');
    return { type: 'routine', name: match[1], offset: days[normalize(match[2])], time: [hour,minute].map(n => String(n).padStart(2,'0')).join(':'),
      frequency: frequencies[match[5]?.toLowerCase()] ?? 'nenhuma' };
  }
  return null;
}

function moduleEnabled(ctx, route) {
  if (!ctx.enabledModules.includes(route)) throw new UserError('O módulo necessário está desativado.');
}

export async function prepareBatch(ctx, input) {
  const parts = input.split(/\s*;\s*|\n+/).map(part => part.trim()).filter(Boolean);
  if (!parts.length || parts.length > 8) throw new UserError('Envie de 1 a 8 operações separadas por ponto e vírgula.');
  if (new Set(parts.map(normalize)).size !== parts.length) throw new UserError('Há comandos repetidos na mesma mensagem.');
  const specs = parts.map(parseOperation);
  if (specs.some(action => !action)) throw new UserError('Há comandos que a Aurora ainda não entende. Nenhuma operação foi executada.');
  const plan = { id: uuid(), requiresConfirmation: false, steps: [], changes: [] };
  for (const action of specs) {
    switch (action.type) {
      case 'hydration': {
        moduleEnabled(ctx, 'fitness');
        plan.steps.push('Registrar ' + action.volume + ' ml de hidratação');
        plan.changes.push(create('hidratacao', await lifeFields('hidratacao', { name: 'Hidratação', date: ctx.today, volume: action.volume })));
        break;
      }
      case 'reflection': {
        moduleEnabled(ctx, 'pessoal');
        plan.requiresConfirmation = true;
        plan.steps.push('Guardar reflexão privada');
        plan.changes.push(create('diario', await lifeFields('diario', {
          name: 'Reflexão da Aurora', type: 'reflexao', date: ctx.today, mood: 'sem_registro', note: action.note,
        })));
        break;
      }
      case 'expense': {
        moduleEnabled(ctx, 'financeiro');
        plan.requiresConfirmation = true;
        plan.steps.push('Registrar despesa de R$ ' + action.amount);
        plan.changes.push(create('movimentacoes', await lifeFields('movimentacoes', {
          name: action.name, type: 'despesa', date: ctx.today, value: action.amount, recurring: 'nenhuma', status: 'realizado',
        })));
        break;
      }
      case 'reading': {
        moduleEnabled(ctx, 'biblioteca');
        const books = (await ctx.planner.list('books')).filter(row => row.kind === 'livro' && normalize(row.name) === normalize(action.name));
        if (books.length !== 1) throw new UserError('Identifique um único livro pelo título exato.');
        const [book] = books;
        if (book.pages && action.page > book.pages) throw new UserError('A página excede o total do livro.');
        plan.steps.push('Atualizar página de leitura');
        plan.changes.push(update('books', book, { current: action.page }));
        break;
      }
      case 'routine': {
        moduleEnabled(ctx, 'beleza');
        moduleEnabled(ctx, 'lembretes');
        const date = action.offset ? nextDay(ctx.today) : ctx.today;
        const care = create('cuidados', await lifeFields('cuidados', {
          name: action.name, type: 'procedimento', date, recurring: action.frequency, status: 'previsto',
        }));
        plan.requiresConfirmation = true;
        plan.steps.push('Criar rotina de autocuidado e lembrete em ' + date + ' às ' + action.time);
        plan.changes.push(care, create('reminders', { name: 'Rotina de autocuidado', date, time: action.time, frequency: action.frequency, source: 'cuidados:' + care.id }));
        break;
      }
      case 'finish-care': {
        moduleEnabled(ctx, 'beleza');
        const rows = (await ctx.planner.list('cuidados')).filter(row => row.status === 'previsto' && normalize(row.name) === normalize(action.name));
        if (rows.length !== 1) throw new UserError('Identifique uma única rotina de autocuidado prevista.');
        if (rows[0].scheduled) throw new UserError('Conclua a rotina vinculada pela tela de autocuidado para sincronizar a agenda.');
        plan.steps.push('Concluir rotina de autocuidado');
        plan.changes.push(update('cuidados', rows[0], { status: 'realizado' }));
        break;
      }
      case 'event':
        throw new UserError('Conclua esse compromisso pela agenda. Este lote local ainda não modifica registros da agenda.');
    }
  }
  return plan;
}

export async function executeBatch(planner, plan, approved = false) {
  if (plan.requiresConfirmation && !approved) throw new UserError('Confirme o plano antes de executar.');
  return planner.commitAurora(plan.id, plan.changes);
}
