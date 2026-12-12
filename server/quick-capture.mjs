import { parseOperation } from '../src/planner/aurora-executor.js';
import { dayInZone } from '../src/domain.js';
import { UserError } from '../src/errors.js';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/**
 * Adaptador para um futuro handler autenticado. identity precisa validar a sessão no servidor.
 * execute chama o RPC privado. Nenhum segredo ou ID de titular vem do corpo da requisição.
 */
export async function captureAuthenticated(request, input, { identity, execute, now = () => new Date() }) {
  const account = await identity(request);
  if (!account || !uuid.test(account.id)) throw new UserError('Sessão inválida.');
  if (!input || !uuid.test(input.id) || typeof input.text !== 'string' || input.text.length > 240) {
    throw new UserError('Confira o comando de captura.');
  }
  const operation = parseOperation(input.text.trim());
  const date = dayInZone(now(), account.zone);
  const value = Number(operation?.volume ?? operation?.amount);
  let action;
  if (operation?.type === 'hydration' && account.modules.includes('fitness') && Number.isInteger(value) && value > 0 && value <= 10000000) {
    action = { type: 'hydration', date, value };
  } else if (operation?.type === 'expense' && account.modules.includes('financeiro') && Number.isFinite(value) &&
      value >= 0 && value <= 100000000 && operation.name.trim().length > 0 && operation.name.trim().length <= 150) {
    action = { type: 'expense', date, value, title: operation.name.trim() };
  } else throw new UserError('Use um comando explícito de hidratação ou despesa dentro dos seus módulos autorizados.');
  const count = await execute({
    owner_id: account.id, command_id: input.id, actions: [action],
    // A autorização interna vale somente para a despesa explícita validada acima.
    approved: action.type === 'expense',
  });
  return { applied: count === 1, duplicate: count === 0 };
}
