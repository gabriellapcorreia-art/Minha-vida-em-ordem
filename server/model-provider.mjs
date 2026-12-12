import { UserError } from '../src/errors.js';

/**
 * Porta substituível. O transporte é injetado pelo servidor após homologação e aprovação.
 * Ele recebe texto e contrato de ferramentas, sem credenciais do banco ou titularidade.
 */
export function structuredProvider({ model, transport, approved = false }) {
  return {
    async plan({ prompt, tools }) {
      if (!approved) throw new UserError('Provedor de IA ainda não autorizado.');
      return transport({
        model, prompt, tools, maxSteps: 8, output: 'structured-plan',
        instructions: 'Use apenas o contrato de ferramentas. Peça revisão se faltarem dados. Não escreva no banco.',
      });
    },
  };
}

export function providerAdapter({ vendor, model, transport, approved = false }) {
  const adapters = {
    openai: (prompt, schema) => ({ model, input: prompt, text: { format: { type: 'json_schema', name: 'operation_plan', schema, strict: true } } }),
    anthropic: (prompt, schema) => ({ model, max_tokens: 1200, messages: [{ role: 'user', content: prompt }],
      tools: [{ name: 'operation_plan', description: 'Propõe operações para revisão', input_schema: schema }],
      tool_choice: { type: 'tool', name: 'operation_plan' } }),
    google: (prompt, schema) => ({ model, contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } }),
  };
  if (!Object.hasOwn(adapters, vendor) || !/^[a-zA-Z0-9._-]{1,100}$/.test(model)) throw new UserError('Identificador do provedor inválido.');
  return {
    async call({ prompt, schema }) {
      if (!approved) throw new UserError('Provedor de IA ainda não autorizado.');
      return transport(vendor, adapters[vendor](prompt, schema));
    },
  };
}
