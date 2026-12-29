import { icon } from '../icons.js';
import { card, edit, el } from '../ui.js';
import { editor, line } from '../planner/fields.js';
import { executeCommand } from './aurora.js';

export function waterProgress(ctx,hydration,day = ctx.today) {
  const amount = hydration.filter(row => row.date === day && !row.archived).reduce((sum,row) => sum + row.volume,0);
  const goal = ctx.personal?.waterGoal;
  const number = new Intl.NumberFormat('pt-BR',{useGrouping:'always'});
  const volume = value => number.format(value);
  return {amount,goal,label:goal ? volume(amount) + ' ml / ' + volume(goal) + ' ml' : amount ? volume(amount) + ' ml registrados hoje' : 'Sem registro hoje'};
}

export function waterGlass(amount,goal) {
  const glass = el('div',null,'water-glass');
  glass.title = goal ? 'Progresso da meta individual' : 'Escala visual até 1 litro, sem meta automática';
  glass.setAttribute('aria-hidden','true');
  const ns = 'http://www.w3.org/2000/svg';
  const cup = document.createElementNS(ns,'svg');
  cup.setAttribute('viewBox','0 0 24 32');
  cup.setAttribute('focusable','false');
  const fill = document.createElementNS(ns,'rect');
  const height = Math.min(24,Math.max(0,amount / (goal || 1000) * 24));
  fill.setAttribute('x','6');
  fill.setAttribute('y',String(28 - height));
  fill.setAttribute('width','12');
  fill.setAttribute('height',String(height));
  fill.setAttribute('rx','2');
  fill.classList.add('water-svg-fill');
  const rim = document.createElementNS(ns,'path');
  rim.setAttribute('d','M4 3h16v21a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z');
  rim.classList.add('water-svg-rim');
  cup.append(fill,rim);
  glass.classList.add('water-glass-illustrated');
  glass.append(cup);
  return glass;
}

export function waterTile(ctx,hydration) {
  const {amount,goal,label} = waterProgress(ctx,hydration);
  const glass = waterGlass(amount,goal);
  const addWater = editor(line('Quantidade de água (ml)','volume','number','required min="1" max="10000" step="1"'),
    'Registrar água',{volume:250},async data => {
      const notice = await executeCommand(ctx,'registrar hidratação ' + data.volume + ' ml');
      await ctx.saved(notice);
    });
  addWater.classList.add('water-entry');
  const presets = el('div',null,'water-shortcuts');
  for (const value of (ctx.personal?.waterShortcuts?.length ? ctx.personal.waterShortcuts : [150,250,500]).slice(0,3)) {
    if (!Number.isInteger(value) || value < 1 || value > 10000) continue;
    const button = el('button','+' + value + ' ml','quiet');
    button.type = 'button';
    button.onclick = () => {
      if (addWater.querySelector('button').disabled) return;
      addWater.elements.volume.value = value;
      addWater.requestSubmit();
    };
    presets.append(button);
  }
  const action = edit('Adicionar água',addWater);
  const link = el('a','Ver hidratação','home-shortcut');
  link.href = '#fitness';
  const measurement = el('div',null,'water-measurement');
  const content = el('div',null,'water-panel-content');
  content.append(el('p',label),presets);
  measurement.replaceChildren(glass,content);
  const tools = edit('Opções de hidratação',action);
  tools.append(link);
  const result = dailyTile('Hidratação','agua',measurement,tools);
  result.classList.add('bento-water');
  return result;
}

export function dailyProgress(completed,total,label) {
  const meter = el('div',null,'habit-ring');
  meter.setAttribute('role','progressbar');
  meter.setAttribute('aria-label',label);
  meter.setAttribute('aria-valuemax',String(total || 1));
  meter.setAttribute('aria-valuenow',String(completed));
  meter.style.setProperty('--progress', (total ? completed / total * 100 : 0) + '%');
  meter.append(el('span',total ? completed + '/' + total : '—'));
  return meter;
}

export function dailyTile(title,name,...children) {
  const section = card(title,...children);
  section.classList.add('daily-tile');
  section.querySelector('h2').prepend(icon(name));
  return section;
}
