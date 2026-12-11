import { UserError } from '../errors.js';
import { bookProgress, bookStates, number, safeLink } from './rules.js';
import { card, list, el, line, area, select, editor, editForm, entry, required, text } from './fields.js';

const kinds = { livro: 'Livro', artigo: 'Artigo', link: 'Link', referencia: 'Referência' };
const int = value => value === '' ? null : number(value, { integer: true });

export async function library(ctx) {
  const { planner, today, saved } = ctx;
  const [items, quotes, targets] = await Promise.all([planner.list('books'), planner.list('quotes'), planner.list('readingGoals')]);
  const fields = line('Título da referência', 'name', 'text', 'required maxlength="170"') +
    select('Tipo de referência', 'kind', kinds) + select('Situação da leitura', 'state', bookStates) +
    line('Autoria ou fonte', 'author', 'text', 'maxlength="150"') + line('Link de referência', 'link', 'url') +
    line('Total de páginas', 'pages', 'number', 'min="1"') + line('Páginas lidas', 'current', 'number', 'min="0"') +
    line('Avaliação (0 a 5)', 'rating', 'number', 'min="0" max="5" step=".5"') +
    line('Data de conclusão', 'finished', 'date', 'max="' + today + '"') + area('Resenha', 'review');
  async function save(data, row) {
    const pages = data.pages === '' ? null : number(data.pages, { min: 1, integer: true });
    const current = int(data.current) ?? 0;
    bookProgress(pages, current, data.state);
    const link = safeLink(data.link);
    if (data.kind === 'link' && !link) throw new UserError('Informe o endereço do link.');
    const finished = data.state === 'concluido' ? data.finished || row?.finished || today : '';
    if (finished > today) throw new UserError('Use uma data de conclusão até hoje.');
    await planner.save('books', { ...data, name: required(data.name), pages, current, link, finished,
      rating: data.rating === '' ? null : number(data.rating, { max: 5 }) }, row?.id);
    await saved('Referência salva.');
  }
  const targetsView = [...targets].sort((a, b) => b.year - a.year);
  const metadata = card('Metas anuais de leitura', list(targetsView, 'Nenhuma meta anual cadastrada.', row => {
    const li = entry(String(row.year));
    const count = items.filter(item => item.kind === 'livro' && item.state === 'concluido' && item.finished.startsWith(String(row.year) + '-')).length;
    const progress = el('progress');
    progress.max = row.target;
    progress.value = Math.min(count, row.target);
    progress.setAttribute('aria-label', 'Progresso de leitura em ' + row.year);
    li.append(el('p', count + ' de ' + row.target + ' livros concluídos'), progress);
    return li;
  }), editor(line('Ano', 'year', 'number', 'required min="1900" max="9999"') +
    line('Quantidade de livros', 'target', 'number', 'required min="1"'), 'Salvar meta anual',
  { year: today.slice(0, 4) }, async data => {
    const year = number(data.year, { min: 1900, max: 9999, integer: true });
    await planner.save('readingGoals', { year, target: number(data.target, { min: 1, integer: true }) },
      targets.find(row => row.year === year)?.id, (row, rows) => {
        if (rows('readingGoals').some(item => item.id !== row.id && item.year === row.year)) {
          throw new UserError('Já existe uma meta para esse ano. Atualize a página e tente novamente.');
        }
      });
    await saved('Meta anual salva.');
  }));
  return [card('Nova referência', editor(fields, 'Adicionar referência', {}, data => save(data))), metadata,
    ...Object.entries(bookStates).map(([state, label]) => card(label,
      list(items.filter(row => row.state === state), 'Nenhuma referência nesta situação.', row => {
        const node = entry(row.name);
        const percentage = bookProgress(row.pages, row.current, row.state);
        node.append(el('p', [kinds[row.kind], row.author, row.current + (row.pages ? '/' + row.pages : '') + ' páginas',
          percentage == null ? null : percentage + '%', row.rating == null ? null : row.rating + '/5', row.finished].filter(Boolean).join(' · ')),
        el('p', row.review));
        if (row.link) {
          const link = el('a', 'Abrir referência');
          link.href = safeLink(row.link);
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          node.append(link);
        }
        node.append(editForm('Editar referência', fields, 'Salvar referência', row, data => save(data, row)),
          list(quotes.filter(item => item.book === row.id), 'Sem citações.', quote => {
            const li = entry();
            li.append(el('blockquote', quote.text), el('small', quote.page ? 'Página ' + quote.page : ''));
            return li;
          }),
          editForm('Nova citação', area('Texto da citação', 'quote') + line('Página da citação', 'page', 'number', 'min="1"'),
            'Guardar citação', {}, async data => {
              const page = int(data.page);
              if (page !== null && (page < 1 || (row.pages && page > row.pages))) throw new UserError('Informe uma página dentro da referência.');
              await planner.save('quotes', { book: row.id, text: required(data.quote), page });
              await saved('Citação guardada.');
            }));
        return node;
      }))),
  ];
}
