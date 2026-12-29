import { toInstant } from '../domain.js';

export async function plannedFitness(ctx) {
  if (!ctx.planner || !ctx.enabledModules.includes('fitness')) return [];
  const rows = await ctx.planner.list('treinos');
  return rows.filter(row=>row.importPackage === 'revisao-operacional-2027-v1' &&
    row.status === 'previsto' && !row.archived && row.date && row.modality === 'Musculação')
    .map(row=>({id:row.id,titulo:row.name,categoria:'Atividade física',status:'previsto',recordSource:'fitness',
      descricao:'Horário de referência, sujeito à saúde e à recuperação.',
      inicio:toInstant(row.date + 'T08:00',ctx.zone),fim:toInstant(row.date + 'T09:00',ctx.zone)}));
}
