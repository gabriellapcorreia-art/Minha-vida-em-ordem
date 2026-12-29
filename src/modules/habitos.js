import { chooseRoutine } from '../planner/routine-versions.js';
import { dailyProgress, waterTile } from './daily-widgets.js';
import { habitSummary, periodStart } from '../planner/evolution.js';
import { habitScheduled, newHabitSchedule, habitDayState, habitDayLabels } from '../planner/habit-schedule.js';
import { dayInZone } from '../domain.js';
import { UserError } from '../errors.js';
import { statusLabels } from '../domain.js';
import { el, form, card, list, edit, values, required, checkbox } from '../ui.js';
import { name, category, line, optional, sorted, newest, brDay, entry } from './fields.js';

const openPeriods = new WeakMap();

export async function habits(ctx) {
  const { store: db, today, zone, saved, date, dateChanged } = ctx;
  const [rows, registrations, water, rituals] = await Promise.all([db.list('habitos'), db.list('habitos_registros'),
    ctx.planner && ctx.enabledModules.includes('fitness') ? ctx.planner.list('hidratacao') : null,ctx.planner?.list('rituais') ?? []]);
  const statuses = registrations.filter(row => row.data === date);
  const active = sorted(rows.filter(row => row.ativo !== false), 'nome');
  const periods = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite', livre: 'Livre' };
  const statusOptions = Object.entries(statusLabels).map(([value, label]) =>
    '<option value="' + value + '">' + label + '</option>').join('');
  const schedules = Boolean(ctx.planner?.canCommitMixed);
  const labels = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  const scheduleFields = schedules ? '<label>Frequência<select name="frequency"><option value="diaria">Diária</option><option value="semanal">Semanal</option><option value="quinzenal">Quinzenal</option><option value="mensal">Mensal</option><option value="trimestral">Trimestral</option><option value="anual">Anual</option><option value="alternada">Dias alternados</option><option value="dias">Dias específicos</option><option value="intervalo">Intervalo personalizado</option></select></label>' +
    line('Intervalo em dias', 'interval', 'number', 'min="1" max="365"') +
    labels.map((label, index) => '<label><input type="checkbox" name="dia_' + index + '"> ' + label + '</label>').join('') +
    '<label>Fase<select name="fase"><option value="implementacao">Implementação</option><option value="consolidacao">Consolidação</option><option value="manutencao">Manutenção</option></select></label>' : '';
  const editor = row => {
    const rule = row?.programacao?.at(-1);
    const waiting = row?.programacao?.some(entry => entry.waitingEvent);
    return values(form(name + category + line('Horário', 'horario', 'time') +
    '<label>Período<select name="periodo"><option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option><option value="livre">Livre</option></select></label>' +
    (waiting ? '<p>A frequência será aplicada quando o acontecimento vinculado for confirmado em Evolução.</p>' : scheduleFields) + (schedules && !row ? line('Mês de início (opcional)','startMonth','month','min="' + today.slice(0,7) + '"') : '') + (row ? '<label class="check"><input type="checkbox" name="ativo"> Ativo</label>' : ''),
  row ? 'Salvar hábito' : 'Criar hábito', async data => {
    const payload = { nome: required(data.nome), categoria: optional(data.categoria) ?? 'Pessoal',
      horario: data.horario || null, periodo: data.periodo };
    if (schedules && !waiting) {
      if (data.startMonth && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.startMonth) || data.startMonth < today.slice(0,7))) {
        throw new UserError('Escolha o mês atual ou um mês futuro.');
      }
      const startsLater = !row && data.startMonth > today.slice(0,7) || rule?.startsLater && rule.from > today;
      const effective = startsLater ? rule?.from ?? data.startMonth + '-01' : today;
      payload.programacao = newHabitSchedule(row?.programacao,data,effective,
        row?.created_at ? dayInZone(new Date(row.created_at),zone) : today,{startsLater});
      if (rule?.until && startsLater && payload.programacao.at(-1)?.from === rule.from) {
        payload.programacao = payload.programacao.map(entry=>entry.from === rule.from ? {...entry,until:rule.until} : entry);
      }
      payload.fase = data.fase;
    }
    if (row) await db.update('habitos', row.id, { ...payload, ativo: Boolean(data.ativo) });
    else await db.add('habitos', payload);
    await saved('Hábito salvo.');
    }), { categoria: 'Pessoal', periodo: 'manha', fase: 'implementacao', ...row, ativo: row?.ativo !== false,
      frequency: rule?.mode ?? row?.frequencia ?? 'diaria', interval: rule?.interval ?? '', ...Object.fromEntries((rule?.days ?? []).map(day => ['dia_' + day, true])) });
  };
  const picker = values(form(line('Data do checklist', 'dia', 'date', 'required'), 'Ver dia', data => {
    return dateChanged(data.dia);
  }), { dia: date });
  const registered = new Map(statuses.map(row => [row.habito_id, row.status]));
  const names = new Map(rows.map(row => [row.id, row.nome]));
  const routine = chooseRoutine(rituals,date,today);
  const renderHabit = row => {
    const status = registered.get(row.id) ?? (habitScheduled(row, date, zone) ? 'nao_registrado' : 'nao_programado');
    const state = habitDayState(row,{day:date,today,zone,status:registered.get(row.id),excluded:routine.excluded});
    const node = entry();
    const editorStatus = values(form('<label>Situação diária<select name="status">' + statusOptions + '</select></label>',
      'Salvar situação', async data => {
        if (date > today) throw new UserError('A data do registro ainda não chegou.');
        await db.record(row.id, date, data.status);
        await saved('Checklist atualizado.');
      }), { status });
    node.append(checkbox(row.nome, status === 'concluido', async checked => {
      await db.record(row.id, date, checked ? 'concluido' : 'nao_concluido');
      await saved('Checklist atualizado.');
    }), el('p', [habitDayLabels[state], row.horario?.slice(0, 5), row.categoria].filter(Boolean).join(' · '), 'muted'),
    );
    if (date > today || state === 'dispensado' || status === 'nao_programado' && !registered.has(row.id)) {
      node.querySelector('input[type=checkbox]').disabled = true;
      const next = row.programacao?.find(rule=>rule.from > date && !rule.waitingEvent);
      if (next) node.append(el('p','Programado a partir de ' + brDay(next.from),'muted'));
      if (row.programacao?.some(rule=>rule.waitingEvent)) node.append(el('p','Aguardando o acontecimento vinculado.','muted'));
      node.append(edit('Editar hábito',editor(row)));
      return node;
    }
    const actions = el('div',null,'habit-actions');
    actions.append(edit('Mudar situação do dia',editorStatus),edit('Editar hábito',editor(row)));
    node.append(edit('Ações do hábito',actions));
    return node;
  };
  const history = list(newest(registrations, 'data'), 'Ainda não há registros.', row => {
    const node = entry(names.get(row.habito_id) ?? 'Hábito');
    node.append(el('p', brDay(row.data) + ' · ' + statusLabels[row.status]));
    if (row.observacao) node.append(el('p', row.observacao));
    return node;
  });
  const archived = list(rows.filter(row => row.ativo === false), 'Nenhum hábito inativo.', row => {
    const node = entry(row.nome);
    const cadence = {diaria:'Diária',semanal:'Semanal',quinzenal:'Quinzenal',mensal:'Mensal',trimestral:'Trimestral',anual:'Anual'}[row.frequencia];
    if (cadence) node.append(el('p',cadence + ' · Início ainda não programado','muted'));
    node.append(edit('Reativar ou editar hábito', editor(row)));
    return node;
  });
  const counts = habitSummary(rows,registrations,date,date,zone,{rows:rituals,today});
  const total = counts.concluido + counts.nao_concluido + counts.nao_registrado;
  const calls = el('div',null,'ritual-actions');
  if (!active.length) {
    const createHabit = el('button','Criar meu primeiro hábito','quiet');
    createHabit.type = 'button';
    createHabit.onclick = () => {
      habitCreator.open = true;
      habitCreator.querySelector('input').focus();
    };
    calls.append(createHabit);
  }
  if (ctx.enabledModules.includes('checklists')) {
    const link = el('a','Abrir checklists','home-shortcut');
    link.href = '#checklists';
    calls.append(link);
  }
  const progress = card(date === today ? 'Meu progresso de hoje' : 'Progresso de ' + brDay(date),
    ...(total ? [el('p',counts.concluido + ' de ' + total + (total === 1 ? ' hábito' : ' hábitos'))] : []),
    dailyProgress(counts.concluido,total,'Hábitos concluídos no dia'));
  if (!total) progress.append(el('p','Sem hábitos programados neste dia.'));
  progress.classList.add('ritual-overview');
  const sections = el('div',null,'ritual-groups');
  const expanded = openPeriods.get(db) ?? new Set();
  openPeriods.set(db,expanded);
  for (const [key,label] of Object.entries(periods)) {
    const entries = active.filter(row => (Object.hasOwn(periods,row.periodo) ? row.periodo : 'livre') === key);
    if (!entries.length) continue;
    const eligible = entries.filter(row => {
      const status = registered.get(row.id);
      return status ? status !== 'nao_programado' : habitScheduled(row,date,zone);
    });
    const done = eligible.filter(row => registered.get(row.id) === 'concluido').length;
    const period = el('details',null,'ritual-period');
    period.dataset.period = key;
    period.open = expanded.has(key);
    period.ontoggle = () => period.open ? expanded.add(key) : expanded.delete(key);
    const title = el('strong',key === 'tarde' ? 'Durante o dia' : label);
    if (eligible.length) title.append(el('span',done + '/' + eligible.length,'ritual-period-count'));
    const summary = el('summary');
    summary.append(title);
    period.append(summary,list(entries,'',renderHabit));
    sections.append(period);
  }
  const hydration = water ? [waterTile(ctx,water)] : [];
  const overview = el('div',null,'ritual-bento');
  overview.append(progress,sections,...hydration);
  const habitCreator = edit('Adicionar hábito',editor());
  calls.append(edit('Escolher outra data',picker));
  const calendarContent = el('div');
  const calendar = edit('Ver calendário de constância',calendarContent);
  calendar.addEventListener('toggle',() => {
    if (calendar.open && !calendarContent.firstChild) {
      calendarContent.append(constancy(rows,registrations,date,today,zone,dateChanged));
    }
  });
  return [overview,calls,
    card('Novo hábito',habitCreator),calendar,edit('Ver histórico diário',card('Histórico diário',history)),
    edit('Hábitos inativos · ' + (rows.length - active.length),archived)];
}


function constancy(habits,registrations,selected,today,zone,onDate) {
  const choices = el('div',null,'segmented');
  const grid = el('div',null,'constancy-grid');
  const caption = el('p',null,'muted');
  caption.setAttribute('aria-live','polite');
  const dateLabel = new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',dateStyle:'short'});
  const buttons = new Map();
  for (const [period,title] of [['semana','Semana'],['mes','Mês']]) {
    const button = el('button',title,'quiet');
    button.type = 'button';
    button.onclick = () => show(period);
    choices.append(button);
    buttons.set(period,button);
  }
  function show(period) {
    for (const [key,button] of buttons) button.setAttribute('aria-pressed',String(key === period));
    const start = periodStart(selected,period);
    const cursor = new Date(start + 'T12:00:00Z');
    const end = new Date(cursor);
    if (period === 'semana') end.setUTCDate(end.getUTCDate() + 6);
    else end.setUTCMonth(end.getUTCMonth() + 1,0);
    const last = [today,end.toISOString().slice(0,10)].sort()[0];
    const summary = habitSummary(habits,registrations,start,last,zone);
    const count = (value,negative = '') => value + ' ' + negative + (value === 1 ? 'realizado' : 'realizados');
    caption.textContent = count(summary.concluido) + ' · ' + count(summary.nao_concluido,'não ') + ' · ' +
      summary.nao_registrado + ' sem registro · ' + summary.nao_programado + ' fora da programação';
    grid.replaceChildren();
    for (;cursor <= end;cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const day = cursor.toISOString().slice(0,10);
      const button = el('button',String(cursor.getUTCDate()),'quiet');
      button.type = 'button';
      button.disabled = day > today;
      const stats = day > today ? null : habitSummary(habits,registrations,day,day,zone);
      const description = stats ? ', ' + count(stats.concluido) + ', ' + count(stats.nao_concluido,'não ') + ', ' + stats.nao_registrado + ' sem registro e ' + stats.nao_programado + ' fora da programação' : ', data futura';
      button.setAttribute('aria-label',dateLabel.format(cursor) + description);
      if (day === selected) button.setAttribute('aria-current','date');
      if (stats?.concluido) button.classList.add('day-with-record');
      button.onclick = () => onDate(day);
      grid.append(button);
    }
  }
  show('semana');
  return card('Calendário de constância',choices,grid,caption);
}
