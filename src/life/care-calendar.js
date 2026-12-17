import { el, list, periodSwitch } from '../ui.js';
import { entry } from '../planner/fields.js';
import { localDay } from './highlights.js';
import { hairCare, routineToday } from './recurrence.js';

const dateAt = day => new Date(day + 'T12:00Z');
const iso = date => date.toISOString().slice(0,10);
const names = new Intl.DateTimeFormat('pt-BR',{weekday:'short',timeZone:'UTC'});
const marks = {
  lavagem:['○','Lavagem'],hidratacao:['●','Hidratação'],nutricao:['◆','Nutrição'],
  reconstrucao:['▰','Reconstrução'],acidificacao:['▲','Acidificação'],lamelar:['✦','Água lamelar'],
};
const months = new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});

export function careDates(day, monthly) {
  const anchor = dateAt(day);
  if (!monthly) return {offset:0,days:Array.from({length:7},(_,index) =>
    iso(new Date(anchor.getTime() + index * 86400000)))};
  const year = anchor.getUTCFullYear(), month = anchor.getUTCMonth();
  const offset = (new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;
  const days = Array.from({length:new Date(Date.UTC(year,month+1,0)).getUTCDate()},(_,index) =>
    iso(new Date(Date.UTC(year,month,index+1))));
  return {offset,days};
}

export function careCalendar(today, rows, types, products, actions) {
  const root = el('div',null,'care-calendar');
  const grid = el('div',null,'care-grid');
  const panel = el('div');
  const heading = el('p',null,'care-period');
  const navigation = el('div',null,'care-period-nav');
  const previous = el('button','Anterior','quiet'), next = el('button','Próximo','quiet');
  const legend = el('ul',null,'care-legend');
  legend.setAttribute('aria-label','Legenda capilar');
  for (const [type,[symbol,label]] of [...Object.entries(marks),['varios',['+','Vários cuidados']],['livre',['—','Sem cuidado capilar']]]) {
    const item = el('li');
    const badge = el('span',symbol,'care-mark');
    badge.dataset.treatment = type;
    badge.setAttribute('aria-hidden','true');
    item.append(badge,el('span',label));
    legend.append(item);
  }
  let period = 'semana', anchor = today, selected = today;
  for (const [button,step] of [[previous,-1],[next,1]]) {
    button.type = 'button';
    button.onclick = () => {
      const date = dateAt(anchor);
      if (period === 'mes') {
        date.setUTCDate(1);
        date.setUTCMonth(date.getUTCMonth()+step);
      } else date.setUTCDate(date.getUTCDate()+7*step);
      anchor = selected = iso(date);
      draw();
    };
  }
  navigation.append(previous,heading,next);
  const switcher = periodSwitch([['semana','Semana'],['mes','Mês']],'Período de autocuidado','semana',value => {
    period = value;
    anchor = selected;
    draw();
  });
  panel.setAttribute('aria-live','polite');
  function show(items) {
    panel.replaceChildren(el('h3',selected === today ? 'Hoje' : localDay(selected)),
      list([...items].sort((a,b) => (a.time ?? '').localeCompare(b.time ?? '')),
        'Nenhum cuidado previsto para este dia.',row => {
          const item = entry(row.name);
          if (row.time) item.prepend(el('time',row.time,'care-time'));
          const completed = row.status === 'realizado' && row.date === selected;
          const product = products.get(row.product);
          item.append(el('p',[types[row.type],product?.name,completed ? 'Realizado' : ''].filter(Boolean).join(' · '),'muted'));
          const control = actions?.(row,selected,completed);
          if (control) item.append(control);
          return item;
        },'entries care-timeline'));
  }
  function draw() {
    const monthly = period === 'mes';
    const {offset,days} = careDates(anchor,monthly);
    heading.textContent = monthly ? months.format(dateAt(anchor)) : localDay(days[0]) + ' a ' + localDay(days.at(-1));
    grid.replaceChildren();
    if (monthly) for (const day of ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']) grid.append(el('span',day));
    for (let index=0;index<offset;index++) grid.append(el('span'));
    for (const day of days) {
      const date = dateAt(day);
      const items = routineToday(rows,day);
      const hair = [...new Set(items.filter(item => hairCare.has(item.type)).map(item => item.type))];
      const button = el('button',monthly ? String(date.getUTCDate()) : names.format(date).replace('.','')+' '+date.getUTCDate(),'quiet');
      button.type = 'button';
      const type = hair.length > 1 ? 'varios' : hair[0] ?? 'livre';
      const mark = el('span',marks[type]?.[0] ?? (type === 'varios' ? '+' : '—'),'care-mark');
      mark.dataset.treatment = type;
      mark.setAttribute('aria-hidden','true');
      button.append(mark);

      button.setAttribute('aria-label',localDay(day) + ', ' + (hair.map(type => marks[type][1]).join(', ') || 'sem cuidado capilar previsto'));
      button.setAttribute('aria-pressed',String(day === selected));
      if (day === today) button.setAttribute('aria-current','date');
      button.onclick = () => {
        selected = day;
        for (const other of grid.querySelectorAll('button')) other.setAttribute('aria-pressed',String(other === button));
        show(items);
      };
      grid.append(button);
    }
    show(routineToday(rows,selected));
  }
  draw();
  root.append(switcher.group,navigation,grid,legend,panel);
  return root;
}
