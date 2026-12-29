import { normalize } from '../domain.js';

const revision = 'skincare-em-dois-periodos-2027';
const originalName = 'skincare manha com protetor e noite';
const periods = [['manha','Skincare da manhã com protetor'],['noite','Skincare da noite']];

export async function prepareSkincareRepair(ctx,rituals) {
  if (!ctx.planner.canCommitMixed || !ctx.enabledModules?.includes('habitos') || !ctx.today ||
      rituals.some(row=>row.kind === revision) ||
      !rituals.some(row=>row.kind === 'planejamento-importado' && row.packageKey === 'integracao-operacional-2027-consolidada')) return null;
  const [habits,items,goals,reminders] = await Promise.all([
    ctx.store.list('habitos'),ctx.planner.list('checklistItems'),ctx.planner.list('goals'),ctx.planner.list('reminders'),
  ]);
  const matching = habits.filter(row=>row.categoria === 'Planejamento' && normalize(row.nome) === originalName);
  if (matching.length !== 1 || matching[0].ativo === false) return null;
  const previous = matching[0];
  const [rule] = previous.programacao ?? [];
  if (previous.programacao?.length !== 1 || rule.mode !== 'diaria' || rule.waitingEvent || rule.until ||
      goals.some(row=>row.habits?.includes(previous.id)) ||
      reminders.some(row=>row.source === 'habito:' + previous.id)) return null;
  const matches = periods.map(([, name])=>habits.filter(row=>normalize(row.nome) === normalize(name)));
  if (matches.some(group=>group.some(row=>row.ativo !== false || row.programacao?.[0]?.splitOrigin !== previous.id) || group.length > 1)) return null;
  const originals = items.filter(row=>row.kind === 'habit' && row.reference === previous.id && !row.archived);
  const split = periods.map(([period,nome],index)=>{
    const archived = matches[index][0];
    const id = archived?.id ?? crypto.randomUUID();
    return {table:'habitos',id,before:archived ?? null,fields:{
      ...(archived ? {} : {nome,categoria:previous.categoria,lembrete:false,fase:previous.fase ?? 'implementacao'}),
      periodo:period,frequencia:'diaria',ativo:true,
      programacao:[{...rule,from:rule.from > ctx.today ? rule.from : ctx.today,startsLater:true,splitOrigin:previous.id}],
    }};
  });
  const changes = [];
  const legacy = [{table:'habitos',id:previous.id,before:previous,fields:{ativo:false,programacao:previous.programacao}},...split];
  for (const item of originals) {
    changes.push({kind:'checklistItems',id:item.id,before:item,fields:{archived:true}});
    periods.forEach(([,name],index)=>{
      const id = crypto.randomUUID();
      changes.push({kind:'checklistItems',id,before:null,fields:{id,kind:'habit',name,reference:split[index].id,list:item.list,archived:false}});
    });
  }
  const settings = rituals.find(row=>row.kind === 'rotina-adaptavel');
  const activities = settings?.settings?.activities ?? {};
  const versions = activities['habit:' + previous.id];
  if (settings && Array.isArray(versions)) {
    changes.push({kind:'rituais',id:settings.id,before:settings,fields:{settings:{...settings.settings,activities:{
      ...activities,...Object.fromEntries(split.map(row=>['habit:' + row.id,versions])),
    }}}});
  }
  const identity = {kind:revision};
  changes.push({kind:'rituais',id:crypto.randomUUID(),identity,before:null,fields:identity});
  return {changes,legacy,checks:[['checklistItems',items],['goals',goals],['reminders',reminders]].map(([kind,rows])=>({kind,filter:{},rows}))};
}
