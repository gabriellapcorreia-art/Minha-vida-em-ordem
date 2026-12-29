import { agendaPresentation } from '../planner/agenda-presentation.js';
import { projectedAgenda } from '../planner/agenda-rules.js';
import { dayInZone, localDateTime } from '../domain.js';
import { icon } from '../icons.js';
import { card, el, form, periodSwitch } from '../ui.js';

const categoryColors = ['#623858','#96749f','#ad6178','#276660','#83512d','#325a84'];
export const categoryColor = (category,choices) => {
  const preferred = Object.hasOwn(choices ?? {},category) && choices[category];
  if (typeof preferred === 'string' && /^#[\da-f]{6}$/i.test(preferred)) return preferred;
  let index = 0;
  for (const character of String(category ?? '')) index = (index * 31 + character.codePointAt(0)) % categoryColors.length;
  return categoryColors[index];
};

const options = [['dia','Dia'],['semana','Semana'],['mes','Mês'],['ano','Ano']];
const iso = date => date.toISOString().slice(0,10);
const dateAt = day => new Date(day + 'T12:00:00Z');
const move = (day,amount) => {
  const date = dateAt(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return iso(date);
};
function bounds(day,period) {
  const date = dateAt(day);
  if (period === 'ano') return [day.slice(0,4) + '-01-01',day.slice(0,4) + '-12-31'];
  if (period === 'mes') return [day.slice(0,7) + '-01',iso(new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0,12)))];
  if (period === 'semana') {
    const start = move(day,-((date.getUTCDay() + 6) % 7));
    return [start,move(start,6)];
  }
  return [day,day];
}
export function agendaOverview(items,today,zone,assistant = 'Aurora',rules = [],preferences = {}) {
  const selection = preferences.selection ?? {};
  let { anchor = today, selected = today, period = 'semana', showAll = false } = selection;
  const mapEvents = rows => {
    const grouped = new Map();
    for (const row of rows) {
      if (row.arquivado) continue;
      const day = dayInZone(new Date(row.inicio),zone);
      if (!grouped.has(day)) grouped.set(day,[]);
      grouped.get(day).push(row);
    }
    for (const entries of grouped.values()) entries.sort((a,b) => Date.parse(a.inicio) - Date.parse(b.inicio));
    return grouped;
  };
  const recorded = mapEvents(items);
  let events = recorded;
  let requested = 0;
  const tabs = periodSwitch(options,'Visualização da agenda',period,key => {
    period = key;
    anchor = selected;
    refresh();
  });
  const periodLabel = el('p',null,'period-label');
  periodLabel.setAttribute('aria-live','polite');
  const calendar = el('div',null,'agenda-period');
  const results = el('ul',null,'agenda-timeline');
  const dateFormat = new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',day:'numeric',month:'short'});
  const weekday = new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'short'});
  const button = (label,action) => {
    const result = el('button',label,'quiet');
    result.type = 'button';
    result.onclick = action;
    return result;
  };

  const change = direction => {
    const [start,end] = bounds(anchor,period);
    anchor = direction === 1 ? move(end,1) : move(start,-1);
    selected = anchor;
    preferences.onSelect?.(selected);
    refresh();
  };
  const controls = el('div',null,'period-controls');
  const arrow = (label,direction) => {
    const control = button(label,() => change(direction));
    control.setAttribute('aria-label',label);
    control.replaceChildren(icon(direction < 0 ? 'anterior' : 'proximo'));
    return control;
  };
  controls.append(arrow('Anterior',-1),periodLabel,arrow('Próximo',1));
  const selectedLabel = el('p',null,'agenda-selected-day');
  const timelineHeading = el('h3','Compromissos');
  const toggleAll = button('Todos os compromissos',() => {
    showAll = !showAll;
    draw();
  });
  const timelineHeader = el('header',null,'agenda-timeline-heading');
  timelineHeader.append(selectedLabel,toggleAll);
  const timeline = el('section',null,'agenda-day-list');
  timeline.append(timelineHeading,timelineHeader,results);
  const fullDate = new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
  function draw() {
    Object.assign(selection,{anchor,selected,period,showAll});
    tabs.select(period);
    calendar.dataset.period = period;
    calendar.replaceChildren();
    const [start,end] = bounds(anchor,period);
    const acrossYears = start.slice(0,4) !== end.slice(0,4);
    const format = acrossYears ? fullDate : dateFormat;
    periodLabel.textContent = start === end ? dateFormat.format(dateAt(start))
      : format.format(dateAt(start)) + ' – ' + format.format(dateAt(end)) + (acrossYears ? '' : ' · ' + start.slice(0,4));
    if (period === 'ano') {
      const monthFormat = new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',month:'short'});
      for (let month = 0; month < 12; month++) {
        const first = iso(new Date(Date.UTC(Number(start.slice(0,4)),month,1,12)));
        const count = [...events].filter(([day]) => day.startsWith(first.slice(0,7))).reduce((sum,[,rows]) => sum + rows.length,0);
        calendar.append(button(monthFormat.format(dateAt(first)) + (count ? ' · ' + count : ''),() => {
          period = 'mes'; anchor = first; selected = first; preferences.onSelect?.(selected); refresh();
        }));
      }
    } else if (period !== 'dia') {
      if (period === 'mes') {
        for (const label of ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']) {
          calendar.append(el('span',label,'agenda-month-weekday'));
        }
        const offset = (dateAt(start).getUTCDay() + 6) % 7;
        for (let blank = 0; blank < offset; blank++) {
          const gap = el('span');
          gap.setAttribute('aria-hidden','true');
          calendar.append(gap);
        }
      }
      for (let day = start; day <= end; day = move(day,1)) {
        const count = events.get(day)?.filter(row => row.status !== 'cancelado').length ?? 0;
        const entry = button('',() => {
          selected = day; showAll = false; preferences.onSelect?.(selected); draw();
          calendar.querySelector('[aria-pressed=true]')?.focus();
        });
        if (period === 'semana') entry.append(el('span',weekday.format(dateAt(day)).replace('.',''),'agenda-weekday'));
        entry.append(el('strong',String(Number(day.slice(-2)))));
        entry.setAttribute('aria-label',dateFormat.format(dateAt(day)) + (count ? ', ' + count + (count === 1 ? ' compromisso' : ' compromissos') : ''));
        if (day === today) entry.setAttribute('aria-current','date');
        entry.setAttribute('aria-pressed',String(day === selected));
        if (count) {
          const dot = el('span',null,'agenda-dot');
          dot.setAttribute('aria-hidden','true');
          entry.append(dot);
        }
        calendar.append(entry);
      }
    }
    selectedLabel.textContent = showAll ? 'Todos os dias' : fullDate.format(dateAt(selected));
    toggleAll.textContent = showAll ? 'Ver dia selecionado' : 'Todos os compromissos';
    toggleAll.setAttribute('aria-pressed',String(showAll));
    const rows = showAll ? items.filter(row => !row.arquivado) : events.get(selected) ?? [];
    results.replaceChildren(...(rows.length ? rows.map(original => {
      const row = agendaPresentation(original);
      const item = el('li');
      item.style.setProperty('--category-color',categoryColor(row.categoria,preferences.colors));
      const day = dayInZone(new Date(row.inicio),zone);
      const hour = row.dia_inteiro ? 'Dia inteiro' : localDateTime(row.inicio,zone).slice(11);
      const time = el('time',showAll ? dateFormat.format(dateAt(day)) + ' · ' + hour : hour);
      time.dateTime = row.inicio;
      const content = el('div',null,'agenda-event-content');
      content.append(el('h4',row.titulo,'agenda-event-title'),...(row.categoria ? [el('small',row.categoria,'agenda-category')] : []));
      if (row.local) content.append(el('small',row.local));
      if (row.categoria === 'Estudos' && /horário flexível/i.test(row.descricao ?? '')) content.append(el('small','Janela flexível'));
      if (row.status === 'previsto') content.append(el('small','Previsto'));
      if (row.status === 'cancelado' || row.status === 'concluido') {
        content.append(el('small',row.status === 'cancelado' ? 'Cancelado' : 'Concluído'));
      }
      const tools = preferences.details?.(row.id,original);
      if (tools) content.append(tools);
      item.append(time,content);
      return item;
    }) : [el('li',showAll ? 'Nenhum compromisso registrado.' : 'Sem compromissos registrados em ' + dateFormat.format(dateAt(selected)) + '.','muted')]));
  }
  function refresh() {
    const generation = ++requested;
    events = recorded;
    draw();
    if (!rules.length) return;
    const [start,end] = bounds(anchor,period);
    const from = start < today ? today : start;
    if (from > end) return;
    void projectedAgenda(rules,items,from,end).then(rows => {
      if (generation !== requested) return;
      const focusedLabel = calendar.contains(document.activeElement)
        ? document.activeElement.getAttribute('aria-label') : null;
      events = mapEvents(rows);
      draw();
      if (focusedLabel) [...calendar.querySelectorAll('button')]
        .find(entry => entry.getAttribute('aria-label') === focusedLabel)?.focus({preventScroll:true});
    }).catch(() => {
      if (generation === requested) periodLabel.textContent += ' · Projeção indisponível';
    });
  }
  refresh();
  const link = el('a','Planejar com ' + assistant);
  link.href = '#aurora';
  link.classList.add('button-link','planning-cta');
  link.prepend(icon('aurora'));
  const categories = [...new Set([...items,...rules].map(row => row.categoria ?? row.category)
    .filter(value => typeof value === 'string' && value && value.length <= 80))].sort((a,b) => a.localeCompare(b,'pt-BR'));
  const panel = el('details');
  if (preferences.save && categories.length) {
    const select = el('select');
    select.name = 'category';
    const label = el('label','Categoria da Agenda');
    label.append(select);
    for (const value of categories) {
      const option = el('option',value);
      option.value = value;
      select.append(option);
    }
    const editor = form('<label>Cor da categoria<input type="color" name="color" value="#623858"></label>',
      'Salvar cor',data => preferences.save(data.category,data.color));
    const sync = () => {
      editor.elements.color.value = categoryColor(select.value,preferences.colors);
    };
    select.onchange = sync;
    editor.prepend(label);
    sync();
    panel.append(el('summary','Cores das categorias'),editor);
  }
  const actions = el('div',null,'agenda-actions');
  if (preferences.create) {
    const add = button('Adicionar à agenda',() => preferences.create(selected));
    add.prepend(icon('adicionar'));
    actions.append(add);
  }
  actions.append(link);
  const overview = card('Seu calendário',tabs.group,controls,calendar,timeline,actions,...(panel.childElementCount ? [panel] : []));
  overview.classList.add('agenda-overview');
  return overview;
}
