import { UserError } from '../errors.js';
import { normalize } from '../domain.js';
import { bookProgress, bookStates, number } from './rules.js';

const words = { uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, dez: 10, vinte: 20 };
const count = value => words[value] ?? Number(value);

export function readingCommand(text) {
  const input = normalize(text).replace(/[.!?]$/, '');
  const total = /^quantos livros (?:ja )?li (este ano|este mes|neste mes)$/.exec(input);
  if (total) return { type: 'reading-local', verb: 'count', monthly: total[1] !== 'este ano' };
  const target = /^(definir|consultar) meta de leitura\s*:\s*(\d{4}(?:-(?:0[1-9]|1[0-2]))?)(?:\s*\|\s*(\d+))?$/.exec(input);
  if (target) return { type: 'reading-local', verb: target[1] + ' meta', period: target[2], target: target[3] };
  const session = /^li por\s+(\d+)\s+minutos?(?:\s+de\s+(.+?))?\s+hoje$/u.exec(input);
  if (session) return { type: 'reading-local', verb: 'session', minutes: Number(session[1]), title: session[2] };
  const pages = /^li\s+(\d+|uma|duas|tres|quatro|cinco|dez|vinte)\s+paginas?(?:\s+de\s+(.+?))?\s+hoje$/u.exec(input);
  if (pages) return { type: 'reading-local', verb: 'increment', pages: count(pages[1]), title: pages[2] };
  const percent = /^estou em\s+(\d+(?:[.,]\d+)?)\s*%\s+do livro(?:\s+(.+))?$/u.exec(input);
  if (percent) return { type: 'reading-local', verb: 'percent', percent: Number(percent[1].replace(',', '.')), title: percent[2] };
  const finish = /^terminei esse livro e dou\s+(\d+|uma|duas|tres|quatro|cinco)\s+estrelas?$/u.exec(input);
  if (finish) return { type: 'reading-local', verb: 'finish', rating: count(finish[1]) };
  const habit = /^vincular h[áa]bito de leitura\s*:\s*(.+?)\s*\|\s*(.+)$/iu.exec(text);
  if (habit) return { type: 'reading-local', verb: 'link-habit', title: habit[1].trim(), value: habit[2].trim() };
  const existing = /^(cadastrar|consultar|selecionar|pausar|retomar|abandonar|corrigir)\s+livro\s*:\s*(.+)$/iu.exec(text);
  if (existing) {
    const [title, value] = existing[2].split('|').map(item => item.trim());
    return { type: 'reading-local', verb: normalize(existing[1]), title, value };
  }
  return null;
}

export async function readingHabits(ctx) {
  if (!ctx.enabledModules.includes('habitos')) return [];
  return (await ctx.store.list('habitos')).filter(row => row.ativo !== false);
}

export function completedBooks(books, period, today) {
  return new Set(books.filter(row => row.kind === 'livro' && row.state === 'concluido' &&
    row.finished?.startsWith(period + '-') && row.finished <= today).map(row => row.id)).size;
}

export function validateReadingTarget(row, collection) {
  if (collection('readingGoals').some(item => item.id !== row.id &&
      (row.month ? item.month === row.month : item.year === row.year))) {
    throw new UserError('Já existe uma meta para esse período. Atualize a página e tente novamente.');
  }
}

export function readingJournal(id, fields, today) {
  return { kind: 'auroraHistory', silent: true, id: crypto.randomUUID(), before: null, fields: {
    action: 'book_progress', target: id, date: new Date().toISOString(), effective: today,
    ...(fields.current !== undefined && { pages: fields.current }),
    ...(fields.progressPercent != null && { percent: fields.progressPercent }),
    ...(fields.state && { state: fields.state }),
    ...(fields.rating != null && { rating: fields.rating }),
    ...(fields.readingMinutes != null && { readingMinutes: fields.readingMinutes }),
    ...(fields.correction && { correction: true }),
  } };
}

export async function prepareReading(ctx, action, plan) {
  if (!ctx.enabledModules.includes('biblioteca')) throw new UserError('Ative Biblioteca para registrar leitura.');
  const data = new Map((await ctx.planner.list('books')).map(row => [row.id, row]));
  for (const patch of plan.changes.filter(row => row.kind === 'books')) data.set(patch.id,
    { ...data.get(patch.id), ...patch.fields, id: patch.id });
  const books = [...data.values()].filter(row => row.kind === 'livro');
  const result = value => (plan.reads ??= []).push(value);
  if (action.verb === 'count' || action.verb === 'consultar meta') {
    const period = action.period ?? ctx.today.slice(0, action.monthly ? 7 : 4);
    const complete = completedBooks(books, period, ctx.today);
    if (action.verb === 'count') result(complete + ' livro(s) concluído(s) em ' + period + '.');
    else {
      const targets = await ctx.planner.list('readingGoals');
      const target = targets.find(row => row.month === period || String(row.year) === period);
      result(target ? complete + ' de ' + target.target + ' livros concluídos em ' + period + '.' :
        complete + ' livro(s) concluído(s) em ' + period + ' · Sem meta cadastrada.');
    }
    return;
  }
  if (action.verb === 'definir meta') {
    const year = number(action.period.slice(0,4), { min: 1900, max: 9999, integer: true });
    const fields = { ...(action.period.length === 4 ? { year } : { month: action.period }),
      target: number(action.target ?? '', { min: 1, integer: true }) };
    const targets = await ctx.planner.list('readingGoals');
    const before = targets.find(row => row.month === action.period || String(row.year) === action.period) ?? null;
    if (before?.target === fields.target) {
      result('A meta de leitura em ' + action.period + ' já está definida.');
      return;
    }
    plan.requiresConfirmation ||= Boolean(before);
    plan.changes.push({ kind: 'readingGoals', id: before?.id ?? crypto.randomUUID(), before, fields,
      validate: validateReadingTarget });
    plan.steps.push('Meta de leitura em ' + action.period + ' · ' + (before ? before.target + ' → ' : '') + fields.target + ' livro(s)');
    return;
  }
  const named = action.title && books.filter(row => normalize(row.name) === normalize(action.title));
  if (action.verb === 'cadastrar') {
    if (!action.title || action.title.length > 170 || named.length) throw new UserError('Confira o título. Um livro igual pode já estar cadastrado.');
    plan.changes.push({ kind: 'books', id: crypto.randomUUID(), before: null, fields: { name: action.title, kind: 'livro',
      state: 'desejado', author: action.value ?? '', pages: null, current: 0, progressPercent: null, finished: '', link: '', review: '' },
      validate: (row,list) => {
        if (list('books').some(book => book.kind === 'livro' && normalize(book.name) === normalize(row.name))) throw new UserError('Já existe um livro com esse título.');
      },
    });
    plan.steps.push('Cadastrar livro · ' + action.title);
    return;
  }
  const byContext = !named && ctx.currentBook ? books.filter(row => row.id === ctx.currentBook && row.state === 'leitura') : [];
  const candidates = named || (byContext.length ? byContext : books.filter(row => row.state === 'leitura'));
  if (candidates.length !== 1) throw new UserError('Identifique um único livro pelo título. Nenhum progresso foi registrado.');
  const [book] = candidates;
  plan.bookContext = book.id;
  if (action.verb === 'selecionar') {
    result('Livro selecionado · ' + book.name);
    return;
  }
  if (action.verb === 'link-habit') {
    const matches = (await readingHabits(ctx)).filter(row => normalize(row.nome) === normalize(action.value));
    if (matches.length !== 1) throw new UserError('Informe o nome exato de um único hábito ativo.');
    const [habit] = matches;
    if (book.habitId === habit.id) {
      result('O vínculo com ' + habit.nome + ' já está salvo.');
      return;
    }
    plan.changes.push({ kind: 'books', id: book.id, before: book, fields: { habitId: habit.id } });
    plan.steps.push('Vincular ' + book.name + ' ao hábito ' + habit.nome);
    return;
  }
  if (action.verb === 'consultar') {
    result([book.name, bookStates[book.state], book.current + ' páginas registradas', book.progressPercent == null ? '' : book.progressPercent + '% informado'].filter(Boolean).join(' · '));
    return;
  }
  let fields;
  if (action.verb === 'increment' || action.verb === 'corrigir') {
    const current = action.verb === 'corrigir' ? number(action.value ?? '', { integer: true }) :
      (book.current ?? 0) + number(action.pages, { min: 1, integer: true });
    bookProgress(book.pages, current, book.state);
    fields = { current, progressPercent: null, ...(action.verb === 'corrigir' && { correction: true }) };
  } else if (action.verb === 'session') {
    const minutes = number(action.minutes, { min: 1, max: 1440, integer: true });
    const history = await ctx.planner.list('auroraHistory');
    if (history.some(row => row.action === 'book_progress' && row.target === book.id && row.effective === ctx.today && row.readingMinutes === minutes)) {
      throw new UserError('Já existe uma sessão com essa duração para o livro neste dia.');
    }
    plan.changes.push({ ...readingJournal(book.id, { readingMinutes: minutes }, ctx.today), silent: false });
    plan.steps.push('Registrar ' + minutes + ' min de leitura · ' + book.name);
    return;
  } else if (action.verb === 'percent') {
    fields = { progressPercent: number(action.percent, { max: 100 }) };
  } else if (action.verb === 'finish') {
    if (book.state === 'concluido') throw new UserError('Este livro já está concluído.');
    fields = { state: 'concluido', finished: ctx.today, rating: number(action.rating, { min: 1, max: 5 }) };
  } else {
    const state = { retomar: 'leitura', pausar: 'pausado', abandonar: 'abandonado' }[action.verb];
    if (!state) throw new UserError('Operação de leitura indisponível.');
    fields = { state, finished: '' };
  }
  const { correction, ...saved } = fields;
  plan.changes.push({ kind: 'books', id: book.id, before: book, fields: saved }, readingJournal(book.id, fields, ctx.today));
  plan.steps.push('Atualizar leitura · ' + book.name);
}
