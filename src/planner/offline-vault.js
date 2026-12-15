import { sealBackup, openBackup } from './encrypted-backup.js';
import { UserError } from '../errors.js';

const key = 'mvo-offline-vault-v1';
const limit = 100;
const lifetime = 24 * 60 * 60 * 1000;

export function removeOfflineVault(storage) {
  storage.removeItem(key);
}

async function ownerTag(owner) {
  // O identificador real continua apenas dentro da cópia cifrada.
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('mvo-offline:' + owner))),
    byte => byte.toString(16).padStart(2,'0')).join('');
}

export async function revokeOfflineVaultForAccount(storage,owner) {
  const raw = storage.getItem(key);
  if (!raw) return;
  let stored;
  try { stored = JSON.parse(raw); } catch {}
  if (stored?.account !== await ownerTag(owner) && storage.getItem(key) === raw) removeOfflineVault(storage);
}

export async function prepareOfflineVault(ctx,storage,password,now = Date.now(),options = {}) {
  const owner = await ctx.store.verifySession();
  const selected = options.modules ? new Set(options.modules) : null;
  const enabled = route => ctx.enabledModules.includes(route) && (!selected || selected.has(route));
  const planner = (route,kind) => enabled(route) ? ctx.planner.list(kind) : [];
  const [tasks,habits,agenda,lists,items,marks,water,sessions,bowel,money] = await Promise.all([
    planner('projetos','tasks'),
    enabled('habitos') ? ctx.store.list('habitos') : [],
    enabled('agenda') ? ctx.store.list('agenda') : [],
    planner('checklists','checklists'),planner('checklists','checklistItems'),planner('checklists','checklistMarks'),
    planner('fitness','hidratacao'),planner('estudos','sessions'),
    options.health ? planner('saude','intestino') : [],
    options.finance ? planner('financeiro','movimentacoes') : [],
  ]);
  const listIds = new Set(lists.filter(row => !row.archived).map(row => row.id));
  const itemIds = new Set(items.filter(row => !row.archived && listIds.has(row.list)).map(row => row.id));
  const counts = {};
  if (enabled('checklists')) counts.checklists = marks.filter(row => row.date === ctx.today && row.done && itemIds.has(row.item)).length;
  if (enabled('fitness')) counts.water = water.filter(row => row.date === ctx.today && !row.archived)
    .reduce((sum,row) => sum + (Number.isFinite(row.volume) ? row.volume : 0),0);
  if (enabled('estudos')) counts.study = sessions.filter(row => row.day === ctx.today)
    .reduce((sum,row) => sum + (Number.isFinite(row.minutes) ? row.minutes : 0),0);
  if (options.health && enabled('saude')) counts.health = bowel.filter(row => row.day === ctx.today && !row.archived).length;
  if (options.finance && enabled('financeiro')) counts.finance = money.filter(row => row.date === ctx.today && row.status === 'realizado').length;
  const snapshot = {
    owner, expires:now + lifetime, day:ctx.today, counts,
    palette:['neutra','rose','oceano','bosque'].includes(ctx.personal?.palette) ? ctx.personal.palette : 'neutra',
    theme:['automatico','claro','escuro'].includes(ctx.personal?.theme) ? ctx.personal.theme : 'automatico',
    tasks:tasks.filter(row => ['aberta','em_andamento'].includes(row.state)).slice(0,limit)
      .map(row => ({name:row.name,date:row.deadline})),
    habits:habits.filter(row => row.ativo !== false).slice(0,limit).map(row => row.nome),
    appointments:enabled('agenda') ? agenda.filter(row => !row.arquivado && row.status === 'agendado' &&
      new Intl.DateTimeFormat('sv-SE',{timeZone:ctx.zone,dateStyle:'short'}).format(new Date(row.inicio)) === ctx.today).length : null,
  };
  const cipher = await sealBackup(JSON.stringify(snapshot),password);
  const account = await ownerTag(owner);
  if (await ctx.store.verifySession() !== owner) throw new UserError('Sessão inválida.');
  storage.setItem(key,JSON.stringify({account,cipher}));
}

export async function unlockOfflineVault(storage,password,now = Date.now()) {
  const data = storage.getItem(key);
  if (!data) throw new UserError('Nenhuma cópia offline foi preparada neste aparelho.');
  const envelope = JSON.parse(data);
  const snapshot = JSON.parse(await openBackup(envelope.cipher ?? data,password));
  if (!snapshot.owner || !Number.isFinite(snapshot.expires) || snapshot.expires <= now ||
      (envelope.account && envelope.account !== await ownerTag(snapshot.owner))) {
    throw new UserError('A cópia offline expirou ou é inválida. Reconecte e prepare outra cópia.');
  }
  return {snapshot,isCurrent:() => storage.getItem(key) === data && snapshot.expires > Date.now()};
}
