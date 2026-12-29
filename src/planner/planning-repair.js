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
  if (rituals.some(row=>row.kind === version)) return null;
  const changes = [];
  const preview = {titles:0,references:0,water:false};
  for (const row of goals) {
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
  if (prefs && prefs.waterGoal == null) {
    changes.push({kind:'experience',id:prefs.id,before:prefs,fields:{waterGoal:2000}});
    preview.water = true;
  }
  if (!changes.length) return null;
  const identity = {kind:version};
  changes.push({kind:'rituais',id:crypto.randomUUID(),identity,before:null,fields:identity});
  return {owner:ctx.userId,id:crypto.randomUUID(),changes,preview};
}

export async function applyPlanningRepair(ctx,plan) {
  if (ctx.userId !== plan.owner) throw new UserError('Confirme na conta que gerou a prévia.');
  return ctx.planner.commitAurora(plan.id,plan.changes,[],[],undefined,plan.owner);
}
