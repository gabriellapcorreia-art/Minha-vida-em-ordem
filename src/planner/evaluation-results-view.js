import { localDay } from '../life/highlights.js';
import { area, card, editForm, el, entry, list, select } from './fields.js';
import { evaluationDates, evaluationResultPatch, evaluationStates } from './evaluation-results.js';

export function evaluationsView(ctx, rows, goals, projects) {
  const schedules = rows.filter(row=>row.kind === 'avaliacao-planejada');
  if (!schedules.length) return null;
  const results = rows.filter(row=>row.kind === 'avaliacao-resultado');
  const daysFrom = delta => new Date(Date.parse(ctx.today) + delta * 86400000).toISOString().slice(0,10);
  const upcoming = schedules.flatMap(row=>evaluationDates(row,daysFrom(-45),daysFrom(17)).map(date=>({row,date})));
  for (const row of schedules) if (!row.date) upcoming.push({row,date:ctx.today});
  const byDate = new Map(upcoming.map(item=>[item.row.id + ':' + item.date,item]));
  for (const result of results) {
    const row = schedules.find(item=>item.id === result.evaluation);
    if (row) byDate.set(row.id + ':' + result.reviewDate,{row,date:result.reviewDate});
  }
  const values = [...byDate.values()].sort((a,b)=>b.date.localeCompare(a.date));
  const make = ({row,date})=>{
    const item = entry(row.name);
    const result = results.find(value=>value.evaluation === row.id && value.reviewDate === date);
    const previous = results.filter(value=>value.evaluation === row.id && value.reviewDate < date && value.state === 'registrada')
      .sort((a,b)=>b.reviewDate.localeCompare(a.reviewDate))[0];
    item.append(el('p',[row.date || result ? localDay(date) : 'Sem data programada',row.indicator,goals.find(goal=>goal.id === row.goal)?.name,
      projects.find(project=>project.id === row.project)?.name].filter(Boolean).join(' · ')),
      ...(row.description && !row.date ? [el('p',row.description)] : []),
      el('small',result ? evaluationStates[result.state] : date > ctx.today ? 'Prevista' : 'Sem registro'));
    for (const [label,key] of [['Ponto de partida','baseline'],['Resultado','result'],['Reflexão','reflection'],['Dificuldade','difficulty'],['Conquista','achievement'],['Próximo passo','nextStep']]) {
      if (result?.[key] && (result.state === 'registrada' || !['baseline','result'].includes(key))) item.append(el('p',label + ' · ' + result[key]));
    }
    if (previous?.result && result?.state === 'registrada' && result.result) item.append(el('small','Resultado anterior em ' + localDay(previous.reviewDate) + ' · ' + previous.result));
    if (date <= ctx.today) {
      item.append(editForm(result ? 'Editar avaliação' : 'Registrar avaliação',select('Situação','state',evaluationStates) +
        area('Ponto de partida','baseline') + area('Resultado','result') + area('Reflexão','reflection') +
        area('Dificuldades','difficulty') + area('Conquistas','achievement') + area('Próximo passo','nextStep'),
      'Salvar avaliação',result ?? {state:'registrada'},async data=>{
        const patch = evaluationResultPatch(row,results,date,data,ctx.today);
        await ctx.planner.commitAurora(crypto.randomUUID(),[patch],[],[{kind:'rituais',before:row,undo:true}]);
        await ctx.saved('Avaliação salva.');
      }));
    }
    return item;
  };
  const history = el('details');
  history.append(el('summary','Histórico e próximas datas'),list(values,'Nenhuma data próxima ou avaliação registrada.',make,'entries life-compact-timeline'));
  return card('Avaliações do planejamento',history);
}


export function linkedEvaluation(rows, field, id) {
  const evaluation = rows.filter(row=>row.kind === 'avaliacao-resultado' && row[field] === id)
    .sort((left,right)=>right.reviewDate.localeCompare(left.reviewDate))[0];
  if (!evaluation) return null;
  const parent = el('p',null,'evaluation-link');
  const link = el('a','Ver avaliações em Evolução','home-shortcut');
  link.href = '#evolucao';
  parent.append(el('strong','Última avaliação · ' + localDay(evaluation.reviewDate)),
    el('span',evaluation.state === 'registrada' && evaluation.result ? evaluation.result : evaluationStates[evaluation.state]),link);
  return parent;
}
