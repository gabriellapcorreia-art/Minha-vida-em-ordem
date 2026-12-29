const original = 'planejamento-mestre-2027';
const revision = 'indicadores-janeiro-2027-v5';

// Each pair represents the same deliverable in the January goals and execution plan.
const links = new Map([
  ['meta-jan-973','tarefa-operacional-7'],
  ['meta-jan-975','ajustes-app'],
  ['meta-jan-981','consultar-consorcio'],
  ['meta-jan-989','organizar-saude-familiar'],
  ['meta-jan-1001','alinhamento-negocio'],
]);
const taskSources = new Set(['integracao-operacional-2027-consolidada','execucao-janeiro-2027-v4']);

export async function prepareSourceIndicators(ctx,rituals,pending) {
  if (rituals.some(row=>row.kind === revision) ||
      !rituals.some(row=>row.kind === 'planejamento-importado' && row.packageKey === original && row.year === 2027)) return null;
  const [goals,tasks,logs] = await Promise.all(['goals','tasks','progress'].map(kind=>ctx.planner.list(kind)));
  const taskPool = [...tasks,...pending.filter(row=>row.kind === 'tasks' && !row.before).map(row=>({...row.fields,id:row.id}))];
  const changes = [];
  const preview = {goalIndicators:0,conditionalGoals:0};
  for (const goal of goals) {
    if (goal.importPackage !== original || goal.importYear !== 2027 || goal.state !== 'ativa' ||
        goal.mode !== 'manual' || logs.some(log=>log.goal === goal.id)) continue;
    if (goal.importKey === 'meta-jan-987' && !goal.planningCondition && !goal.deadline) {
      changes.push({kind:'goals',id:goal.id,before:goal,fields:{state:'pausada',planningCondition:'Conforme necessidade e disponibilidade'}});
      preview.conditionalGoals++;
      continue;
    }
    if (goal.planningTaskIds?.length) continue;
    const sourceKey = links.get(goal.importKey);
    if (!sourceKey) continue;
    const matches = taskPool.filter(row=>row.importYear === 2027 && taskSources.has(row.importPackage) &&
      row.importKey === sourceKey && !['cancelada','arquivada'].includes(row.state));
    if (matches.length !== 1) continue;
    const task = matches[0];
    changes.push({kind:'goals',id:goal.id,before:goal,fields:{planningTaskIds:[task.id]}});
    preview.goalIndicators++;
  }
  if (!changes.length) return null;
  const identity = {kind:revision};
  changes.push({kind:'rituais',id:crypto.randomUUID(),identity,before:null,fields:identity});
  return {changes,preview,checks:[{kind:'tasks',filter:{},rows:tasks},{kind:'progress',filter:{},rows:logs}]};
}
