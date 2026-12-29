import { agendaRule, projectedAgenda } from './agenda-rules.js';
import { normalize, toInstant } from '../domain.js';
import { cadenceForHabit } from './habit-schedule.js';

const revision = 'programacao-operacional-2027-v2';

const january = [
  { key:'work', name:'Expediente', category:'Trabalho', date:'2027-01-04', end:'2027-01-29',
    time:'13:00', minutes:360, weekdays:[1,2,3,4,5], note:'Jornada de referência do planejamento de janeiro.' },
  { key:'study', name:'Janela de estudo para a primeira fase', category:'Estudos', date:'2027-01-04', end:'2027-01-08',
    time:'14:00', minutes:120, weekdays:[1,2,3,4,5], note:'Durante o expediente, conforme a disponibilidade no trabalho. Horário flexível.' },
  { key:'family', name:'Acompanhar o dever escolar', category:'Família', date:'2027-01-04', end:'2027-01-31',
    time:'20:30', weekdays:[1,3], note:'Horário de referência da rotina familiar de segunda e quarta.' },
];

export async function prepareScheduleRepair(ctx,rituals) {
  const hasPlan = rituals.some(row=>row.kind === 'planejamento-importado' && row.packageKey === 'integracao-operacional-2027-consolidada');
  if (!hasPlan || rituals.some(row=>row.kind === revision) || !ctx.planner.canCommitMixed) return null;
  const [rules,agenda,habits] = await Promise.all([
    ctx.planner.list('agendaRules'),ctx.store.list('agenda'),ctx.store.list('habitos'),
  ]);
  const changes = [];
  const legacy = [];
  const preview = {series:0,cadences:0,periods:0};
  const occupied = await projectedAgenda(rules,agenda,'2027-01-01','2027-01-31');
  for (const item of january) {
    if (rules.some(rule=>rule.planningRepairKey === item.key || normalize(rule.name ?? '') === normalize(item.name))) continue;
    const conflicts = occupied.some(row=>!row.arquivado && row.status !== 'cancelado' &&
      normalize(row.titulo ?? '') === normalize(item.name) && row.inicio?.slice(0,7) === '2027-01');
    if (conflicts) continue;
    const inicio = toInstant(item.date + 'T' + item.time, ctx.zone);
    const fim = item.minutes ? new Date(Date.parse(inicio) + item.minutes * 60000).toISOString() : null;
    const id = crypto.randomUUID();
    const fields = agendaRule({titulo:item.name,categoria:item.category,descricao:item.note,inicio,fim},
      ctx.zone,{frequency:'semanal',weekdays:item.weekdays,end:item.end});
    changes.push({kind:'agendaRules',id,before:null,fields:{...fields,protected:true,planningRepairKey:item.key}});
    preview.series++;
  }
  for (const row of habits) {
    if (row.ativo !== false || row.categoria !== 'Planejamento' || row.programacao?.length) continue;
    const frequency = !row.frequencia && cadenceForHabit(row.nome);
    const title = normalize(row.nome);
    const periods = ['manha','tarde','noite'].filter(period=>new RegExp('\\b' + period + '\\b').test(title));
    const period = row.periodo === 'livre' && periods.length === 1 ? periods[0] : '';
    if (!frequency && !period) continue;
    const fields = {programacao:[],...(frequency && {frequencia:frequency}),...(period && {periodo:period})};
    legacy.push({table:'habitos',id:row.id,before:row,fields});
    if (frequency) preview.cadences++;
    if (period) preview.periods++;
  }
  if (!changes.length && !legacy.length) return null;
  const identity = {kind:revision};
  changes.push({kind:'rituais',id:crypto.randomUUID(),identity,before:null,fields:identity});
  return {changes,legacy,preview,checks:[{kind:'agendaRules',filter:{},rows:rules}],agenda};
}
