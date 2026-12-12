import { UserError } from '../src/errors.js';

const domains = new Set(['agenda','compras','habitos','biblioteca','projetos','metas','estudos']);
const intents = new Set(['consultar','criar','editar','concluir','reagendar','cancelar','planejar']);
const allowedActions = new Set(['count', 'register']);

// Entrada estruturada pelo aplicativo. Texto livre, documentos, títulos e notas ficam no dispositivo.
export function externalRequest(request, policy) {
  const context = request?.publicContext;
  if (!policy?.enabled || !context || !domains.has(context.domain) ||
      !policy.domains?.includes(context.domain) || !intents.has(context.intent)) {
    throw new UserError('Esta solicitação deve permanecer no dispositivo.');
  }
  const relative = ['hoje','amanha','semana','mes'].includes(context.relative) ? context.relative : undefined;
  const output = { intent: context.intent, domain: context.domain, ...(relative && { relative }) };
  const tools = Object.fromEntries(Object.entries(request.tools ?? {}).filter(([key]) => allowedActions.has(key))
    .map(([key, values]) => [key, Array.isArray(values) ? values.filter(value => value === context.domain) : []]));
  return { prompt: JSON.stringify(output), tools };
}
