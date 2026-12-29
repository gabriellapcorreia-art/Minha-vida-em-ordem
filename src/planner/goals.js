import { planningTitle } from './planning-repair.js';
import { linkedEvaluation } from './evaluation-results-view.js';
import { externalKind } from './external-events.js';
import { celebrateCompleted } from './achievement-commands.js';
import { deadlineDescription, deadlineFields, deadlineOptions, validateDeadlineTrigger } from './deadline-options.js';
import { attachmentField, newPrivateDocument } from './private-attachments.js';
import { lifeFields } from '../life/operations.js';
import { localDay, privateCover } from '../life/highlights.js';
import { icon } from '../icons.js';
import { actionCard } from '../ui.js';
import { UserError } from '../errors.js';
import { goalModes, goalStates, goalProgress, number } from './rules.js';
import { card, el, list, line, area, editor, editForm, select, multiSelect, options, entry, required, text, fromStore } from './fields.js';

export function goalHistory(logs, start = '', end = '') {
  const superseded = new Set(logs.map(row => row.correctionOf).filter(Boolean));
  return [...logs].filter(row => (!start || row.date >= start) && (!end || row.date <= end))
    .sort((a,b) => (b.date ?? '').localeCompare(a.date ?? '')).map(row => ({
      ...row, label: (row.correctionOf ? 'Correção' : 'Original') + (superseded.has(row.id) ? ' · substituído' : ''),
    }));
}

export function goalCorrection(goal, original, value, reason) {
  const note = reason?.trim();
  if (!note) throw new UserError('Informe o motivo da correção.');
  return {
    kind:'progress',id:crypto.randomUUID(),before:null,
    fields:{ goal:goal.id,date:original.date,correctionOf:original.id,
      value:number(value.replace(',', '.'),{max:goal.mode === 'manual' ? 100 : Infinity}),note:note.slice(0,1000) },
    validate:(_,list) => {
      const current = list('goals').find(row => row.id === goal.id);
      if (!current || current.mode !== goal.mode) throw new UserError('A configuração da meta mudou. Revise a correção.');
      if (!list('progress').some(row => row.id === original.id && row.goal === goal.id) ||
          list('progress').some(row => row.correctionOf === original.id)) {
        throw new UserError('O lançamento já foi corrigido em outra sessão.');
      }
    },
  };
}

export async function goals(ctx) {
  const { planner, today, saved } = ctx;
  const canChoosePhoto = ctx.moduleCatalog.has('documentos');
  const [goals, logs, projects, tasks, habits, records, workouts, documents, rituals] = await Promise.all([
    planner.list('goals'), planner.list('progress'), planner.list('projects'), planner.list('tasks'),
    fromStore(ctx, 'habitos', 'habitos'), fromStore(ctx, 'habitos_registros', 'habitos'), ctx.enabledModules.includes('fitness') ? planner.list('treinos') : undefined,
    canChoosePhoto ? planner.list('documentos') : [], planner.list('rituais'),
  ]);
  const covers = new Map();
  for (const row of documents) {
    if (!row.archived && (row.image || /[.](jpg|png)$/i.test(row.attachment ?? ''))) covers.set(row.id,row);
  }
  const activeHabits = options(habits, 'nome');
  const events = rituals.filter(row => row.kind === externalKind);
  const modes = Object.fromEntries(Object.entries(goalModes).filter(([mode]) =>
    mode === 'projetos' ? ctx.enabledModules.includes('projetos') :
      mode === 'habitos' ? ctx.enabledModules.includes('habitos') : mode === 'treinos' ? ctx.enabledModules.includes('fitness') : true));
  const horizons = { livre: 'Sem período fixo', mensal: 'Mensal', trimestral: 'Trimestral', anual: 'Anual' };
  const photoFields = item => {
    if (!canChoosePhoto) return '';
    const choices = options([...covers.values()]);
    if (item.dreamPhoto && !choices.has(item.dreamPhoto)) choices.set(item.dreamPhoto,'Foto vinculada');
    return select('Foto privada do mural','dreamPhoto',choices,'Sem foto') +
      (planner.canRestoreLegacy ? attachmentField('dreamFile','Enviar foto privada',true) : line('Enviar foto PNG ou JPEG (até 256 KB)','dreamFile','file','accept="image/png,image/jpeg"'));
  };
  const fields = (item = {}) => line('Nome da meta', 'name', 'text', 'required maxlength="150"') + area('Descrição', 'description') +
    line('Prazo', 'deadline', 'date') + deadlineOptions(ctx.enabledModules.includes('projetos') ? tasks : [],events) + select('Horizonte da meta', 'horizon', horizons) +
    select('Meta maior', 'parentGoal', options(goals.filter(goal => goal.id !== item.id)), 'Sem meta maior') + select('Cálculo', 'mode', item.mode === 'treinos' ? {...modes,treinos:goalModes.treinos} : modes) +
    line('Alvo numérico', 'target', 'number', 'min="0.01" step="any"') + line('Unidade', 'unit', 'text') +
    multiSelect('Projetos vinculados', 'projects', options(projects)) +
    select('Situação da meta', 'state', goalStates) +
    '<label><input type="checkbox" name="dreamBoard"> Mostrar no mural dos sonhos</label>' +
    photoFields(item);
  async function save(data, row, node) {
    const linkedProjects = new FormData(node).getAll('projects');
    if (data.mode === 'projetos' && !linkedProjects.length) throw new UserError('Vincule um projeto para calcular por tarefas.');
    const target = ['numerico', 'habitos', 'treinos'].includes(data.mode) ? number(data.target, { min: data.mode === 'numerico' ? .01 : 1, integer: data.mode !== 'numerico' }) : 100;
    if (row?.mode && row.mode !== data.mode && logs.some(log => log.goal === row.id)) {
      throw new UserError('Crie outra meta para trocar o tipo de cálculo sem perder o histórico.');
    }
    const fields = {
      name: required(data.name), description: text(data.description), ...deadlineFields(data), mode: data.mode,
      target, unit: data.mode === 'manual' ? '%' : text(data.unit), projects: linkedProjects,
      state: data.state, horizon: data.horizon, parentGoal: data.parentGoal, habits: row?.habits ?? [], createdDay: row?.createdDay ?? today,
    };
    fields.dreamBoard = Boolean(data.dreamBoard);
    if (row?.importPackage) fields.dreamSelected = fields.dreamBoard;
    if (data.dreamPhoto !== undefined) {
      if (!data.dreamFile?.size && data.dreamPhoto && data.dreamPhoto !== row?.dreamPhoto && !covers.has(data.dreamPhoto)) throw new UserError('A foto escolhida está indisponível.');
      fields.dreamPhoto = data.dreamPhoto || null;
    }
    if (data.state === 'concluida' && row?.state !== data.state) fields.completedDay = today;
    const goalId = row?.id ?? crypto.randomUUID();
    const photoMetadata = {name:'Mural · ' + fields.name.slice(0,140),category:'Metas',related:'goals:' + goalId};
    const photo = !data.dreamFile?.size || !canChoosePhoto ? null : planner.canRestoreLegacy ?
      await newPrivateDocument(ctx,data.dreamFile,photoMetadata,{photo:true}) : {
        kind:'documentos',id:crypto.randomUUID(),before:null,
        fields:await lifeFields('documentos',{...photoMetadata,date:today,file:data.dreamFile}),
      };
    if (photo) fields.dreamPhoto = photo.id;
    const validate = (candidate, list) => {
      validateDeadlineTrigger(candidate,list('tasks'),undefined,list('rituais').filter(row => row.kind === externalKind));
      const all = new Map(list('goals').map(goal => [goal.id,goal]));
      if (!photo && fields.dreamPhoto && fields.dreamPhoto !== row?.dreamPhoto && !list('documentos').some(doc => doc.id === fields.dreamPhoto && !doc.archived &&
        (doc.image || /[.](jpg|png)$/i.test(doc.attachment ?? '')))) throw new UserError('A foto escolhida está indisponível.');
      if (linkedProjects.some(id => !list('projects').some(project => project.id === id))) throw new UserError('Um projeto vinculado está indisponível.');
      const history = new Set([candidate.id]);
      let parent = candidate.parentGoal;
      while (parent) {
        if (history.has(parent) || !all.has(parent)) throw new UserError('Escolha uma linhagem válida de metas, sem ciclos.');
        history.add(parent);
        parent = all.get(parent).parentGoal;
      }
    };
    if (photo || row) await planner.commitAurora(crypto.randomUUID(),[
      ...(photo ? [photo] : []),{kind:'goals',id:goalId,before:row ?? null,fields,validate},
    ]);
    else await planner.save('goals',fields,undefined,validate);
    await saved('Meta salva.');
  }
  const create = actionCard('Nova meta','Adicionar meta',editor(fields(), 'Criar meta', { horizon: 'livre' }, (data, form) => save(data, undefined, form)));
  const yearOf = row => String(row.importYear ?? (row.deadline || row.createdDay || today).slice(0,4));
  const years = [...new Set([today.slice(0,4),...goals.map(yearOf)])].sort();
  const year = years.includes(ctx.goalYear) ? ctx.goalYear : goals.some(row=>row.importYear === 2027) && today < '2027-01-01' ? '2027' : today.slice(0,4);
  const yearLabel = el('label','Ano das metas');
  const yearPicker = el('select');
  yearPicker.dataset.previewControl = 'true';
  for (const value of years) {
    const option = el('option',value);
    option.value = value;
    yearPicker.append(option);
  }
  yearPicker.value = year;
  yearPicker.onchange = () => ctx.goalYearChanged?.(yearPicker.value);
  yearLabel.append(yearPicker);
  const visible = goals.filter(row=>yearOf(row) === year && !row.planningReference)
    .sort((a,b) => (a.horizon === 'mensal') - (b.horizon === 'mensal'));
  const renderGoal = row => {
    const node = entry(row.importPackage ? planningTitle(row.name) || row.name : row.name);
    node.id = 'goal-detail-' + row.id;
    node.tabIndex = -1;
    const { value, target, unit } = goalProgress(row, { logs, tasks, records, habits, workouts, today });
    node.append(el('p', goalStates[row.state] + ' · ' + (value === null ? 'Ative Fitness para acompanhar' : target ? value + ' de ' + target + ' ' + unit : 'Sem tarefas no projeto')),
      el('p', row.description));
    const deadline = deadlineDescription(row,tasks,events);
    if (deadline) node.append(el('p',deadline));
    if (row.planningCondition) node.append(el('p',row.planningCondition,'muted'));
    const linkedTasks = tasks.filter(task=>row.planningTaskIds?.includes(task.id));
    if (linkedTasks.length) node.append(el('p','Acompanhamento pela tarefa: ' + linkedTasks.map(task=>task.name).join(', ')));
    const evaluation = ctx.enabledModules.includes('evolucao') && linkedEvaluation(rituals,'goal',row.id);
    if (evaluation) node.append(evaluation);
    if (row.horizon && row.horizon !== 'livre') node.append(el('p', horizons[row.horizon]));
    const parent = goals.find(goal => goal.id === row.parentGoal);
    if (parent) node.append(el('p', 'Etapa de ' + parent.name));
    const children = goals.filter(goal => goal.parentGoal === row.id);
    if (children.length) node.append(el('p', children.filter(goal => goal.state === 'concluida').length + '/' + children.length + ' etapas concluídas.'));
    const linked = (row.habits ?? []).map(id => activeHabits.get(id)).filter(Boolean);
    if (linked.length) node.append(el('p', 'Hábitos vinculados: ' + linked.join(', ')));
    const linkedProjects = projects.filter(item => (row.projects ?? [row.project]).includes(item.id));
    if (linkedProjects.length) node.append(el('p', 'Projetos vinculados: ' + linkedProjects.map(item => item.name).join(', ')));
    if (target && value !== null) {
      const progress = el('progress');
      progress.max = target;
      progress.value = Math.min(value, target);
      progress.setAttribute('aria-label', 'Progresso de ' + row.name);
      node.append(progress);
    }
    node.append(editForm('Editar meta', fields(row), 'Salvar meta', { ...row, projects: row.projects ?? [row.project] }, (data, form) => save(data, row, form)));
    if (activeHabits.size) {
      node.append(editForm('Vincular ou remover hábito', select('Hábito', 'habit', activeHabits), 'Atualizar vínculo', {}, async data => {
        if (!activeHabits.has(data.habit)) throw new UserError('Hábito indisponível.');
        const known = row.habits ?? [];
        const current = known.includes(data.habit) ? known.filter(id => id !== data.habit) : [...known, data.habit];
        await planner.commitAurora(crypto.randomUUID(),[{kind:'goals',id:row.id,before:row,fields:{habits:current}}]);
        await saved('Vínculo atualizado.');
      }));
    }
    if (!row.planningTaskIds?.length && ['manual', 'numerico'].includes(row.mode)) {
      node.append(editForm('Registrar progresso', line('Valor do progresso', 'value', 'number', 'required min="0" step="any"') +
        area('Observação', 'note'), 'Registrar', {}, async data => {
        await planner.save('progress', { goal: row.id, date: today, value: number(data.value, { max: row.mode === 'manual' ? 100 : Infinity }), note: text(data.note) });
        await saved('Progresso registrado.');
      }));
      const history = el('div');
      history.setAttribute('aria-live', 'polite');
      const source = logs.filter(log => log.goal === row.id);
      const draw = (start = '', end = '') => history.replaceChildren(list(goalHistory(source, start, end), 'Sem registros no período.', item => {
        const li = entry();
        li.append(el('p', [localDay(item.date), item.label, item.value, item.note].filter(value => value !== '').join(' · ')));
        if (!source.some(other => other.correctionOf === item.id) && item.date <= today) {
          li.append(editForm('Corrigir lançamento',line('Valor corrigido','value','number','required min="0" step="any"') +
            area('Motivo da correção','reason'),'Confirmar correção de progresso',item,async data => {
              await planner.commitAurora(crypto.randomUUID(),[goalCorrection(row,item,data.value,data.reason)],[],
                [{kind:'goals',before:row}]);
              await saved('Progresso corrigido.');
            }));
        }
        return li;
      }));
      draw();
      node.append(editor(line('Início do histórico', 'start', 'date') + line('Fim do histórico', 'end', 'date'),
        'Filtrar histórico', {}, data => {
          if (data.start && data.end && data.start > data.end) throw new UserError('O fim precisa ser igual ou posterior ao início.');
          draw(data.start, data.end);
        }), history);
    }
    node.append(...celebrateCompleted(ctx,'goals',row));
    return node;
  };
  const portfolio = card('Minhas metas');
  const areas = new Map(rituals.flatMap(plan=>(plan.areaNotes ?? []).map(note=>{
    const [key,label] = note.split(' · ');
    return [key,label?.replace(/^[-–—]+\s*/,'')];
  })).filter(([,label])=>label));
  const group = new Map();
  for (const row of visible) {
    const label = areas.get(row.importArea) ?? (row.importPackage ? 'Metas gerais do planejamento' : '');
    const key = row.horizon === 'mensal' ? (label ? label + ' · metas mensais' : 'Metas mensais') : label;
    if (!group.has(key)) group.set(key,[]);
    group.get(key).push(row);
  }
  const openGoal = new Map();
  for (const [label,rows] of group) {
    const entries = () => list(rows,'',row => {
      if (!row.importPackage) return renderGoal(row);
      const item = el('li');
      const details = el('details');
      details.dataset.goal = row.id;
      details.append(el('summary',planningTitle(row.name) || row.name));
      const load = () => { if (details.childElementCount === 1) details.append(renderGoal(row)); };
      details.addEventListener('toggle',() => { if (details.open) load(); });
      item.append(details);
      return item;
    },'entries goal-portfolio');
    if (!label) portfolio.append(entries());
    else {
      const section = el('details',null,'project-list-row');
      section.append(el('summary',label + ' · ' + rows.length));
      const load = () => { if (section.childElementCount === 1) section.append(entries()); };
      section.addEventListener('toggle',() => { if (section.open) load(); });
      for (const row of rows) openGoal.set(row.id,() => {
        load();
        section.open = true;
        const details = [...section.querySelectorAll('[data-goal]')].find(item=>item.dataset.goal === row.id);
        if (details && details.childElementCount === 1) details.append(renderGoal(row));
        if (details) details.open = true;
      });
      portfolio.append(section);
    }
  }
  if (!group.size) portfolio.append(el('p','Nenhuma meta cadastrada neste ano.','muted'));
  const [journey,mural] = goalOverview(ctx,visible,covers,{logs,tasks,records,habits,workouts,today},year,openGoal);
  const links = el('div',null,'lot-two-links');
  links.setAttribute('role','group');
  links.setAttribute('aria-label','Seções de metas e sonhos');
  for (const [label,section] of [['Vision board',mural],['Minhas metas',portfolio],['Criar uma meta',create]]) {
    const button = el('button',label,'quiet');
    button.type = 'button';
    button.onclick = () => {
      if (section === create) {
        create.querySelector('details').open = true;
        create.querySelector('input').focus();
      } else {
        const heading = section.querySelector('h2');
        heading.tabIndex = -1;
        heading.focus();
      }
    };
    links.append(button);
  }
  return [yearLabel,journey,links,mural,create,portfolio];
}


export function goalYearSummary(rows,year,today) {
  const scoped = rows.filter(row => row.state !== 'arquivada' && String(row.importYear ?? (row.deadline || row.createdDay || '').slice(0,4)) === year);
  const completed = scoped.filter(row => row.state === 'concluida' &&
    row.completedDay >= year + '-01-01' && row.completedDay <= today && row.completedDay <= year + '-12-31').length;
  return {total:scoped.length,completed,active:scoped.filter(row => row.state === 'ativa').length};
}

function goalOverview(ctx,goals,covers,source,year,openGoal) {
  const {total,completed,active} = goalYearSummary(goals,year,ctx.today);
  const meter = el('progress');
  meter.max = total || 1;
  meter.value = completed;
  meter.setAttribute('aria-label','Metas concluídas na jornada anual');
  const journey = card('Minha jornada · ' + year,
    ...(total ? [el('p',Math.round(completed / total * 100) + '%','journey-value')] : []),
    el('p',total ? completed + ' de ' + total + ' concluídas · ' + active + ' ativas' : 'Nenhuma meta atribuída a este ano.'),
    ...(total ? [meter] : []));
  const info = el('details',null,'journey-info');
  const summary = el('summary','ⓘ');
  summary.setAttribute('aria-label','Como calculamos o progresso anual');
  info.append(summary,el('small','Inclui metas não arquivadas com prazo no ano, ou criadas no ano quando não têm prazo.'));
  journey.append(info);
  journey.classList.add('goal-journey','goal-journey-editorial');
  const board = el('div',null,'dream-board');
  for (const row of goals.filter(item => item.dreamBoard && item.state !== 'arquivada' && (!item.importPackage || item.dreamPhoto || item.dreamSelected))) {
    const tile = el('article',null,'dream-tile');
    const cover = privateCover(ctx,covers.get(row.dreamPhoto),'Foto de referência para ' + row.name);
    const artwork = el('div',null,'dream-art');
    const symbol = el('div',null,'dream-symbol');
    symbol.append(icon('metas'),el('small','Sem imagem'));
    artwork.append(symbol);
    if (cover) artwork.append(cover);
    const detail = el('a',row.name,'dream-title');
    detail.href = '#goal-detail-' + row.id;
    detail.onclick = event => {
      openGoal.get(row.id)?.();
      const target = document.getElementById(detail.hash.slice(1));
      if (!target) return;
      event.preventDefault();
      const section = target.closest('details');
      if (section) section.open = true;
      target.scrollIntoView({block:'start'});
      target.focus({preventScroll:true});
    };
    tile.append(artwork,detail);
    if (row.deadline) tile.append(el('p',localDay(row.deadline),'dream-deadline'));
    const {value,target} = goalProgress(row,source);
    if (value !== null && target > 0) {
      const progress = el('progress');
      progress.max = target;
      progress.value = Math.min(value,target);
      progress.setAttribute('aria-label','Progresso de ' + row.name);
      tile.append(progress,el('small',new Intl.NumberFormat('pt-BR',{style:'percent'}).format(progress.value / target)));
    }
    board.append(tile);
  }
  if (!board.childElementCount) {
    const placeholder = el('div',null,'dream-empty');
    placeholder.append(icon('metas'),el('p','Seu mural começa com uma meta. Marque a opção de exibi-la aqui e adicione uma foto quando quiser.'));
    board.append(placeholder);
  }
  const mural = card('Meu mural dos sonhos',board);
  mural.classList.add('dream-feature');
  return [journey,mural];
}
