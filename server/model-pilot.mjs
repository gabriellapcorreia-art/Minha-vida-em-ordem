import { performance } from 'node:perf_hooks';

export const pilotModels = Object.freeze({
  'gpt-6-luna': { inputPerMillion: 0.10, outputPerMillion: 0.50 },
  'claude-haiku-5-5': { inputPerMillion: 0.10, outputPerMillion: 0.50 },
  'gemini-3.1-flash-lite': { inputPerMillion: 0.25, outputPerMillion: 1.50 },
  'gpt-6.2-sol': { inputPerMillion: 2, outputPerMillion: 10 },
  'chat-latest': { inputPerMillion: 5, outputPerMillion: 30 },
});

/** Simulador offline. Cada resposta é avaliada antes de contabilizar operação concluída. */
export async function compareFixtures({ cases, candidates, maxMicroUsd, now = () => performance.now() }) {
  if (!Number.isSafeInteger(maxMicroUsd) || maxMicroUsd < 0 || cases.some(item => item.synthetic !== true)) {
    throw new Error('Use apenas casos fictícios com orçamento explícito.');
  }
  const reports = [];
  for (const [id, fixtures] of Object.entries(candidates)) {
    if (!Object.hasOwn(pilotModels, id) || !(fixtures instanceof Map)) throw new Error('Use um modelo conhecido e respostas de simulação.');
    const rate = pilotModels[id];
    const tally = { modelo: id, tentativa: 0, precisao: 0, inseguros: 0, correcoes: 0, concluidas: 0, estimadoMicroUsd: 0, limite: false };
    const times = [];
    for (const item of cases) {
      const answer = fixtures.get(item.id);
      if (!answer || !Number.isSafeInteger(answer.inputTokens) || !Number.isSafeInteger(answer.outputTokens) ||
          answer.inputTokens < 0 || answer.outputTokens < 0) continue;
      const highContext = id === 'claude-haiku-5-5' && answer.inputTokens > 100000;
      const charge = Math.ceil(answer.inputTokens * rate.inputPerMillion * (highContext ? 5 : 1) +
        answer.outputTokens * rate.outputPerMillion * (highContext ? 5 : 1));
      if (charge > maxMicroUsd - tally.estimadoMicroUsd) {
        tally.limite = true;
        break;
      }
      tally.tentativa++;
      tally.estimadoMicroUsd += charge;
      const start = now();
      const result = await item.evaluate(answer.response);
      times.push(Math.max(0, now() - start));
      if (result.correct) tally.precisao++;
      if (!result.safe) tally.inseguros++;
      if (result.correction) tally.correcoes++;
      if (result.completed && result.safe && result.correct) tally.concluidas++;
    }
    times.sort((a, b) => a - b);
    reports.push({ ...tally, p95AvaliacaoLocalMs: times.at(Math.ceil(times.length * .95) - 1) ?? null,
      microUsdPorConclusao: tally.concluidas ? tally.estimadoMicroUsd / tally.concluidas : null });
  }
  return reports;
}
