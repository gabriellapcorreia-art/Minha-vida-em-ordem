import { ritualDay } from './ritual-day.js';
import { run } from '../ui.js';
import { UserError } from '../errors.js';
import { card, el, editForm, select, area } from './fields.js';

export const routineVersions = { minima:'Mínima',habitual:'Habitual',completa:'Completa' };
const dayTypes = { util:'Dias úteis',fim:'Finais de semana',feriado:'Feriados cadastrados' };
const validVersion = value => Object.hasOwn(routineVersions,value);
const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
  new Date(day).toISOString().slice(0,10) === day;

export function chooseRoutine(rows,date,today) {
  const saved = ritualDay(rows,date)?.adaptableRoutine;
  if (validVersion(saved?.version)) return saved;
  if (date < today) return {version:'completa',excluded:[]};
  const settings = rows.find(row => row.kind === 'rotina-adaptavel')?.settings;
  const weekday = new Date(date + 'T12:00Z').getUTCDay();
  const kind = settings?.holidays?.includes(date) ? 'feriado' : [0,6].includes(weekday) ? 'fim' : 'util';
  const version = settings?.defaults?.[kind] ?? 'completa';
  return routineSnapshot(settings,version);
}

export function routineSnapshot(settings,version) {
  return {version,excluded:Object.entries(settings?.activities ?? {})
    .filter(([,included]) => Array.isArray(included) && !included.includes(version)).map(([id]) => id)};
}

export function routineState(selection, reference, status) {
  if (['concluido','nao_concluido'].includes(status)) return status;
  return selection.excluded?.includes(reference) ? 'dispensado' : 'previsto';
}

export function routineVersionsView(ctx, rows, activities, progress) {
  const settingsRow = rows.find(row => row.kind === 'rotina-adaptavel');
  const settings = settingsRow?.settings ?? {defaults:{},activities:{},holidays:[]};
  const current = chooseRoutine(rows,ctx.date,ctx.today);
  const versionForm = el('div',null,'segmented routine-versions');
  versionForm.setAttribute('role','group');
  versionForm.setAttribute('aria-label','Versão desta rotina');
  for (const [version,label] of Object.entries(routineVersions)) {
    const button = el('button',label,'quiet');
    button.type = 'button';
    button.setAttribute('aria-pressed',String(version === current.version));
    button.onclick = () => run(button,async () => {
      const fresh = (await ctx.planner.list('rituais')).find(row => row.kind === 'rotina-adaptavel')?.settings;
      await ctx.planner.saveDay(ctx.date,{adaptableRoutine:routineSnapshot(fresh,version)});
      await ctx.saved('Versão do dia atualizada. Os registros anteriores foram preservados.');
    });
    versionForm.append(button);
  }
  const preferences = Object.entries(dayTypes).map(([key,label]) => select(label,key,routineVersions)).join('') +
    area('Feriados a considerar (AAAA-MM-DD, uma data por linha)','holidays');
  const save = async next => {
    const id = settingsRow?.id ?? crypto.randomUUID();
    await ctx.planner.commitAurora(crypto.randomUUID(),[{
      kind:'rituais',identity:{kind:'rotina-adaptavel'},id,
      before:settingsRow ?? null,fields:{id,kind:'rotina-adaptavel',settings:next},
    }]);
    await ctx.saved('Preferências da rotina salvas.');
  };
  const perActivity = activities.size ? editForm('Organizar uma atividade por versão',
    select('Atividade','reference',activities) +
    Object.entries(routineVersions).map(([key,label]) =>
      '<label><input type="checkbox" name="' + key + '"> Incluir na versão ' + label.toLowerCase() + '</label>').join(''),
    'Salvar versões da atividade',Object.fromEntries(Object.keys(routineVersions).map(key => [key,true])),async data => {
      if (!activities.has(data.reference)) throw new UserError('Escolha uma atividade da rotina.');
      await save({...settings,activities:{...settings.activities,[data.reference]:Object.keys(routineVersions).filter(key => data[key])}});
    }) : null;
  if (perActivity) {
    const form = perActivity.querySelector('form');
    const reference = form.elements.reference;
    const draw = () => {
      const included = settings.activities[reference.value] ?? Object.keys(routineVersions);
      for (const key of Object.keys(routineVersions)) form.elements[key].checked = included.includes(key);
    };
    reference.onchange = draw;
    draw();
  }
  const guide = el('details');
  guide.append(el('summary','O que muda em cada versão'),
    el('p','Mínima · concentra os cuidados essenciais definidos no planejamento.'),
    el('p','Habitual · segue a rotina de referência e os compromissos do dia.'),
    el('p','Completa · inclui as atividades opcionais já configuradas.'));
  return card('Versão da rotina',el('p','Ativa: ' + routineVersions[current.version] + (progress.total ? ' · ' + progress.checked + ' de ' + progress.total + ' marcados' : ''),'muted'),versionForm,guide,
    editForm('Preferências para cada tipo de dia',preferences,'Salvar preferências da rotina',
      {...Object.fromEntries(Object.keys(dayTypes).map(key => [key,settings.defaults[key] ?? 'completa'])),
        holidays:settings.holidays.join('\n')},async data => {
        const holidays = [...new Set(data.holidays.split(/\s+/).filter(Boolean))];
        if (holidays.length > 120 || holidays.some(day => !validDay(day)) || Object.keys(dayTypes).some(key => !validVersion(data[key]))) {
          throw new UserError('Confira as datas e as versões escolhidas.');
        }
        await save({...settings,holidays,defaults:Object.fromEntries(Object.keys(dayTypes).map(key => [key,data[key]]))});
      }),...(perActivity ? [perActivity] : []));
}
