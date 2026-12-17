import { nextDay, normalize } from '../domain.js';
import { periodStart, previousComparable } from '../planner/evolution.js';

export function fitnessSummary(rows,today,period) {
  const start = periodStart(today,period);
  const previous = previousComparable(today,period);
  const summarize = (from,to) => {
    const events = rows.filter(row => row.date >= from && row.date <= to);
    const days = new Set(events.map(row => row.date));
    let missing = 0;
    for (let day = from; day <= to; day = nextDay(day)) if (!days.has(day)) missing++;
    return {
      planned:events.filter(row => row.status === 'previsto').length,
      done:events.filter(row => row.status === 'realizado').length,
      cancelled:events.filter(row => row.status === 'cancelado').length,
      missing,
      count:events.length,
    };
  };
  return {current:summarize(start,today),previous:summarize(previous.start,previous.end)};
}

export function fitnessReport(summary) {
  const describe = value => value.planned + (value.planned === 1 ? ' planejado' : ' planejados') + ' · ' +
    value.done + (value.done === 1 ? ' realizado' : ' realizados') + ' · ' + value.cancelled +
    (value.cancelled === 1 ? ' cancelado' : ' cancelados') + ' · ' + value.missing + (value.missing === 1 ? ' dia sem registro' : ' dias sem registro');
  return ['Período atual · ' + describe(summary.current),
    'Período anterior comparável · ' + (summary.previous.count ? describe(summary.previous) : 'sem registros para comparação')];
}

export function fitnessQuery(text) {
  const match = /^como foram meus treinos (nesta semana|neste mes)$/.exec(normalize(text).replace(/[.!?]$/,''));
  return match ? {type:'fitness-report',period:match[1] === 'nesta semana' ? 'semana' : 'mes'} : null;
}

export function fitnessMeasurements(workouts, exercises, measurements, today, period) {
  const start = periodStart(today,period);
  const previous = previousComparable(today,period);
  const completed = new Map(workouts.filter(row => row.status === 'realizado').map(row => ['treinos:' + row.id,row]));
  const groups = new Map();
  for (const row of exercises) {
    const workout = completed.get(row.workout);
    if (!workout?.date) continue;
    const key = normalize(row.name) + '\n' + normalize(workout.modality || '');
    const group = groups.get(key) ?? {name:[row.name,workout.modality].filter(Boolean).join(' · '), rows:[]};
    group.rows.push({...row,date:workout.date});
    groups.set(key,group);
  }
  const summarize = (rows, fields) => {
    const sample = (from,to,key) => rows.filter(row => row.date >= from && row.date <= to && Number.isFinite(row[key]))
      .sort((a,b) => a.date.localeCompare(b.date)).at(-1)?.[key];
    return fields.flatMap(([key,label,unit]) => {
      const current = sample(start,today,key);
      const prior = sample(previous.start,previous.end,key);
      if (current === undefined && prior === undefined) return [];
      const format = value => value === undefined ? 'sem registro' : value.toLocaleString('pt-BR') + (unit ? ' ' + unit : '');
      return [label + ': ' + format(current) + ' · anterior: ' + format(prior)];
    });
  };
  return [...summarize(measurements,[['weight','Peso','kg'],['waist','Cintura','cm'],['hip','Quadril','cm'],
    ['fat','Gordura corporal','%'],['muscle','Massa muscular','kg'],['water','Água corporal','%']]),
    ...[...groups.values()].flatMap(group => summarize(group.rows,[['load','Carga','kg'],['sets','Séries',''],['repetitions','Repetições','']])
      .map(line => group.name + ' · ' + line))];
}

// Separate series keep exercise loads and body measures in their own units.
export function fitnessTrends(workouts, exercises, measurements, today, period) {
  const start = periodStart(today,period);
  const validDay = row => row.date >= start && row.date <= today && !row.archived;
  const done = new Map(workouts.filter(row => row.status === 'realizado' && validDay(row))
    .map(row => ['treinos:' + row.id,row]));
  const make = (label,unit,points) => ({
    label,unit,points:points.sort((a,b) => a.date.localeCompare(b.date)),
  });
  const series = [['weight','Peso','kg'],['waist','Cintura','cm'],['hip','Quadril','cm'],
    ['fat','Gordura corporal','%'],['muscle','Massa muscular','kg'],['water','Água corporal','%']]
    .map(([key,label,unit]) => make(label,unit,measurements.filter(row => validDay(row) && Number.isFinite(row[key]))
      .map(row => ({date:row.date,value:row[key]}))));
  const loads = new Map();
  for (const row of exercises) {
    const workout = done.get(row.workout);
    if (!workout || row.archived || !Number.isFinite(row.load)) continue;
    const label = [row.name,workout.modality].filter(Boolean).join(' · ');
    const key = normalize(label);
    const group = loads.get(key) ?? {label,points:[]};
    group.points.push({date:workout.date,value:row.load});
    loads.set(key,group);
  }
  return [...series,...[...loads.values()].map(group => make(group.label,'kg',group.points))]
    .filter(group => group.points.length);
}
