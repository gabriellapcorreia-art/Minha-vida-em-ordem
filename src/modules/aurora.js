import { parseCommand, toInstant, normalize } from '../domain.js';
import { el, form, card, required } from '../ui.js';
import { executeLifeOperation } from '../life/operations.js';
import { line } from './fields.js';

export async function executeCommand(ctx, input) {
  const hydration = input.trim().match(/^registrar hidrata[çc][ãa]o\s+(\d+)\s*ml$/i);
  if (hydration) {
    if (!ctx.planner || !ctx.enabledModules.includes('fitness')) return 'Este módulo está desativado nesta configuração.';
    await executeLifeOperation(ctx, { type: 'salvar_registro', kind: 'hidratacao',
      fields: { name: 'Hidratação', date: ctx.today, volume: hydration[1] } });
    return 'Hidratação registrada.';
  }
  const command = parseCommand(input, ctx.today);
  if (!command) return 'Comando não reconhecido. Use um dos exemplos.';
  const route = { purchase: 'compras', habit: 'habitos', event: 'agenda' }[command.type];
  if (!ctx.enabledModules.includes(route)) return 'Este módulo está desativado nesta configuração.';
  const db = ctx.store;
  if (command.type === 'purchase') {
    const rows = await db.list('compras');
    if (rows.some(row => !row.comprado && normalize(row.nome) === normalize(command.name))) return 'O item já está na lista.';
    await db.add('compras', { nome: required(command.name) });
    return 'Item adicionado à lista.';
  }
  if (command.type === 'habit') {
    const rows = (await db.list('habitos')).filter(row => row.ativo !== false && normalize(row.nome) === normalize(command.name));
    if (!rows.length) return 'Hábito ativo não encontrado.';
    if (rows.length > 1) return 'Há mais de um hábito com esse nome. Use o checklist.';
    await db.record(rows[0].id, command.day, 'concluido');
    return 'Hábito registrado no checklist de hoje.';
  }
  const inicio = toInstant(command.start, ctx.zone);
  const rows = await db.list('agenda');
  if (rows.some(row => row.status !== 'cancelado' && Date.parse(row.inicio) === Date.parse(inicio) &&
    normalize(row.titulo) === normalize(command.name))) return 'Esse compromisso já está na agenda.';
  await db.add('agenda', { titulo: required(command.name), inicio });
  return 'Compromisso adicionado à agenda.';
}

export function aurora(ctx) {
  const reply = el('p', 'Digite um comando para começar.');
  reply.setAttribute('role', 'status');
  const editor = form(line('Comando', 'comando', 'text', 'required maxlength="220"'), 'Enviar', async (data, node) => {
    reply.textContent = await executeCommand(ctx, data.comando);
    node.reset();
  });
  return card('Comandos da Aurora', el('p', 'A Aurora usa regras locais. A IA ainda não está integrada. Os comandos salvam alterações na sua conta.'),
    el('p', 'Experimente “adicionar café à lista de compras”, “concluí leitura” ou “marcar dentista amanhã às 14h”.'),
    ...(ctx.planner && ctx.enabledModules.includes('fitness') ? [el('p', 'No Fitness, experimente “registrar hidratação 250 ml”.')] : []),
    editor, reply);
}
