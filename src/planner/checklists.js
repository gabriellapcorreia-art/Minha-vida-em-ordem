import { plannedFitness } from './agenda-fitness.js';
import { dailyProgress, waterTile } from '../modules/daily-widgets.js';
import { edit } from '../ui.js';
import { chooseRoutine, routineState, routineVersionsView } from './routine-versions.js';
import { routineToday } from '../life/recurrence.js';
import { completeCare } from '../life/care-replan.js';
import { materializeAgenda } from './agenda-rules.js';
import { habitScheduled, habitDayState, habitDayLabels } from './habit-schedule.js';
import { validateActiveChecklistItem } from './checklist-items.js';
import { saveSyncedTask } from './task-agenda.js';
import { dayInZone, localDateTime } from '../domain.js';
import { UserError } from '../errors.js';
import { card, list, el, required, checkbox, line, select, editor, editForm, entry, brDay, fromStore } from './fields.js';
import { eventOnDay, periods } from './rules.js';

export async function checklists(ctx) {
  const { planner, store, date, today, zone, saved, dateChanged } = ctx;
  const [lists, custom, marks, habits, records, {items:agenda}, tasks, projects, rituals, care, water, fitness] = await Promise.all([
    planner.list('checklists'), planner.list('checklistItems'), planner.list('checklistMarks'),
    fromStore(ctx, 'habitos', 'habitos'), fromStore(ctx, 'habitos_registros', 'habitos'), materializeAgenda(ctx,{from:date,snapshot:true,projectOnly:date > today}), planner.list('tasks'), planner.list('projects'),
    planner.list('rituais'), ctx.enabledModules.includes('beleza') ? planner.list('cuidados') : [],
    ctx.enabledModules.includes('fitness') ? planner.list('hidratacao') : null,plannedFitness(ctx),
  ]);
  const selection = chooseRoutine(rituals,date,today);
  const localDay = value => dayInZone(new Date(value), zone);
  const events = [...agenda,...fitness].filter(event => !event.arquivado && eventOnDay(event, date, localDay));
  async function markCare(row,done) {
    if (!done) throw new UserError('Desfaça pelo histórico de operações para reverter também os vínculos.');
    const plan = {changes:[],legacy:[],steps:[]};
    await completeCare({...ctx,today:date},{id:row.id},plan);
    if (plan.changes.length) await planner.commitAurora(crypto.randomUUID(),plan.changes,plan.legacy,plan.checks);
    await saved('Autocuidado e vínculos atualizados.');
  }
  const dailyCare = routineToday(care,date);
  const directCare = dailyCare.filter(row => !events.some(event => event.id === row.id));
  const careHabits = new Set(dailyCare.map(row => row.habit));
  const markHabit = habit => date > today ? el('p',habit.nome + ' · Previsto') : checkbox(habit.nome, records.some(row => row.habito_id === habit.id && row.data === date && row.status === 'concluido'), async done => {
    await store.record(habit.id, date, done ? 'concluido' : 'nao_concluido');
    await saved('Hábito atualizado.');
  });
  function markEvent(event) {
    const label = event.titulo + (event.dia_inteiro ? ' · Dia inteiro' : ' · ' + localDateTime(event.inicio, zone).slice(11));
    if (event.recordSource === 'fitness') {
      const link = el('a',label + ' · Previsto');
      link.href = '#fitness';
      return link;
    }
    if (date > today) return el('p', label + ' · Previsto');
    if (event.status === 'cancelado') return el('p', label + ' · Cancelado', 'muted');
    return checkbox(label, event.status === 'concluido', async done => {
      const linkedCare = care.find(row => row.id === event.id && row.scheduled);
      if (linkedCare) return markCare(linkedCare,done);
      const task = tasks.find(row => row.id === event.id);
      if (task) {
        const project = projects.find(row => row.id === task.project);
        const result = await saveSyncedTask(ctx, project, { state: done ? 'concluida' : 'aberta' }, task);
        await saved(result.agendaPending ? 'Tarefa salva com sincronização pendente.' : 'Tarefa e compromisso atualizados.');
        return;
      }
      await store.update('agenda', event.id, { status: done ? 'concluido' : 'agendado' });
      await saved('Compromisso atualizado.');
    });
  }
  const labels = new Map([
    ...habits.filter(row => row.ativo !== false).map(row => ['habit:' + row.id,row.nome]),
    ...care.filter(row => !row.origin && !row.archived && !['cancelado','arquivado'].includes(row.status))
      .map(row => ['care:' + (row.seriesRoot ?? row.id),row.name]),
    ...custom.filter(row => row.kind === 'manual' && !row.archived).map(row => ['manual:' + row.id,row.name]),
  ]);
  const versionStatus = (reference,status) => routineState(selection,reference,status);
  const waived = label => el('p',label + ' · Dispensado nesta versão','muted');
  const habitControl = habit => versionStatus('habit:' + habit.id,
    records.find(row => row.habito_id === habit.id && row.data === date)?.status) === 'dispensado' ?
    waived(habit.nome) : markHabit(habit);
  const grouped = new Map([...Object.keys(periods), 'livre'].map(key => [key, []]));
  for (const habit of habits.filter(row => !careHabits.has('habitos:' + row.id) && habitScheduled(row,date,zone))) {
    const period = Object.hasOwn(periods, habit.periodo) ? habit.periodo : 'livre';
    grouped.get(period).push(habitControl(habit));
  }
  for (const event of events) {
    const hour = Number(localDateTime(event.inicio, zone).slice(11, 13));
    const period = event.dia_inteiro || localDay(event.inicio) !== date ? 'livre' : hour < 12 ? 'manha' : hour < 18 ? 'tarde' : 'noite';
    grouped.get(period).push(markEvent(event));
  }
  for (const row of directCare) {
    const hour = row.time ? Number(row.time.slice(0,2)) : null;
    const period = hour == null ? 'livre' : hour < 12 ? 'manha' : hour < 18 ? 'tarde' : 'noite';
    const completed = row.date === date && row.status === 'realizado';
    const state = versionStatus('care:' + (row.origin ?? row.seriesRoot ?? row.id),completed ? 'concluido' : '');
    grouped.get(period).push(state === 'dispensado' ? waived(row.name) : date > today ? el('p',row.name + ' · Previsto') :
      checkbox(row.name + ' · Autocuidado',completed,done => markCare(row,done)));
  }
  const dateForm = editor(line('Data da rotina', 'day', 'date', 'required'), 'Ver rotina', { day: date }, data => {
    return dateChanged(data.day);
  });
  const routine = el('div',null,'grid ritual-periods');
  for (const [period, items] of grouped) {
    const marked = items.filter(control => control.querySelector('input[type=checkbox]:checked')).length;
    const total = items.filter(control => control.querySelector('input[type=checkbox]')).length;
    const section = edit((periods[period] ?? 'Sem horário') + (total ? ' · ' + marked + '/' + total : ''),
      list(items, 'Nenhum item neste período.', control => {
      const row = entry();
      row.append(control);
      return row;
    }));
    section.open = items.length > 0;
    routine.append(section);
  }
  const checkboxes = [...routine.querySelectorAll('input[type=checkbox]')];
  const checked = checkboxes.filter(control => control.checked).length;
  const plannedCount = [...grouped.values()].reduce((sum,items)=>sum + items.length,0);
  const daily = card('Rotina de ' + brDay(date),el('p',date > today ? plannedCount + ' atividades no planejamento do dia' : checkboxes.length
    ? checked + ' de ' + checkboxes.length + ' itens marcados' : 'Sem itens programados neste dia.'),
    ...(checkboxes.length ? [dailyProgress(checked,checkboxes.length,'Progresso da rotina selecionada')] : []));
  daily.classList.add('ritual-feature');
  const dateAction = el('details');
  dateAction.append(el('summary','Escolher outra data'),dateForm);
  daily.append(dateAction);
  const source = new Map([
    ...habits.filter(row => row.ativo !== false).map(row => ['habit:' + row.id, 'Hábito · ' + row.nome]),
    ...agenda.map(row => ['event:' + row.id, 'Agenda · ' + row.titulo]),
  ]);
  function renderCustom(row) {
    const node = entry();
    if (row.kind === 'habit') {
      const habit = habits.find(item => item.id === row.reference && item.ativo !== false);
      node.append(habit && habitScheduled(habit, date, zone) ? habitControl(habit) : el('p', habit ? habit.nome + ' · ' + habitDayLabels[habitDayState(habit,{day:date,today,zone,excluded:selection.excluded})] : 'Hábito indisponível.', 'muted'));
    } else if (row.kind === 'event') {
      const event = events.find(item => item.id === row.reference);
      const original = agenda.find(item => item.id === row.reference);
      node.append(event ? markEvent(event) : el('p', (original?.titulo ?? 'Compromisso') + ' · Fora da data selecionada', 'muted'));
    } else {
      const completed = marks.some(mark => mark.item === row.id && mark.date === date && mark.done);
      if (!completed && row.due && row.due > date) {
        node.append(el('p',row.name + ' · Previsto para ' + brDay(row.due)));
        return node;
      }
      if (versionStatus('manual:' + row.id,completed ? 'concluido' : '') === 'dispensado') {
        node.append(waived(row.name));
        return node;
      }
      if (date > today) { node.append(el('p',row.name + ' · Previsto')); return node; }
      node.append(checkbox(row.name, completed, async done => {
        await planner.mark(row.id, date, done);
        await saved('Checklist atualizado.');
      }));
    }
    return node;
  }
  const customCards = lists.filter(row => !row.archived).map(row => {
    const fields = line('Título do item avulso', 'name', 'text', 'maxlength="150"') + line('Prazo do item avulso', 'due', 'date') +
      select('Ou vincular registro existente', 'source', source, 'Item avulso');
    return card(row.name, list(custom.filter(item => item.list === row.id && !item.archived), 'Nenhum item nesta lista.', item => {
      const node = renderCustom(item);
      if (item.due) node.append(el('p', 'Prazo · ' + brDay(item.due)));
      node.append(editForm('Editar ou arquivar item', (item.kind === 'manual' ? line('Título do item', 'name', 'text', 'required maxlength="150"') + line('Prazo do item avulso', 'due', 'date') : '') +
        '<label><input type="checkbox" name="archived"> Arquivar item</label>', 'Salvar item', item, async data => {
        await planner.save('checklistItems', { ...(item.kind === 'manual' && { name: required(data.name), due: data.due }), archived: Boolean(data.archived) }, item.id, validateActiveChecklistItem);
        await saved('Item atualizado.');
      }));
      return node;
    }),
      editForm('Editar checklist', line('Nome da lista', 'name', 'text', 'required maxlength="100"') +
        '<label><input type="checkbox" name="archived"> Arquivar lista</label>', 'Salvar checklist', row, async data => {
        await planner.save('checklists', { name: required(data.name), archived: Boolean(data.archived) }, row.id);
        await saved('Lista atualizada.');
      }),
      editor(fields, 'Adicionar à lista', {}, async data => {
        const [kind, reference] = data.source.split(':');
        const fields = data.source ? { kind, reference } : { kind: 'manual', name: required(data.name), due: data.due };
        if (data.source && data.due) throw new UserError('Defina o prazo do vínculo no módulo de origem.');
        if (data.source && !source.has(data.source)) throw new UserError('Vínculo indisponível.');
        await planner.save('checklistItems', { ...fields, list: row.id }, undefined, validateActiveChecklistItem);
        await saved('Item adicionado.');
      }), ...custom.filter(item => item.list === row.id && item.archived).map(item => {
        const title = item.name ?? source.get(item.kind + ':' + item.reference) ?? 'Item vinculado';
        return editForm('Item arquivado · ' + title, '', 'Reativar item', {}, async () => {
          await planner.save('checklistItems', { archived: false }, item.id, validateActiveChecklistItem);
          await saved('Item reativado.');
        });
      }));
  });
  const creation = el('details');
  creation.append(el('summary','Adicionar lista'),editor(line('Nome da lista','name','text','required maxlength="100"'),'Criar lista',{},async data => {
    await planner.save('checklists',{name:required(data.name)});
    await saved('Lista criada.');
  }));
  const versionPanel = routineVersionsView(ctx,rituals,labels,{checked,total:checkboxes.length});
  const manage = el('a','Gerenciar hábitos e hidratação','home-shortcut');
  manage.href = '#habitos';
  return [daily,versionPanel,routine,...(water ? [waterTile(ctx,water)] : []),...(ctx.enabledModules.includes('habitos') ? [manage] : []),card('Nova lista personalizada',creation), ...customCards, edit('Checklists arquivados', list(lists.filter(row => row.archived), 'Nenhuma lista arquivada.', row => {
      const node = entry(row.name);
      node.append(editForm('Reativar lista', '', 'Reativar', {}, async () => {
        await planner.save('checklists', { archived: false }, row.id);
        await saved('Lista reativada.');
      }));
      return node;
    }))];
}
