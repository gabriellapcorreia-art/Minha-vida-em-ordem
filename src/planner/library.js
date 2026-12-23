import { normalize } from '../domain.js';
import { attachmentField, newPrivateDocument } from './private-attachments.js';
import { lifeFields } from '../life/operations.js';
import { editorialCard, localDay, privateCover } from '../life/highlights.js';
import { actionCard, edit, periodSwitch } from '../ui.js';
import { completedBooks, readingHabits, readingJournal, validateReadingTarget, quoteFields, patchQuote } from './reading-commands.js';
import { UserError } from '../errors.js';
import { bookProgress, bookStates, number, safeLink } from './rules.js';
import { card, list, el, line, area, select, editor, editForm, entry, required, text } from './fields.js';

const kinds = { livro: 'Livro', artigo: 'Artigo', link: 'Link', referencia: 'Referência' };
const int = value => value === '' ? null : number(value, { integer: true });

export async function library(ctx) {
  const { planner, today, saved } = ctx;
  const [items, quotes, targets, history, habits] = await Promise.all([planner.list('books'), planner.list('quotes'), planner.list('readingGoals'), planner.list('auroraHistory'), readingHabits(ctx)]);
  const documents = ctx.enabledModules.includes('documentos') ? (await planner.list('documentos')).filter(row =>
    !row.archived && (row.image || /\.(?:jpg|png)$/i.test(row.attachment ?? ''))) : [];
  const covers = new Map(documents.map(row => [row.id,row]));
  const coverField = row => {
    const choices = new Map(documents.map(doc => [doc.id,doc.name]));
    if (row?.cover && !choices.has(row.cover)) choices.set(row.cover,'Capa vinculada');
    return choices.size ? select('Capa do acervo privado','cover',choices,'Sem capa') : '';
  };
  const fields = line('Título da referência', 'name', 'text', 'required maxlength="170"') +
    select('Tipo de referência', 'kind', kinds) + select('Situação da leitura', 'state', bookStates) +
    line('Autoria ou fonte', 'author', 'text', 'maxlength="150"') + line('Gênero', 'genre', 'text', 'maxlength="100"') +
    select('Formato', 'format', { fisico: 'Físico', digital: 'Digital', audio: 'Áudio' }, 'Sem formato') + line('Link de referência', 'link', 'url') +
    line('Total de páginas', 'pages', 'number', 'min="1"') + line('Páginas lidas', 'current', 'number', 'min="0"') +
    line('Percentual informado', 'progressPercent', 'number', 'min="0" max="100" step=".1"') +
    line('Avaliação (0 a 5)', 'rating', 'number', 'min="0" max="5" step=".5"') +
    line('Data de conclusão', 'finished', 'date', 'max="' + today + '"') + area('Resenha', 'review');
  const habitsById = new Map(habits.map(row => [row.id, row.nome]));
  const habitField = row => {
    if (!ctx.enabledModules.includes('habitos')) return '';
    const choices = new Map(habitsById);
    if (row?.habitId && !choices.has(row.habitId)) choices.set(row.habitId, 'Vínculo existente');
    return select('Hábito de leitura vinculado', 'habitId', choices, 'Sem vínculo');
  };
  const uploadField = ctx.enabledModules.includes('documentos') ? (planner.canRestoreLegacy ? attachmentField('coverFile','Enviar capa privada',true) : line('Enviar capa PNG ou JPEG (até 256 KB)','coverFile','file','accept="image/png,image/jpeg"')) : '';
  async function save(data, row) {
    const pages = data.pages === '' ? null : number(data.pages, { min: 1, integer: true });
    const current = int(data.current) ?? 0;
    bookProgress(pages, current, data.state);
    const link = safeLink(data.link);
    if (data.kind === 'link' && !link) throw new UserError('Informe o endereço do link.');
    const finished = data.state === 'concluido' ? data.finished || row?.finished || today : '';
    if (finished > today) throw new UserError('Use uma data de conclusão até hoje.');
    if (data.cover && data.cover !== row?.cover && !covers.has(data.cover)) throw new UserError('Escolha uma capa do seu acervo.');
    const { coverFile, ...metadata } = data;
    const fields = { ...metadata, name: required(data.name), pages, current, link, finished,
      progressPercent: data.progressPercent === '' ? null : number(data.progressPercent, { max: 100 }),
      rating: data.rating === '' ? null : number(data.rating, { max: 5 }) };
    if (data.habitId && data.habitId !== row?.habitId && !habitsById.has(data.habitId)) throw new UserError('Escolha um hábito ativo.');
    if (Object.hasOwn(data, 'habitId')) fields.habitId = data.kind === 'livro' ? data.habitId || null : null;
    if (coverFile?.size) {
      const bookId = row?.id ?? crypto.randomUUID();
      const cover = {name:'Capa · ' + fields.name.slice(0,140),category:'Biblioteca',related:'books:' + bookId};
      const document = planner.canRestoreLegacy ? await newPrivateDocument(ctx,coverFile,cover,{photo:true}) : {
        kind:'documentos',id:crypto.randomUUID(),before:null,
        fields:await lifeFields('documentos',{...cover,date:today,file:coverFile}),
      };
      fields.cover = document.id;
      const changed = row && ['current','progressPercent','state','rating'].some(key => fields[key] !== (row[key] ?? null));
      await planner.commitAurora(crypto.randomUUID(),[
        document,
        {kind:'books',id:bookId,before:row ?? null,fields},
        ...(changed ? [readingJournal(bookId,fields,today)] : []),
      ]);
    } else if (!row) await planner.save('books', fields);
    else {
      const changed = ['current','progressPercent','state','rating'].some(key => fields[key] !== (row[key] ?? null));
      await planner.commitAurora(crypto.randomUUID(), [{ kind: 'books', id: row.id, before: row, fields },
        ...(changed ? [readingJournal(row.id, fields, today)] : [])]);
    }
    await saved('Referência salva.');
  }
  const targetsView = targets.filter(row => row.year).sort((a, b) => b.year - a.year);
  const metadata = card('Metas anuais de leitura', list(targetsView, 'Nenhuma meta anual cadastrada.', row => {
    const li = entry(String(row.year));
    const count = completedBooks(items, String(row.year), today);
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
      targets.find(row => row.year === year)?.id, validateReadingTarget);
    await saved('Meta anual salva.');
  }));
  const monthly = card('Metas mensais de leitura', list(targets.filter(row => row.month).sort((a,b) => b.month.localeCompare(a.month)),
    'Nenhuma meta mensal cadastrada.', row => {
      const node = entry(row.month);
      const done = completedBooks(items, row.month, today);
      node.append(el('p', done + ' de ' + row.target + ' livros concluídos'));
      return node;
    }), editor(line('Mês da meta de leitura', 'month', 'month', 'required') +
      line('Quantidade mensal de livros', 'target', 'number', 'required min="1"'), 'Salvar meta mensal',
    { month: today.slice(0, 7) }, async data => {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month)) throw new UserError('Informe um mês válido.');
      await planner.save('readingGoals', { month: data.month, target: number(data.target, { min: 1, integer: true }) },
        targets.find(row => row.month === data.month)?.id, validateReadingTarget);
      await saved('Meta mensal salva.');
    }));
  const reading = items.filter(row => row.state === 'leitura' && row.kind === 'livro');
  const shelf = el('ul',null,'reading-shelf');
  for (const book of reading.slice(0,4)) {
    const tile = el('li');
    const cover = privateCover(ctx,covers.get(book.cover),'Capa de ' + book.name);
    const spine = el('span',book.name,'book-spine');
    const open = el('button',null,'quiet reading-open');
    open.type = 'button';
    open.setAttribute('aria-label','Abrir livro ' + book.name);
    open.append(cover ?? spine);
    if (cover) open.append(el('strong',book.name));
    open.onclick = () => {
      state = 'leitura';
      search.value = '';
      filter.select(state);
      applyFilters();
      document.getElementById('biblioteca-item-' + book.id)?.focus();
    };
    tile.append(open);
    if (book.author) tile.append(el('small',book.author));
    if (book.rating != null) tile.append(el('small','★ ' + Number(book.rating).toLocaleString('pt-BR') + ' de 5','reading-rating'));
    const percentage = book.progressPercent ?? bookProgress(book.pages,book.current,book.state);
    if (percentage != null) {
      const progress = el('progress');
      progress.max = 100;
      progress.value = percentage;
      progress.setAttribute('aria-label','Progresso de ' + book.name);
      tile.append(progress,el('small',percentage.toLocaleString('pt-BR') + '% lido','reading-progress'));
    }
    shelf.append(tile);
  }
  const feature = editorialCard('Minha estante','biblioteca',reading.length ? shelf :
    el('p','Adicione um livro e marque como “Em leitura” para vê-lo na estante.','muted'));
  const targetsPanel = card('Objetivos de leitura',edit('Metas anuais e mensais',el('div')));
  targetsPanel.querySelector('details > div').append(metadata,monthly);
  const stateCards = Object.entries(bookStates).map(([state,label]) => [state,card(label,
      list(items.filter(row => row.state === state), 'Nenhuma referência nesta situação.', row => {
        const node = entry(row.name);
        node.id = 'biblioteca-item-' + row.id;
        node.tabIndex = -1;
        node.dataset.readingSearch = normalize([row.name,row.author,row.genre].filter(Boolean).join(' '));
        if (row.state !== 'leitura') {
          const cover = privateCover(ctx,covers.get(row.cover),'Capa de ' + row.name);
          if (cover) {
            cover.classList.add('reference-cover');
            node.append(cover);
          }
        }
        const percentage = row.state === 'concluido' ? 100 : row.progressPercent ?? bookProgress(row.pages, row.current, row.state);
        node.append(el('p', [kinds[row.kind], row.author, row.genre, row.format, row.current + (row.pages ? '/' + row.pages : '') + ' páginas',
          percentage == null ? null : percentage + '%', row.rating == null ? null : row.rating.toLocaleString('pt-BR') + ' de 5', localDay(row.finished)].filter(Boolean).join(' · ')),
        el('p', row.review));
        if (row.link) {
          const link = el('a', 'Abrir referência');
          link.href = safeLink(row.link);
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          node.append(link);
        }
        const timeline = history.filter(item => item.action === 'book_progress' && item.target === row.id).slice(-8).reverse();
        if (timeline.length) node.append(list(timeline, '', item => {
          const li = entry();
          li.append(el('p', [localDay(item.effective), item.correction && 'Correção', item.pages == null ? '' : item.pages + ' páginas',
            item.percent == null ? '' : item.percent + '% informado', item.readingMinutes ? item.readingMinutes + ' min' : '', bookStates[item.state]].filter(Boolean).join(' · ')));
          return li;
        }));
        if (row.habitId) node.append(el('p', habitsById.get(row.habitId) ?? 'Hábito vinculado'));
        node.append(editForm('Editar referência', fields + habitField(row) + coverField(row) + uploadField, 'Salvar referência', row, data => save(data, row)),
          list(quotes.filter(item => item.book === row.id && !item.archived), 'Sem citações.', quote => {
            const li = entry();
            const saveQuote = async fields => {
              await planner.commitAurora(crypto.randomUUID(),patchQuote(row,quote,fields,today),[],[{kind:'books',before:row}]);
              await saved(fields.archived ? 'Citação arquivada.' : 'Citação corrigida.');
            };
            li.append(el('blockquote', quote.text), el('small', quote.page ? 'Página ' + quote.page : ''),
              editForm('Corrigir citação',area('Texto corrigido','text') + line('Página corrigida','page','number','min="1"'),
                'Salvar citação corrigida',quote,data => saveQuote(quoteFields(row,data.text,data.page))),
              editForm('Arquivar citação','','Confirmar arquivo da citação',quote,() => saveQuote({archived:true})));
            return li;
          }),
          editForm('Nova citação', area('Texto da citação', 'quote') + line('Página da citação', 'page', 'number', 'min="1"'),
            'Guardar citação', {}, async data => {
              const changes = patchQuote(row,null,quoteFields(row,required(data.quote),data.page),today);
              await planner.commitAurora(crypto.randomUUID(),changes,[],[{kind:'books',before:row}]);
              await saved('Citação guardada.');
            }));
        return node;
      }))]);
  let state = 'todos';
  const search = el('input');
  search.type = 'search';
  const searchLabel = el('label','Buscar livro, autor ou gênero','library-search');
  searchLabel.append(search);
  const status = el('p',null,'muted');
  status.setAttribute('role','status');
  status.hidden = true;
  function applyFilters() {
    const term = normalize(search.value);
    let matches = 0;
    for (const [key,panel] of stateCards) {
      const rows = [...panel.querySelectorAll(':scope > ul > li')];
      for (const row of rows) row.hidden = Boolean(term && !row.dataset.readingSearch?.includes(term));
      const visible = rows.filter(row => !row.hidden).length;
      panel.hidden = (state !== 'todos' && key !== state) || Boolean(term && !visible);
      if (!panel.hidden) matches += visible;
    }
    status.textContent = matches === 1 ? '1 referência encontrada' : matches ? matches + ' referências encontradas' : 'Nenhuma referência encontrada.';
    status.hidden = !term;
  }
  search.oninput = applyFilters;
  const filter = periodSwitch([['todos','Todas'],...Object.entries(bookStates)],'Filtrar estante','todos',value => {
    state = value;
    applyFilters();
  });
  filter.group.classList.add('reading-filters');
  return [feature,actionCard('Nova referência','Adicionar à biblioteca',editor(fields + habitField() + coverField() + uploadField, 'Adicionar referência', {}, data => save(data))),
    targetsPanel,card('Meu catálogo',searchLabel,filter.group,status),...stateCards.map(([,panel]) => panel)];
}
