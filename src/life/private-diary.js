import { UserError } from '../errors.js';

export function diaryAudit(row,action,today) {
  return {kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{
    action:'diary_' + action,target:row.id,effective:today,date:new Date().toISOString(),
    previousDate:row.date,previousMood:row.mood,previousText:row.note,previousArchived:Boolean(row.archived),
  }};
}

export function archivePrivateRecord(kind,row,archived,today) {
  if (Boolean(row.archived) === archived) throw new UserError(archived ? 'Esta entrada já está arquivada.' : 'Esta entrada já está ativa.');
  const action = archived ? 'archive' : 'restore';
  const audit = kind === 'diario' ? diaryAudit(row,action,today) : {
    kind:'auroraHistory',id:crypto.randomUUID(),before:null,silent:true,fields:{
      action:kind + '_' + action,target:row.id,date:new Date().toISOString(),effective:today,
    },
  };
  return [{kind,id:row.id,before:row,fields:{archived}},audit];
}
