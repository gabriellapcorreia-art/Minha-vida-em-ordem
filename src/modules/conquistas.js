import { countText } from '../domain.js';
import { achievementLinks, achievementRetrospective } from '../planner/achievement-commands.js';
import { UserError } from '../errors.js';
import { select } from '../planner/fields.js';
import { el, form, card, actionCard, list, edit, values, required, photo } from '../ui.js';
import { title, category, line, area, file, optional, newest, brDay, entry } from './fields.js';

export function jarIllustration(rows, highlighted) {
  const illustration = el('div',null,'achievement-jar jar-illustration');
  illustration.setAttribute('aria-hidden','true');
  const graphic = document.createElementNS('http://www.w3.org/2000/svg','svg');
  graphic.setAttribute('viewBox','0 0 150 110');
  graphic.innerHTML = `
    <path class="jar-glass" d="M48 23h54v8l8 8c5 5 6 10 6 17v30c0 13-9 18-22 18H56c-13 0-22-5-22-18V56c0-7 1-12 6-17l8-8z"/>
    <rect class="jar-lid" x="44" y="13" width="62" height="12" rx="5"/>
    <path class="jar-shine" d="M44 57v24c0 6 1 9 4 12m-3-43v2m10-34h40m12 20c3 4 4 8 4 16"/>
    <path class="jar-sparkle" d="M20 40q0 7-7 7 7 0 7 7 0-7 7-7-7 0-7-7Zm112-19q0 4-4 4 4 0 4 5 0-5 5-5-5 0-5-4Z"/>
  `;
  const slots = [[52,86,-12],[73,85,10],[91,83,-8],[62,71,13],[86,66,-16],[53,56,9],[96,53,14],[74,49,-10]];
  const ordered = [...rows].sort((a,b) => Number(b.id === highlighted) - Number(a.id === highlighted) ||
    (b.data_conquista || '').localeCompare(a.data_conquista || ''));
  for (const [index,row] of ordered.slice(0,slots.length).entries()) {
    const [x,y,angle] = slots[index];
    const position = document.createElementNS(graphic.namespaceURI,'g');
    position.setAttribute('transform','translate(' + x + ' ' + y + ') rotate(' + angle + ')');
    const paper = document.createElementNS(graphic.namespaceURI,'path');
    paper.setAttribute('d','M-9-5H5l4 4v6H-9z');
    paper.classList.add('jar-paper');
    if (row.id === highlighted) paper.classList.add('jar-paper-new');
    position.append(paper);
    graphic.append(position);
  }
  illustration.append(graphic);
  return illustration;
}

export async function achievements(ctx) {
  const { store: db, today, saved } = ctx;
  const rows = await db.list('conquistas');
  const capable = Boolean(ctx.planner?.canCommitMixed);
  const links = capable ? await achievementLinks(ctx) : new Map();
  const choices = new Map([...links].map(([key, row]) => [key, row.label + ' · ' + row.name]));
  const effects = ctx.profile?.preferencias?.celebracoes !== false;
  const editor = row => {
    const previous = row?.vinculo_tipo && row.vinculo_id ? row.vinculo_tipo + ':' + row.vinculo_id : '';
    const available = new Map(choices);
    if (previous && !available.has(previous)) available.set(previous, 'Vínculo existente');
    let pendingPhoto;
    let pendingPath;
    return values(form(title + category + line('Data', 'data_conquista', 'date', 'required max="' + today + '"') +
      area('Descrição', 'descricao') + area('Reflexão', 'reflexao') + file +
      (row?.foto_path ? '<label class="check"><input type="checkbox" name="removePhoto"> Remover foto atual</label>' : '') +
      (capable ? select('Vincular a', 'reference', available, 'Sem vínculo') : ''),
    row ? 'Salvar conquista' : 'Guardar conquista', async data => {
      const payload = {
        titulo: required(data.titulo), categoria: optional(data.categoria) ?? 'Pessoal',
        data_conquista: data.data_conquista, descricao: optional(data.descricao), reflexao: optional(data.reflexao),
      };
      if (!data.data_conquista || data.data_conquista > today) throw new UserError('Escolha uma data até hoje.');
      if (capable) {
        const linked = data.reference && links.get(data.reference);
        if (data.reference && !linked && data.reference !== previous) throw new UserError('O vínculo selecionado não está disponível.');
        payload.vinculo_tipo = linked?.kind ?? (data.reference === previous ? row?.vinculo_tipo : null) ?? null;
        payload.vinculo_id = linked?.id ?? (data.reference === previous ? row?.vinculo_id : null) ?? null;
      }
      if (data.removePhoto && data.foto.size) throw new UserError('Escolha remover a foto ou enviar uma substituta.');
      if (data.removePhoto && row?.foto_path) payload.foto_path = null;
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
    }), row ? { ...row, reference: row.vinculo_tipo && row.vinculo_id ? row.vinculo_tipo + ':' + row.vinculo_id : '' }
      : { data_conquista: today, categoria: 'Pessoal' });
  };
  const memories = el('div');
  memories.setAttribute('aria-live', 'polite');
  const weekAnchor = new Date(today + 'T12:00Z');
  weekAnchor.setUTCDate(weekAnchor.getUTCDate() - (weekAnchor.getUTCDay() + 6) % 7);
  const weekStart = weekAnchor.toISOString().slice(0,10);
  let currentSelection = [];
  function draw(period = '', weekly = false) {
    const candidates = weekly ? rows.filter(row => row.data_conquista >= weekStart && row.data_conquista <= today) : rows;
    const { selection, categories } = achievementRetrospective(candidates, period);
    currentSelection = selection;
    const summary = el('ul');
    for (const [label, count] of categories) summary.append(el('li', label + ' · ' + count));
    memories.replaceChildren(el('p', countText(selection.length,'conquista registrada','conquistas registradas')), ...(categories.length ? [summary] : []),
      list(newest(selection, 'data_conquista'),
      period || weekly ? 'Nenhuma conquista no período.' : 'Guarde sua primeira conquista.', row => {
      const node = entry();
      node.id = 'conquista-' + row.id;
      node.tabIndex = -1;
      if (effects && row.id === ctx.highlight) {
        node.classList.add('celebrate');
        const paper = el('span', null, 'pote-papel');
        paper.setAttribute('aria-hidden', 'true');
        node.append(paper);
      }
      const origin = links.get(row.vinculo_tipo + ':' + row.vinculo_id);
      node.append(photo(db, 'fotos-conquistas', row.foto_path, 'Foto da conquista ' + row.titulo, 'photo'),
        el('h3', row.titulo), el('p', brDay(row.data_conquista) + ' · ' + row.categoria, 'muted'),
        el('p', row.descricao), el('p', row.reflexao),
        ...(origin ? [el('p', origin.label + ' · ' + origin.name)] : []), edit('Editar conquista', editor(row)));
      if (capable) node.append(edit('Arquivar conquista', form('', 'Confirmar arquivamento', async () => {
        await db.update('conquistas', row.id, { arquivado: true });
        await saved('Conquista arquivada.');
      })));
      return node;
    }, 'entries grid'));
  }
  draw();
  const filter = form(line('Ano ou mês', 'period', 'text', 'placeholder="2027 ou 2027-03"'), 'Filtrar conquistas', data => {
    if (data.period && !/^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(data.period)) throw new UserError('Use AAAA ou AAAA-MM.');
    draw(data.period);
  });
  const settings = values(form('<label class="check"><input type="checkbox" name="effects"> Animar ao guardar</label>',
    'Salvar celebração', async data => {
      const [profile] = await db.list('perfil');
      const updated = await db.profile({ preferencias: { ...profile?.preferencias, celebracoes: Boolean(data.effects) } });
      await ctx.profileSaved(updated);
    }), { effects });
  const visible = rows.filter(row => !row.arquivado);
  const illustration = jarIllustration(visible,effects ? ctx.highlight : undefined);
  const weekly = el('button','Lembrar esta semana','quiet');
  weekly.type = 'button';
  weekly.onclick = () => draw('',true);
  const memoriesCard = card('Memórias guardadas',weekly,edit('Escolher período',filter),memories);
  const open = el('button','Abrir meu pote','quiet');
  open.type = 'button';
  open.onclick = () => {
    const heading = memoriesCard.querySelector('h2');
    heading.tabIndex = -1;
    heading.focus();
  };
  const surprise = el('button','Revisitar uma conquista','quiet');
  surprise.type = 'button';
  surprise.onclick = () => {
    if (!currentSelection.length) draw();
    const row = currentSelection[Math.floor(Math.random() * currentSelection.length)];
    if (row) document.getElementById('conquista-' + row.id)?.focus();
  };
  const actions = el('div',null,'jar-actions');
  actions.append(open,...(visible.length ? [surprise] : []));
  const pot = card('Sua coleção',illustration,
    el('p',visible.length ? visible.length + (visible.length === 1 ? ' conquista guardada' : ' conquistas guardadas') : 'Guarde uma lembrança que você quer revisitar.'),actions);
  pot.classList.add('achievement-feature');
  const create = actionCard('Nova conquista','Registrar conquista',editor());
  if (ctx.openAchievementEditor) create.querySelector('details').open = true;
  const preferences = actionCard('Celebração do pote','Preferências de animação',settings);
  preferences.classList.add('achievement-preferences');
  return [pot,create,memoriesCard,preferences,
    ...(capable ? [card('Conquistas arquivadas', list(rows.filter(row => row.arquivado), 'Nenhuma conquista arquivada.', row => {
      const node = entry(row.titulo);
      node.append(form('', 'Reativar conquista', async () => {
        await db.update('conquistas', row.id, { arquivado: false });
        await saved('Conquista reativada.');
      }));
      return node;
    }))] : [])];
}
