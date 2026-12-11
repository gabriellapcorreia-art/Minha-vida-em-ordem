import { normalize, dayInZone } from '../domain.js';
import { UserError } from '../errors.js';
import { lifeFields } from '../life/operations.js';

export const auroraContract = Object.freeze({
  version: 1,
  actions: ['resumo_hoje', 'registrar_reflexao'],
  modalities: ['text', 'system-dictation'],
});

export function interpretPlan(input) {
  const command = input.trim();
  if (normalize(command) === 'resumo de hoje') return { type: 'resumo_hoje', confirm: false };
  const reflection = command.match(/^registrar reflex[ãa]o\s*:\s*(.+)$/iu);
  if (reflection) return { type: 'registrar_reflexao', text: reflection[1].trim(), confirm: true, id: crypto.randomUUID() };
  return null;
}

export async function applyPlan(ctx, action, confirmed = false) {
  if (!ctx.planner) throw new UserError('Comando indisponível nesta configuração.');
  if (action.confirm && !confirmed) throw new UserError('Confirme a operação antes de salvar.');
  if (action.type === 'resumo_hoje') {
    const events = ctx.enabledModules.includes('agenda') ? await ctx.store.list('agenda') : [];
    const today = events.filter(row => dayInZone(new Date(row.inicio), ctx.zone) === ctx.today && row.status !== 'cancelado');
    const hydration = ctx.enabledModules.includes('fitness') ? await ctx.planner.list('hidratacao') : [];
    return today.length + ' compromisso(s) hoje · ' + hydration.filter(row => row.date === ctx.today).reduce((n, row) => n + row.volume, 0) + ' ml registrados.';
  }
  if (action.type !== 'registrar_reflexao' || !ctx.enabledModules.includes('pessoal')) throw new UserError('Comando indisponível.');
  if (!confirmed) throw new UserError('Confirme a operação antes de salvar.');
  const fields = await lifeFields('diario', {
    name: 'Reflexão da Aurora', type: 'reflexao', date: ctx.today, mood: 'sem_registro', note: action.text,
  });
  await ctx.planner.recordAction('diario', fields, action.type, action.id);
  return 'Reflexão guardada no diário.';
}
