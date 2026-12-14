import { UserError } from '../errors.js';

export function diaryAudit(row,action,today) {
  return {kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{
    action:'diary_' + action,target:row.id,effective:today,date:new Date().toISOString(),
    previousDate:row.date,previousMood:row.mood,previousText:row.note,previousArchived:Boolean(row.archived),
  }};
}

export function diaryArchive(row,archived,today) {
  if (Boolean(row.archived) === archived) throw new UserError(archived ? 'Esta entrada já está arquivada.' : 'Esta entrada já está ativa.');
  return [{kind:'diario',id:row.id,before:row,fields:{archived}},diaryAudit(row,archived ? 'archive' : 'restore',today)];
}
