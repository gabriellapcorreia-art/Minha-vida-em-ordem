/**
 * Executa um ciclo fora da interface. O adaptador é exclusivamente do servidor.
 * evaluate deve deduplicar alertas via user_id + window_key antes de finalizar.
 */
export async function processAuroraJobs({ claim, evaluate, finish }, limit = 10) {
  const jobs = await claim(limit);
  const result = { completed: 0, retry: 0, leaseLost: 0 };
  for (const job of jobs) {
    let succeeded = false;
    try {
      await evaluate({ owner: job.user_id, window: job.window_key, dueAt: job.due_at });
      succeeded = true;
    } catch {
      // A falha vira retentativa sem copiar diagnóstico ou conteúdo privado para o histórico.
    }
    const accepted = await finish(job.user_id, job.window_key, job.lease_id, succeeded);
    if (!accepted) result.leaseLost++;
    else if (succeeded) result.completed++;
    else result.retry++;
  }
  return result;
}
