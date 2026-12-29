import { plannedFitness } from '../planner/agenda-fitness.js';
import { agendaPresentation } from '../planner/agenda-presentation.js';
import { agendaOverview } from './agenda-overview.js';
import { agendaRule, agendaRulePatch, materializeAgenda, recentAgendaRules, validateAgendaRuleCreation, adoptFiniteSeries } from '../planner/agenda-rules.js';
import { seriesUpdates } from '../planner/agenda-series.js';
import { UserError } from '../errors.js';
import { localDateTime, toInstant } from '../domain.js';
import { el, form, card, list, edit, values, required } from '../ui.js';
import { title, category, line, area, optional, dateTime, entry } from './fields.js';

const selections = new WeakMap();

export async function agenda(ctx) {
  const { store: db, today, date = today, zone, saved } = ctx;
  const [{items,rules},tasks,fitness] = await Promise.all([
    materializeAgenda(ctx,{from:date,snapshot:true,projectOnly:date > today}), ctx.planner ? ctx.planner.list('tasks') : [],plannedFitness(ctx),
  ]);
  const taskIds = new Set(tasks.map(row => row.id));
  if (!selections.has(db)) selections.set(db,{});
  const selection = selections.get(db);
  if (selection.selected !== date) Object.assign(selection,{anchor:date,selected:date,showAll:false});
  const ensureOccurrence = async row => {
    if (!row.serie_id) return;
    const day = localDateTime(row.inicio,zone).slice(0,10);
    await materializeAgenda(ctx,{from:day,through:day});
  };

  const fields = title + category +
    '<label class="check"><input type="checkbox" name="dia_inteiro"> Dia inteiro</label>' +
    line('Início', 'inicio', 'date', 'required') + line('Hora de início', 'hora_inicio', 'time') +
    line('Fim', 'fim', 'date') + line('Hora de fim', 'hora_fim', 'time') +
    line('Local', 'local', 'text', 'maxlength="150"') + area('Descrição', 'descricao');
  const capable = Boolean(ctx.planner?.canCommitMixed);
  const editor = row => {
    const node = form(fields + (!row && capable ? '<label>Repetição<select name="recorrencia" aria-label="Repetição"><option value="">Uma vez</option><option value="diaria">Diária</option><option value="semanal">Semanal</option><option value="mensal">Mensal</option><option value="anual">Anual</option></select></label>' + line('Número de ocorrências', 'quantas', 'number', 'min="1" max="3660"') +
        line('Até', 'serie_ate', 'date') + line('Intervalo da repetição', 'serie_intervalo', 'number', 'min="1" max="365"') +
        ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((label, index) => '<label><input type="checkbox" name="serie_dia_' + index + '"> ' + label + '</label>').join('') : '') + (row ? '<label>Situação<select name="status"><option value="agendado">Agendado</option><option value="concluido">Concluído</option><option value="cancelado">Cancelado</option></select></label>' : ''),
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
        if (row) {
          if (data.status === 'concluido' && row.status !== 'concluido' && data.inicio > today) {
            throw new UserError('Aguarde a data do compromisso para concluí-lo.');
          }
          await ensureOccurrence(row);
          await db.update('agenda', row.id, { ...payload, status: data.status || row.status, ...(row.serie_id && { serie_excecao: true }) });
        }
        else if (data.recorrencia) {
          const count = Number(data.quantas);
          const interval = Number(data.serie_intervalo || 1);
          const weekdays = Array.from({ length: 7 }, (_, index) => index).filter(index => data['serie_dia_' + index]);
          const rule = agendaRule(payload, zone, { frequency: data.recorrencia, count, interval, weekdays, end: data.serie_ate });
          await ctx.planner.save('agendaRules', rule, undefined, validateAgendaRuleCreation);
        }
        else await db.add('agenda', payload);
        if (!row) create.close();
        await saved('Compromisso salvo.');
      });
    const [inicio, hora_inicio] = row ? localDateTime(row.inicio, zone).split('T') : [date, '09:00'];
    const [fim, hora_fim] = localDateTime(row?.fim, zone).split('T');
    values(node, { categoria: 'Pessoal', ...agendaPresentation(row ?? {}), inicio, hora_inicio, fim, hora_fim });
    if (row && inicio > today && row.status !== 'concluido') {
      node.elements.status.querySelector('option[value=concluido]').disabled = true;
    }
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
  const archive = row => form('', row.arquivado ? 'Reativar compromisso' : 'Arquivar compromisso', async () => {
    await ensureOccurrence(row);
    await ctx.planner.commitAurora(crypto.randomUUID(), [], [{ table: 'agenda', id: row.id, before: row,
      fields: { arquivado: !row.arquivado, ...(row.serie_id && { serie_excecao: true }) } }]);
    await saved('Compromisso atualizado.');
  });
  const ordered = [...items,...fitness].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  const createForm = editor();
  const create = el('dialog',null,'agenda-create');
  create.setAttribute('aria-labelledby','agenda-create-title');
  const createTitle = el('h2','Novo compromisso');
  createTitle.id = 'agenda-create-title';
  const close = el('button','Fechar','quiet');
  close.type = 'button';
  close.onclick = () => create.close();
  create.append(createTitle,createForm,close);
  const openCreate = date => {
    createForm.elements.inicio.value = date;
    create.showModal();
    createForm.elements.titulo.focus();
  };
  const recordsById = new Map(ordered.map(row => [row.id,row]));
  const details = (id, projected) => {
    const row = recordsById.get(id) ?? projected;
    if (!row || row.arquivado) return null;
    if (row.recordSource === 'fitness') {
      const details = el('div');
      const link = el('a','Abrir em Fitness');
      link.href = '#fitness';
      details.append(el('p',row.descricao),link);
      return details;
    }
      const node = el('div',null,'agenda-event-actions');
      const taskLink = el('a', 'Editar tarefa em Projetos');
      taskLink.href = '#projetos';
      if (row.fim) node.append(el('p', 'Até ' + dateTime(row.fim, zone, row.dia_inteiro)));
      const note = agendaPresentation(row).descricao;
      if (note) node.append(el('p', note));
      node.append(taskIds.has(row.id) ? taskLink : edit('Editar compromisso', editor(row)));
      if (capable && !taskIds.has(row.id)) {
        node.append(edit('Arquivamento', archive(row)));
        if (row.serie_id && !rules.some(rule => (rule.root ?? rule.id) === row.serie_id)) node.append(edit('Editar próximas ocorrências da série', form(
          line('Novo título da série', 'serie_title', 'text', 'maxlength="150"') +
          line('Novo horário da série', 'serie_time', 'time'), 'Salvar série', async data => {
            const title = optional(data.serie_title);
            if (!title && !data.serie_time) throw new UserError('Informe título ou horário.');
            const changes = seriesUpdates(await db.list('agenda'), row.serie_id,
              { ...(title && { title }), ...(data.serie_time && { time: data.serie_time }) }, today, zone);
            if (!changes.length) throw new UserError('Nenhuma ocorrência elegível para edição.');
            await ctx.planner.commitAurora(crypto.randomUUID(), [], changes);
            await saved('Série atualizada.');
          })));
        if (row.serie_id && !rules.some(rule => (rule.root ?? rule.id) === row.serie_id)) {
          node.append(edit('Migrar série para regra editável', form(
            '<label>Nova frequência<select name="frequency"><option value="diaria">Diária</option><option value="semanal">Semanal</option><option value="mensal">Mensal</option><option value="anual">Anual</option></select></label>' +
            line('Limite de ocorrências', 'count', 'number', 'min="1" max="3660"') + line('Encerrar em', 'end', 'date') +
            '<label><input type="checkbox" name="confirm" required> Aplicar às próximas ocorrências e conservar o histórico</label>',
            'Migrar regra', async data => {
              if (data.confirm !== 'on') throw new UserError('Confirme antes de migrar a série.');
              const fields = adoptFiniteSeries(await db.list('agenda'), row.serie_id, data, today, zone);
              await ctx.planner.save('agendaRules', fields, undefined, validateAgendaRuleCreation);
              await saved('Regra da série migrada.');
            })));
        }
      }
      return node;
  };
  return [
    agendaOverview(ordered,today,zone,ctx.personal?.assistant,rules,{selection, onSelect:ctx.selectAgendaDate,colors:ctx.personal?.agendaColors,
      save:ctx.personal?.configured ? ctx.setAgendaColor : null,create:openCreate,details}),
    create,
    ...(rules.length ? [card('Séries da Agenda', list(recentAgendaRules(rules), 'Nenhuma série.', rule => {
      const node = entry(rule.name);
      node.append(edit('Editar próximas ocorrências', values(form(line('Título da série', 'name', 'text', 'required maxlength="150"') +
        line('Horário da série', 'time', 'time', 'required') +
        line('Aplicar a partir de', 'effective', 'date', 'required') +
        '<label>Frequência da série<select name="frequency"><option value="diaria">Diária</option><option value="semanal">Semanal</option><option value="mensal">Mensal</option><option value="anual">Anual</option></select></label>' +
        line('Limite de ocorrências', 'count', 'number', 'min="1" max="3660"') + line('Encerrar em', 'end', 'date') +
        line('Intervalo da série', 'interval', 'number', 'required min="1" max="365"') +
        ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((label, index) => '<label><input type="checkbox" name="editar_dia_' + index + '"> ' + label + '</label>').join('') + '<label><input type="checkbox" name="archived"> Arquivar série</label><label><input type="checkbox" name="cancelled"> Cancelar próximas ocorrências</label>',
        'Salvar regra', async data => {
          await ctx.planner.commitAurora(crypto.randomUUID(), [agendaRulePatch(await ctx.planner.list('agendaRules'), rule,
            { name: required(data.name), time: data.time, archived: Boolean(data.archived), cancelled: Boolean(data.cancelled),
              frequency: data.frequency, end: data.end, interval: Number(data.interval), count: data.count ? Number(data.count) : null,
              weekdays: Array.from({ length: 7 }, (_, index) => index).filter(index => data['editar_dia_' + index]) }, today, data.effective)]);
          await saved('Regra da série atualizada.');
        }), { ...rule, effective: today > rule.validFrom ? today : rule.validFrom,
          ...Object.fromEntries((rule.weekdays ?? []).map(day => ['editar_dia_' + day, true])) })));
      return node;
    }))] : []),
    ...(capable ? [card('Compromissos arquivados', list(ordered.filter(row => row.arquivado), 'Nenhum compromisso arquivado.', row => {
      const node = entry(row.titulo);
      node.append(archive(row));
      return node;
    }))] : []),
  ];
}
