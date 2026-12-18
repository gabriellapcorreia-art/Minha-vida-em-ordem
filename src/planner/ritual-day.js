export function isRitualDay(row) {
  return !row.kind || row.kind === 'dia';
}

export function ritualDay(rows,date) {
  return rows.find(row=>row.date === date && isRitualDay(row));
}

export function ritualDayPatch(rows,date,fields) {
  const before = ritualDay(rows,date) ?? null;
  const id = before?.id ?? crypto.randomUUID();
  return {kind:'rituais',id,before,...(!before && {identity:{kind:'dia',date}}),
    fields:{...fields,id,date,...(!before && {kind:'dia'})}};
}

export function stagedRitualDay(plan,date) {
  return plan.changes.find(row=>row.kind === 'rituais' && row.fields.date === date &&
    isRitualDay({...row.before,...row.fields}));
}

export function stageRitualDay(plan,rows,date,fields) {
  const staged = stagedRitualDay(plan,date);
  if (staged) Object.assign(staged.fields,fields);
  else plan.changes.push(ritualDayPatch(rows,date,fields));
}
