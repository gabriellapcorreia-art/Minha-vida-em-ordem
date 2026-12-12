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
