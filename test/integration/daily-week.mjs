import assert from 'node:assert/strict';
import { prepareBatch, executeBatch } from '../../src/planner/aurora-executor.js';
import { applyPlan } from '../../src/planner/aurora-plan.js';
import { nextDay } from '../../src/domain.js';
import { periodStart } from '../../src/planner/evolution.js';
import { prepareReviewActions } from '../../src/planner/review-actions.js';
import { conditionalDeadline } from '../../src/planner/deadline-options.js';

export async function verifyDailyWeek(first, second, store, today, refresh) {
  const sunday = new Date(Date.parse(periodStart(today, 'semana')) - 86400000).toISOString().slice(0, 10);
  const monday = periodStart(sunday, 'semana');
  const days = [monday];
  while (days.length < 7) days.push(nextDay(days.at(-1)));
  const zone = 'America/Sao_Paulo';
  const context = (day, planner = first) => ({
    today: day, zone, planner, store, enabledModules: ['agenda','habitos','fitness','checklists','lembretes','evolucao','estudos','biblioteca','financeiro','projetos','metas','conquistas'],
  });
  const run = async (day, text, planner = first) =>
    executeBatch(planner, await prepareBatch(context(day, planner), text), true);
  await store.add('habitos', { nome: 'Vitaminas', created_at: monday + 'T03:00:00Z' });
  await run(monday, 'criar checklist: Manhã; criar checklist: Noite; marcar série: Revisão | hoje às 14:00 | diaria | 5');
  await run(monday, 'adicionar checklist: Manhã | Água; adicionar checklist: Noite | Leitura; vincular checklist: Noite | hábito | Vitaminas');

  const habit = (await store.list('habitos')).find(row => row.nome === 'Vitaminas');
  const walk = await store.add('habitos',{nome:'Caminhada fictícia',created_at:monday + 'T03:00:00Z'});
  await first.save('rituais',{kind:'rotina-adaptavel',settings:{defaults:{},holidays:[],activities:{['habit:' + walk.id]:['completa'],['habit:' + habit.id]:['minima','habitual','completa']}}});
  await run(monday,'criar projeto: Projeto da semana fictícia; criar meta: Meta da semana fictícia; Registrar acontecimento: Prova fictícia da semana | Comparecer à prova | ' + days[2] + ' | ' + days[3]);
  await run(monday,'criar curso: Curso semanal; criar disciplina: Curso semanal | Disciplina semanal; criar assunto: Disciplina semanal | Assunto semanal');
  await run(monday,'cadastrar livro: Livro semanal; retomar livro: Livro semanal');

  for (const [index, day] of days.entries()) {
    if (index !== 3 && index !== 6) await run(day, 'Fiz todo o checklist da manhã; bebi 250 ml');
    if (index === 0 || index === 4) await run(day, 'Fiz todo o checklist da noite.');
    if (index === 1) {
      await run(day,'Hoje quero fazer apenas minha rotina mínima.');
      const selection = (await second.list('rituais')).find(row=>row.date === day)?.adaptableRoutine;
      assert.equal(selection.version,'minima');
      assert.ok(selection.excluded.includes('habit:' + walk.id));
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
      await run(day,'Estudei duas horas de Assunto semanal hoje; Li dez páginas hoje',second);
    }
    if (index === 4) await run(day,'Gastei doze reais e cinquenta centavos com caderno fictício');
    if (index === 5) await run(day,'Confirmar acontecimento: Prova fictícia da semana | ' + days[2]);
    if (index === 6) await run(day,'Registrar conquista: Marco fictício da semana | ' + day + ' | Aprendizado');
    const summary = await applyPlan(context(day, second), { type: 'resumo_hoje' });
    assert.match(summary, index === 3 || index === 6 ? /0 ml registrados/ : /250 ml registrados/);
  }

  await run(sunday, 'corrigir hidratação: 250 ml para 400 ml | ' + days[1]);
  const weekly = await applyPlan(context(sunday, second), { type: 'balanco', period: 'semanal' });
  assert.match(weekly, /3 hábitos concluídos · 1 não realizado.*1400 ml registrados/);
  assert.equal((await store.list('agenda')).filter(row => row.serie_id).length, 5);
  const event = (await second.list('rituais')).find(row=>row.name === 'Prova fictícia da semana');
  assert.equal(conditionalDeadline({deadlineKind:'condicional',deadlineTrigger:'external:' + event.id,deadlineOffset:1},[],[event]).date,days[3]);
  await run(sunday,'pausar livro: Livro semanal');
  const tomorrow = nextDay(sunday);
  const plan = await prepareReviewActions(context(sunday),[
    {type:'tarefa',name:'Revisar matéria fictícia',date:tomorrow},
    {type:'agenda',name:'Reflexão da próxima semana',date:tomorrow,time:'09:00',minutes:30},
  ], 'semana · ' + monday);
  await assert.rejects(executeBatch(first,plan),/Confirme/);
  await executeBatch(first,plan,true);
  assert.ok((await second.list('personalInbox')).some(row=>row.name === 'Revisar matéria fictícia'));
  assert.ok((await store.list('agenda')).some(row=>row.titulo === 'Reflexão da próxima semana'));
}
