import { externalRequest } from './ai-privacy.mjs';
import { UserError } from '../src/errors.js';

export function meteredProvider({ owner, provider, ledger, policy, local, estimate, clock = () => new Date() }) {
  return {
    async plan(request) {
      const immediate = await local(request);
      if (immediate) return immediate;
      if (!policy.enabled) throw new UserError('Use um comando local ou revise o pedido.');
      const sanitized = externalRequest(request, policy.privacy);
      const month = clock().toISOString().slice(0, 7);
      const maximum = estimate(sanitized, policy);
      if (!Number.isSafeInteger(maximum) || maximum < 1) throw new UserError('Estimativa de consumo inválida.');
      const reservation = await ledger.reserve({ owner, month, maximum, limit: policy.monthlyMicroUsd, dailyLimit: policy.maxDailyRequests });
      if (!reservation) throw new UserError('Limite de IA atingido. As operações locais continuam disponíveis.');
      // Falhas sem confirmação de consumo mantêm a reserva conservadora.
      const reply = await provider.plan(sanitized);
      if (Number.isSafeInteger(reply.microUsd) && reply.microUsd >= 0 && reply.microUsd <= maximum) {
        await ledger.settle(reservation, reply.microUsd);
      }
      return reply.plan;
    },
  };
}
