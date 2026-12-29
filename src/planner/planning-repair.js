import { prepareSourceIndicators } from './goal-source-repair.js';
import { prepareSkincareRepair } from './skincare-repair.js';
import { prepareJanuaryIntegration } from './january-integration.js';
import { prepareScheduleRepair } from './planning-schedule-repair.js';
import { normalize } from '../domain.js';
import { UserError } from '../errors.js';

const source = 'planejamento-mestre-2027';
const version = 'revisao-operacional-2027-v1';

export function planningTitle(value) {
  return value.trim().replace(/^(?:#{1,6}\s+|[-*]\s+|\d+\\?[.)]\s+)/,'')
    .replace(/\\([.$*_[\]()])/g,'$1').replace(/\*\*([^*]+)\*\*/g,'$1').trim();
}

export async function preparePlanningRepair(ctx) {
  if (!ctx.userId) throw new UserError('Entre na conta do planejamento.');
  const [rituals,goals,experience] = await Promise.all(['rituais','goals','experience'].map(kind=>ctx.planner.list(kind)));
  if (!rituals.some(row=>row.kind === 'planejamento-importado' && row.packageKey === source && row.year === 2027)) return null;
  const previous = rituals.some(row=>row.kind === version);
  const changes = [];
  const preview = {titles:0,references:0,water:false};
  for (const row of previous ? [] : goals) {
    if (row.importPackage !== source || row.importYear !== 2027) continue;
    const name = planningTitle(row.name);
    if (!name) continue;
    const reference = /^anual-\d+-\d+$/.test(row.importKey ?? '') && /^(?:fonte:|listas? literais?\b)/.test(normalize(name));
    if (reference && row.state !== 'arquivada') {
      changes.push({kind:'goals',id:row.id,before:row,fields:{state:'arquivada',planningReference:true}});
      preview.references++;
    } else if (!reference && name !== row.name) {
      changes.push({kind:'goals',id:row.id,before:row,fields:{name}});
      preview.titles++;
    }
  }
  const prefs = experience[0];
  if (!previous && prefs && prefs.waterGoal == null) {
    changes.push({kind:'experience',id:prefs.id,before:prefs,fields:{waterGoal:2000}});
    preview.water = true;
  }
  const operational = rituals.some(row=>row.kind === 'planejamento-importado' && row.complementOf === source &&
    row.packageKey === 'integracao-operacional-2027-consolidada');
  if (operational && !previous) {
    const [workouts,children,family] = await Promise.all(['treinos','dependentes','familia'].map(kind=>ctx.planner.list(kind)));
    const add = (kind,fields) => {
      const id = crypto.randomUUID();
      changes.push({kind,id,before:null,fields:{...fields,importPackage:version,importYear:2027}});
    };
    for (const date of ['2027-01-04','2027-01-06','2027-01-11','2027-01-13']) {
      if (workouts.some(row=>row.date === date && !row.archived)) continue;
      add('treinos',{name:'Academia · adaptação de janeiro',modality:'Musculação',date,status:'previsto',
        note:'Janela de referência das 8h às 9h, condicionada à saúde e recuperação. Sem confirmação de presença.'});
      preview.fitness = (preview.fitness ?? 0) + 1;
    }
    const child = children.find(row=>row.importPackage === 'integracao-operacional-2027-consolidada' && row.importKey === 'espaco-filha');
    if (child && !family.some(row=>row.child === 'dependentes:' + child.id && row.type === 'escolar' && !row.archived)) {
      add('familia',{name:'Rotina escolar · turno da tarde',type:'escolar',child:'dependentes:' + child.id,status:'previsto',
        note:'Turno indicado no planejamento. Dias, horário e calendário escolar sem confirmação.'});
      preview.family = 1;
    }
  }
  if (changes.length) {
    const identity = {kind:version};
    changes.push({kind:'rituais',id:crypto.randomUUID(),identity,before:null,fields:identity});
  }
  const structureVersion = 'organizacao-operacional-2027-v3';
  if (!rituals.some(row=>row.kind === structureVersion)) {
    const [projects,tasks] = await Promise.all([ctx.planner.list('projects'),ctx.planner.list('tasks')]);
    const concepts = new Set(['coragem','compromisso comigo','desenvolvimento intelectual']);
    for (const row of projects) {
      if (row.importPackage !== source || row.importYear !== 2027 || !row.importKey) continue;
      const name = planningTitle(row.name);
      const linked = tasks.some(task=>task.project === row.id) ||
        goals.some(goal=>goal.project === row.id || goal.projects?.includes(row.id)) ||
        rituals.some(item=>item.project === row.id);
      const move = concepts.has(normalize(name)) && !linked && !row.nextAction && !row.strategic &&
        !row.planningRole && ['ideia','planejado'].includes(row.state);
      if (!move && (!name || name === row.name)) continue;
      changes.push({kind:'projects',id:row.id,before:row,fields:{
        ...(name && name !== row.name ? {name} : {}),...(move ? {planningRole:'reference'} : {}),
      }});
      if (move) preview.concepts = (preview.concepts ?? 0) + 1;
      if (name !== row.name) preview.projectTitles = (preview.projectTitles ?? 0) + 1;
    }
    if (preview.concepts || preview.projectTitles) {
      changes.push({kind:'rituais',id:crypto.randomUUID(),identity:{kind:structureVersion},before:null,fields:{kind:structureVersion}});
    }
  }
  const schedule = await prepareScheduleRepair(ctx,rituals);
  const january = await prepareJanuaryIntegration(ctx,rituals);
  const skincare = await prepareSkincareRepair(ctx,rituals);
  const indicators = await prepareSourceIndicators(ctx,rituals,january?.changes ?? []);
  const indicatorChanges = [];
  for (const row of indicators?.changes ?? []) {
    const existing = changes.find(item=>item.id === row.id && item.kind === row.kind);
    if (existing) Object.assign(existing.fields,row.fields);
    else indicatorChanges.push(row);
  }
  if (!changes.length && !schedule && !january && !skincare && !indicatorChanges.length) return null;
  return {owner:ctx.userId,id:crypto.randomUUID(),changes:[...changes,...schedule?.changes ?? [],...january?.changes ?? [],...skincare?.changes ?? [],...indicatorChanges],
    preview:{...preview,...schedule?.preview,...january?.preview,...indicators?.preview,...(skincare && {skincare:true})},legacy:[...schedule?.legacy?.filter(row=>!skincare?.legacy.some(step=>step.id === row.id)) ?? [],...skincare?.legacy ?? []],checks:[...schedule?.checks ?? [],...january?.checks ?? [],...skincare?.checks ?? [],...indicators?.checks ?? []],agenda:schedule?.agenda};
}

export async function applyPlanningRepair(ctx,plan) {
  if (ctx.userId !== plan.owner) throw new UserError('Confirme na conta que gerou a prévia.');
  if (plan.agenda && JSON.stringify(await ctx.store.list('agenda')) !== JSON.stringify(plan.agenda)) {
    throw new UserError('A Agenda mudou após a prévia. Confira a correção novamente.');
  }
  return ctx.planner.commitAurora(plan.id,plan.changes,plan.legacy,plan.checks,undefined,plan.owner);
}
