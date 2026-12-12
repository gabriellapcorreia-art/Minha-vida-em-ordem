import { dayInZone, nextDay } from '../domain.js';
import { goalProgress } from './rules.js';
import { card, list, el, select, editor, entry, fromStore } from './fields.js';

export function periodStart(today, period) {
  if (period === 'ano') return today.slice(0, 4) + '-01-01';
  if (period === 'mes') return today.slice(0, 7) + '-01';
  const date = new Date(today + 'T00:00Z');
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

export function habitSummary(habits, records, start, end, zone) {
  const counts = { concluido: 0, nao_concluido: 0, nao_programado: 0, nao_registrado: 0 };
  const statuses = new Map(records.map(row => [row.habito_id + ':' + row.data, row.status]));
  for (const habit of habits) {
    const inception = habit.created_at ? dayInZone(new Date(habit.created_at), zone) : start;
    for (let day = start; day <= end; day = nextDay(day)) {
      const state = statuses.get(habit.id + ':' + day);
      if (Object.hasOwn(counts, state)) counts[state]++;
      else if (habit.ativo !== false && day >= inception && (!habit.frequencia || ['diaria','diária'].includes(habit.frequencia))) counts.nao_registrado++;
    }
  }
  return counts;
}

export async function evolution(ctx) {
  const { planner, today, zone } = ctx;
  const [habits, records, wins, goals, tasks, logs, sessions, workouts, hydration, diary, care, home] = await Promise.all([
    fromStore(ctx, 'habitos', 'habitos'), fromStore(ctx, 'habitos_registros', 'habitos'), fromStore(ctx, 'conquistas', 'conquistas'),
    planner.list('goals'), planner.list('tasks'), planner.list('progress'), planner.list('sessions'), planner.list('treinos'),
    planner.list('hidratacao'), planner.list('diario'), planner.list('cuidados'), planner.list('tarefasdomesticas'),
  ]);
  const areas = [
    ['Saúde', 'saude', ['atendimentos', 'tratamentos', 'sintomas']],
    ['Espiritualidade', 'espiritualidade', ['espiritual']],
    ['Vida social', 'social', ['social']],
    ['Viagens e experiências', 'viagens', ['roteiros']],
    ['Lista de desejos', 'desejos', ['desejos']],
    ['Filhos', 'filhos', ['familia']],
    ['Central financeira', 'financeiro', ['movimentacoes']],
  ].filter(([, route]) => ctx.enabledModules.includes(route));
  const bundles = await Promise.all(areas.map(async ([name, , kinds]) => [name,
    (await Promise.all(kinds.map(kind => planner.list(kind)))).flat()]));
  const summaries = el('div', null, 'grid');
  function draw(period) {
    const start = periodStart(today, period);
    const within = day => day && day >= start && day <= today;
    const habit = habitSummary(habits, records, start, today, zone);
    const study = sessions.filter(row => within(row.day));
    const grat = wins.filter(row => within(row.data_conquista));
    const goalList = list(goals.filter(row => row.state !== 'arquivada'), 'Sem metas cadastradas.', row => {
      const li = entry(row.name);
      const { value, target, unit } = goalProgress(row, { logs, tasks, records, habits, today });
      li.append(el('p', target ? value + ' de ' + target + ' ' + unit : 'Sem indicador registrado.'));
      return li;
    });
    const metric = (name, rows, count) => card(name, el('p', rows.length ? count(rows) : 'Sem registro no período.'));
    summaries.replaceChildren(
      card('Hábitos', el('p', habit.concluido + ' concluído(s) · ' + habit.nao_concluido + ' não realizado(s)'),
        el('p', habit.nao_registrado + ' sem registro · ' + habit.nao_programado + ' não programado(s)', 'muted')),
      metric('Estudos', study, rows => rows.reduce((n, row) => n + row.minutes, 0) + ' min em ' + rows.length + ' sessão(ões)'),
      metric('Conquistas', grat, rows => rows.length + ' conquista(s) registrada(s)'),
      card('Metas · posição atual', goalList),
      metric('Fitness', workouts.filter(row => within(row.date)), rows => rows.filter(row => row.status === 'realizado').length + ' realizado(s) de ' + rows.length + ' registro(s)'),
      metric('Hidratação', hydration.filter(row => !row.archived && within(row.date)), rows => rows.reduce((n, row) => n + row.volume, 0) + ' ml registrados'),
      metric('Desenvolvimento pessoal', diary.filter(row => within(row.date)), rows => rows.length + ' registro(s)'),
      metric('Autocuidado', care.filter(row => within(row.date)), rows => rows.filter(row => row.status === 'realizado').length + ' realizado(s) de ' + rows.length + ' registro(s)'),
      metric('Casa', home.filter(row => within(row.date)), rows => rows.filter(row => row.status === 'realizado').length + ' realizado(s) de ' + rows.length + ' registro(s)'),
      ...bundles.map(([name, rows]) => metric(name, rows.filter(row => within(row.date || row.due)), values => values.length + ' registro(s)')),
    );
  }
  draw('semana');
  return [card('Período do balanço', editor(select('Período', 'period', { semana: 'Semana', mes: 'Mês', ano: 'Ano' }),
    'Atualizar balanço', { period: 'semana' }, data => draw(data.period))), summaries];
}
