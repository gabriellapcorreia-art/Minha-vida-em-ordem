import assert from 'node:assert/strict';
import { prepareBatch, executeBatch } from '../../src/planner/aurora-executor.js';
import { applyPlan } from '../../src/planner/aurora-plan.js';
import { nextDay } from '../../src/domain.js';
import { periodStart } from '../../src/planner/evolution.js';

export async function verifyDailyWeek(first, second, store, today, refresh) {
  const sunday = new Date(Date.parse(periodStart(today, 'semana')) - 86400000).toISOString().slice(0, 10);
  const monday = periodStart(sunday, 'semana');
  const days = [monday];
  while (days.length < 7) days.push(nextDay(days.at(-1)));
  const zone = 'America/Sao_Paulo';
  const context = (day, planner = first) => ({
    today: day, zone, planner, store, enabledModules: ['agenda','habitos','fitness','checklists','lembretes'],
  });
  const run = async (day, text, planner = first) =>
    executeBatch(planner, await prepareBatch(context(day, planner), text), true);
  await store.add('habitos', { nome: 'Vitaminas', created_at: monday + 'T03:00:00Z' });
  await run(monday, 'criar checklist: Manhã; criar checklist: Noite; marcar série: Revisão | hoje às 14:00 | diaria | 5');
  await run(monday, 'adicionar checklist: Manhã | Água; adicionar checklist: Noite | Leitura; vincular checklist: Noite | hábito | Vitaminas');

  for (const [index, day] of days.entries()) {
    if (index !== 3 && index !== 6) await run(day, 'Fiz todo o checklist da manhã; bebi 250 ml');
    if (index === 0 || index === 4) await run(day, 'Fiz todo o checklist da noite.');
    if (index === 1) {
      await run(day, 'adiar compromisso: Revisão | ocorrencia=' + day + ' | data=amanhã | hora=15:00');
      await run(day, 'Na verdade, ainda não tomei minhas vitaminas.');
    }
    if (index === 2) {
      const stale = await prepareBatch(context(day), 'Fiz todo o checklist da noite.');
      await run(day, 'corrigir checklist: Noite | Leitura | Ler capítulo', second);
      await assert.rejects(executeBatch(first, stale), /mudou/);
      await assert.rejects(run(day, 'Concluí tudo, menos Ler capítulo.', second), /nome do checklist/);
      await run(day, 'Fiz todo o checklist da noite.', second);
      await refresh();
    }
    const summary = await applyPlan(context(day, second), { type: 'resumo_hoje' });
    assert.match(summary, index === 3 || index === 6 ? /0 ml registrados/ : /250 ml registrados/);
  }

  await run(sunday, 'corrigir hidratação: 250 ml para 400 ml | ' + days[1]);
  const weekly = await applyPlan(context(sunday, second), { type: 'balanco', period: 'semanal' });
  assert.match(weekly, /3 hábito\(s\) concluído\(s\) · 1 não realizado\(s\).*1400 ml registrados/);
  assert.equal((await store.list('agenda')).filter(row => row.serie_id).length, 5);
}
