import { dayInZone, localDateTime, toInstant, statusLabels, parseCommand, normalize } from './domain.js';
import { el, form, card, list, edit, values, required, checkbox, photo } from './ui.js';

const line = (label, name, type = 'text', options = '') =>
  '<label>' + label + '<input name="' + name + '" type="' + type + '" ' + options + '></label>';
const area = (label, name) => '<label>' + label + '<textarea name="' + name + '" maxlength="2000"></textarea></label>';
const file = line('Foto (JPEG, PNG ou WebP)', 'foto', 'file', 'accept="image/jpeg,image/png,image/webp"');
const title = line('Título', 'titulo', 'text', 'required maxlength="150"');
const name = line('Nome', 'nome', 'text', 'required maxlength="150"');
const category = line('Categoria', 'categoria', 'text', 'maxlength="80"');
const entry = title => {
  const node = el('li', null, 'entry');
  if (title) node.append(el('h3', title));
  return node;
};
const sorted = (rows, key) => [...rows].sort((a, b) => a[key].localeCompare(b[key], 'pt-BR'));
const newest = (rows, key) => sorted(rows, key).reverse();
const brDay = day => day.split('-').reverse().join('/');
const dateTime = (value, zone, allDay) => {
  const local = localDateTime(value, zone);
  const [day, time] = local.split('T');
  return brDay(day) + (allDay ? '' : ' às ' + time);
};
const optional = value => value.trim() || null;

export async function home(ctx) {
  const { store: db, today, zone } = ctx;
  const [events, habits, purchases, records] = await Promise.all([
    db.list('agenda'), db.list('habitos'), db.list('compras'), db.list('habitos_registros'),
  ]);
  const todayEvents = events.filter(row => dayInZone(new Date(row.inicio), zone) === today && row.status !== 'cancelado');
  const completed = new Set(records.filter(row => row.data === today && row.status === 'concluido').map(row => row.habito_id));
  const summaries = [
    ['Agenda', todayEvents.length + ' compromisso(s) hoje', 'agenda'],
    ['Hábitos', habits.filter(row => row.ativo !== false && completed.has(row.id)).length + ' hábito(s) concluído(s) hoje', 'habitos'],
    ['Compras', purchases.filter(row => !row.comprado).length + ' item(ns) pendente(s)', 'compras'],
  ];
  const grid = el('div', null, 'grid');
  for (const [label, detail, route] of summaries) {
    const link = el('a', 'Abrir ' + label.toLowerCase());
    link.href = '#' + route;
    grid.append(card(label, el('p', detail), link));
  }
  return grid;
}

export async function agenda(ctx) {
  const { store: db, today, zone, saved } = ctx;
  const items = await db.list('agenda');
  const fields = title + category +
    line('Início', 'inicio', 'datetime-local', 'required') +
    line('Fim', 'fim', 'datetime-local') +
    '<label class="check"><input type="checkbox" name="dia_inteiro"> Dia inteiro</label>' +
    line('Local', 'local', 'text', 'maxlength="150"') + area('Descrição', 'descricao');
  const editor = row => values(form(fields + (row ?
    '<label>Situação<select name="status"><option value="agendado">Agendado</option><option value="concluido">Concluído</option><option value="cancelado">Cancelado</option></select></label>' : ''),
  row ? 'Salvar compromisso' : 'Adicionar compromisso', async data => {
    const inicio = toInstant(data.inicio, zone);
    const fim = data.fim ? toInstant(data.fim, zone) : null;
    if (fim && fim < inicio) throw new Error('O fim precisa ser igual ou posterior ao início.');
    const payload = {
      titulo: required(data.titulo), categoria: optional(data.categoria) ?? 'Pessoal', inicio, fim,
      dia_inteiro: Boolean(data.dia_inteiro), local: optional(data.local), descricao: optional(data.descricao),
    };
    if (row) await db.update('agenda', row.id, { ...payload, status: data.status || row.status });
    else await db.add('agenda', payload);
    await saved('Compromisso salvo.');
  }), row ? { ...row, inicio: localDateTime(row.inicio, zone), fim: localDateTime(row.fim, zone) } :
    { inicio: today + 'T09:00', categoria: 'Pessoal' });
  return [
    card('Compromissos', list([...items].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio)), 'Sua agenda está vazia.', row => {
      const node = entry(row.titulo);
      const start = dateTime(row.inicio, zone, row.dia_inteiro);
      const end = row.fim ? ' até ' + dateTime(row.fim, zone, row.dia_inteiro) : '';
      node.append(el('p', [start + end, row.dia_inteiro && 'Dia inteiro', row.categoria, row.local, row.status].filter(Boolean).join(' · ')),
        el('p', row.descricao), edit('Editar compromisso', editor(row)));
      return node;
    })), card('Novo compromisso', editor()),
  ];
}

export async function habits(ctx) {
  const { store: db, today, saved, date, dateChanged } = ctx;
  const [rows, registrations] = await Promise.all([db.list('habitos'), db.list('habitos_registros')]);
  const statuses = registrations.filter(row => row.data === date);
  const active = sorted(rows.filter(row => row.ativo !== false), 'nome');
  const editor = row => values(form(name + category + line('Horário', 'horario', 'time') +
    '<label>Período<select name="periodo"><option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option><option value="livre">Livre</option></select></label>' +
    (row ? '<label class="check"><input type="checkbox" name="ativo"> Ativo</label>' : ''),
  row ? 'Salvar hábito' : 'Criar hábito', async data => {
    const payload = { nome: required(data.nome), categoria: optional(data.categoria) ?? 'Pessoal',
      horario: data.horario || null, periodo: data.periodo };
    if (row) await db.update('habitos', row.id, { ...payload, ativo: Boolean(data.ativo) });
    else await db.add('habitos', payload);
    await saved('Hábito salvo.');
  }), row ? { ...row, ativo: row.ativo !== false } : { categoria: 'Pessoal', periodo: 'manha' });
  const picker = values(form(line('Data do checklist', 'dia', 'date', 'required'), 'Ver dia', data => {
    if (data.dia > today) throw new Error('Escolha hoje ou uma data anterior.');
    return dateChanged(data.dia);
  }), { dia: date });
  picker.elements.dia.max = today;
  const registered = new Map(statuses.map(row => [row.habito_id, row.status]));
  const names = new Map(rows.map(row => [row.id, row.nome]));
  const current = list(active, 'Adicione um hábito para montar seu checklist.', row => {
    const status = registered.get(row.id) ?? 'nao_registrado';
    const node = entry();
    node.append(checkbox(row.nome, status === 'concluido', async checked => {
      await db.record(row.id, date, checked ? 'concluido' : 'nao_concluido');
      await saved('Checklist atualizado.');
    }), el('p', [statusLabels[status], row.horario?.slice(0, 5), row.categoria].filter(Boolean).join(' · '), 'muted'),
    edit('Editar hábito', editor(row)));
    return node;
  });
  const history = list(newest(registrations, 'data'), 'Ainda não há registros.', row => {
    const node = entry(names.get(row.habito_id) ?? 'Hábito');
    node.append(el('p', brDay(row.data) + ' · ' + statusLabels[row.status]));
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

export async function shopping(ctx) {
  const { store: db, saved } = ctx;
  const rows = await db.list('compras');
  const editor = row => values(form(name + category +
    line('Quantidade', 'quantidade', 'number', 'required min="0.01" step="0.01"') +
    line('Unidade', 'unidade', 'text', 'maxlength="40"') +
    line('Preço estimado (R$)', 'valor_estimado', 'number', 'min="0" step="0.01"') +
    area('Observação', 'observacao'), row ? 'Salvar item' : 'Adicionar item', async data => {
    const payload = { nome: required(data.nome), categoria: optional(data.categoria) ?? 'Outros',
      quantidade: Number(data.quantidade), unidade: optional(data.unidade) ?? 'unidade',
      valor_estimado: data.valor_estimado === '' ? null : Number(data.valor_estimado),
      observacao: optional(data.observacao) };
    if (row) await db.update('compras', row.id, payload);
    else await db.add('compras', payload);
    await saved('Item salvo.');
  }), row ?? { quantidade: 1, unidade: 'unidade', categoria: 'Outros' });
  const items = list(sorted(rows, 'nome').sort((a, b) => Number(a.comprado) - Number(b.comprado)), 'Nenhum item na lista.', row => {
    const node = entry();
    node.append(checkbox(row.nome, row.comprado, async checked => {
      await db.update('compras', row.id, { comprado: checked, data_compra: checked ? new Date().toISOString() : null });
      await saved('Lista atualizada.');
    }), el('p', [row.quantidade + ' ' + (row.unidade ?? ''), row.categoria,
      row.valor_estimado == null ? null : Number(row.valor_estimado).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
      row.observacao].filter(Boolean).join(' · '), 'muted'), edit('Editar item', editor(row)));
    return node;
  });
  return [card('Sua lista', items), card('Novo item', editor())];
}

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

export async function notes(ctx) {
  const rows = await ctx.store.list('test_notes');
  const noteForm = form('<label>Anotação<textarea name="content" required maxlength="500"></textarea></label>', 'Salvar nota', async data => {
    await ctx.store.add('test_notes', { content: required(data.content) });
    await ctx.saved('Nota salva.');
  });
  return [card('Minhas notas', list(newest(rows, 'created_at'), 'Nenhuma nota cadastrada.', row => {
    const node = entry();
    node.append(el('p', row.content), el('small', dateTime(row.created_at, ctx.zone)));
    return node;
  })), card('Nova nota', noteForm)];
}

export function profile(ctx) {
  const row = ctx.profile;
  const editor = values(form(line('Nome de exibição', 'nome_exibicao', 'text', 'required maxlength="80"') +
    '<label>Tema<select name="tema"><option value="automatico">Automático</option><option value="claro">Claro</option><option value="escuro">Escuro</option></select></label>' +
    line('Fuso horário (ex.: America/Sao_Paulo)', 'fuso_horario', 'text', 'required maxlength="100"') + file,
  'Salvar perfil', async data => {
    const fields = { nome_exibicao: required(data.nome_exibicao), tema: data.tema, fuso_horario: required(data.fuso_horario) };
    try {
      dayInZone(new Date(), fields.fuso_horario);
    } catch {
      throw new Error('Informe um fuso válido, como America/Sao_Paulo.');
    }
    if (data.foto.size) fields.foto_path = await ctx.store.upload('fotos-perfil', data.foto);
    const updated = await ctx.store.profile(fields);
    await ctx.profileSaved(updated);
  }), row);
  return card('Meu perfil', photo(ctx.store, 'fotos-perfil', row.foto_path, 'Foto do perfil', 'avatar'), editor);
}

export async function executeCommand(ctx, input) {
  const command = parseCommand(input, ctx.today);
  if (!command) return 'Comando não reconhecido. Use um dos exemplos.';
  const db = ctx.store;
  if (command.type === 'purchase') {
    const rows = await db.list('compras');
    if (rows.some(row => !row.comprado && normalize(row.nome) === normalize(command.name))) return 'O item já está na lista.';
    await db.add('compras', { nome: required(command.name) });
    return 'Item adicionado à lista.';
  }
  if (command.type === 'habit') {
    const rows = (await db.list('habitos')).filter(row => row.ativo !== false && normalize(row.nome) === normalize(command.name));
    if (!rows.length) return 'Hábito ativo não encontrado.';
    if (rows.length > 1) return 'Há mais de um hábito com esse nome. Use o checklist.';
    await db.record(rows[0].id, command.day, 'concluido');
    return 'Hábito registrado no checklist de hoje.';
  }
  const inicio = toInstant(command.start, ctx.zone);
  const rows = await db.list('agenda');
  if (rows.some(row => row.status !== 'cancelado' && Date.parse(row.inicio) === Date.parse(inicio) &&
    normalize(row.titulo) === normalize(command.name))) return 'Esse compromisso já está na agenda.';
  await db.add('agenda', { titulo: required(command.name), inicio });
  return 'Compromisso adicionado à agenda.';
}

export function aurora(ctx) {
  const reply = el('p', 'Digite um comando para começar.');
  reply.setAttribute('role', 'status');
  const editor = form(line('Comando', 'comando', 'text', 'required maxlength="220"'), 'Enviar', async (data, node) => {
    reply.textContent = await executeCommand(ctx, data.comando);
    node.reset();
  });
  return card('Comandos da Aurora', el('p', 'A Aurora usa regras locais. A IA ainda não está integrada. Os comandos salvam alterações na sua conta.'),
    el('p', 'Experimente “adicionar café à lista de compras”, “concluí leitura” ou “marcar dentista amanhã às 14h”.'),
    editor, reply);
}
