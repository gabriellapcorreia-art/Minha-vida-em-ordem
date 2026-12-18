import { UserError } from '../errors.js';
import { normalize } from '../domain.js';
import { validDate } from '../life/operations.js';

export const externalKind = 'acontecimento-externo';

function parseDay(value, today) {
  const text = normalize(value || '');
  return text === 'hoje' ? today : text;
}

export function externalCommand(text) {
  const command = /^(?:registrar|esperar) acontecimento\s*:\s*(.+)$/iu.exec(text);
  if (command) {
    const [name,condition,expected,alternative,...extra] = command[1].split('|').map(value => value.trim());
    if (extra.length) throw new UserError('Use título, condição, data prevista e data alternativa.');
    return {type:'external-event',action:'save',name,condition,expected,alternative};
  }
  const confirm = /^(?:confirmar acontecimento\s*:|confirmo que aconteceu)\s*([^|]+)(?:\s*\|\s*([^|]+))?$/iu.exec(text);
  if (confirm) return {type:'external-event',action:'confirm',name:confirm[1].trim(),occurred:confirm[2]?.trim() ?? 'hoje'};
  if (/^(?:quais (?:sao os )?|consultar )acontecimentos (?:externos|pendentes)[?!.]?$/u.test(normalize(text))) {
    return {type:'external-event',action:'read'};
  }
  return null;
}

export async function prepareExternal(ctx, action, plan) {
  if (!ctx.enabledModules.includes('evolucao')) throw new UserError('Abra Evolução para acompanhar acontecimentos.');
  const data = await ctx.planner.list('rituais');
  const rows = data.filter(row => row.kind === externalKind);
  if (action.action === 'read') {
    const pending = rows.filter(row => !row.occurred);
    (plan.reads ??= []).push(pending.length ? pending.slice(0,8).map(row =>
      [row.name,row.condition,row.expected && 'previsto para ' + row.expected].filter(Boolean).join(' · ')).join('\n') :
      'Não há acontecimentos externos aguardando confirmação.');
    return;
  }
  if (action.action === 'confirm') {
    const matches = rows.filter(row => action.id ? row.id === action.id : normalize(row.name) === normalize(action.name));
    if (matches.length !== 1) throw new UserError('Identifique um único acontecimento.');
    const [row] = matches;
    const occurred = parseDay(action.occurred,ctx.today);
    if (!validDate(occurred) || occurred > ctx.today) throw new UserError('Informe a data real de ocorrência, até hoje.');
    if (row.occurred) {
      if (row.occurred !== occurred) throw new UserError('O acontecimento já tem uma data confirmada.');
      (plan.reads ??= []).push('Esse acontecimento já está confirmado.');
      return;
    }
    if (plan.changes.some(item => item.id === row.id)) throw new UserError('Confirme cada acontecimento uma única vez.');
    if (row.waitingHabits?.length) {
      if (!ctx.planner.canCommitMixed) throw new UserError('Confirme no ambiente autenticado para ativar os hábitos vinculados.');
      const selected = new Set(row.waitingHabits);
      const habits = (await ctx.store.list('habitos')).filter(habit=>selected.has(habit.id));
      for (const habit of habits) {
        const current = habit.programacao ?? [];
        const updated = current.map(rule=>{
          if (rule.waitingEvent !== row.id) return rule;
          const {waitingEvent,...ready} = rule;
          return {...ready,from:occurred > rule.from ? occurred : rule.from};
        });
        if (current.some(rule=>rule.waitingEvent === row.id)) {
          (plan.legacy ??= []).push({table:'habitos',id:habit.id,before:habit,fields:{programacao:updated}});
        }
      }
    }
    plan.changes.push({kind:'rituais',id:row.id,before:row,fields:{occurred}});
    plan.requiresConfirmation = true;
    plan.steps.push('Confirmar ' + row.name + ' em ' + occurred);
    return;
  }
  const name = action.name?.trim();
  const condition = action.condition?.trim();
  const expected = parseDay(action.expected,ctx.today);
  const alternative = parseDay(action.alternative,ctx.today);
  if (!name || name.length > 150 || !condition || condition.length > 500 ||
      [expected,alternative].some(day => day && !validDate(day))) {
    throw new UserError('Informe um título, a condição esperada e datas válidas.');
  }
  const identity = {kind:externalKind,eventKey:normalize(name)};
  if (rows.some(row => row.eventKey === identity.eventKey) || plan.changes.some(item => item.fields.eventKey === identity.eventKey)) {
    throw new UserError('Já existe um acontecimento com esse título.');
  }
  const id = crypto.randomUUID();
  plan.changes.push({kind:'rituais',id,identity,before:null,fields:{id,...identity,name,condition,expected,alternative,occurred:''}});
  plan.steps.push('Acompanhar ' + name + ' até confirmação');
}
