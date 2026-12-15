import { sealBackup, openBackup } from './encrypted-backup.js';
import { UserError } from '../errors.js';

const key = 'mvo-offline-vault-v1';
const limit = 100;
const lifetime = 24 * 60 * 60 * 1000;

export function removeOfflineVault(storage) {
  storage.removeItem(key);
}

export async function prepareOfflineVault(ctx,storage,password,now = Date.now()) {
  const owner = await ctx.store.verifySession();
  const enabled = route => ctx.enabledModules.includes(route);
  const [tasks,habits,agenda] = await Promise.all([
    enabled('projetos') ? ctx.planner.list('tasks') : [],
    enabled('habitos') ? ctx.store.list('habitos') : [],
    enabled('agenda') ? ctx.store.list('agenda') : [],
  ]);
  const snapshot = {
    owner, expires:now + lifetime, day:ctx.today,
    palette:['neutra','rose','oceano','bosque'].includes(ctx.personal?.palette) ? ctx.personal.palette : 'neutra',
    theme:['automatico','claro','escuro'].includes(ctx.personal?.theme) ? ctx.personal.theme : 'automatico',
    tasks:tasks.filter(row => ['aberta','em_andamento'].includes(row.state)).slice(0,limit)
      .map(row => ({name:row.name,date:row.deadline})),
    habits:habits.filter(row => row.ativo !== false).slice(0,limit).map(row => row.nome),
    appointments:agenda.filter(row => !row.arquivado && row.status === 'agendado' &&
      new Intl.DateTimeFormat('sv-SE',{timeZone:ctx.zone,dateStyle:'short'}).format(new Date(row.inicio)) === ctx.today).length,
  };
  const cipher = await sealBackup(JSON.stringify(snapshot),password);
  if (await ctx.store.verifySession() !== owner) throw new UserError('Sessão inválida.');
  storage.setItem(key,cipher);
}

export async function unlockOfflineVault(storage,password,now = Date.now()) {
  const data = storage.getItem(key);
  if (!data) throw new UserError('Nenhuma cópia offline foi preparada neste aparelho.');
  const snapshot = JSON.parse(await openBackup(data,password));
  if (!snapshot.owner || !Number.isFinite(snapshot.expires) || snapshot.expires <= now) {
    throw new UserError('A cópia offline expirou. Reconecte e prepare outra cópia.');
  }
  return {snapshot,isCurrent:() => storage.getItem(key) === data && snapshot.expires > Date.now()};
}
