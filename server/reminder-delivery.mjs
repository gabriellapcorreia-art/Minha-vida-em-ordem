import { chooseRoutine, routineState } from '../src/planner/routine-versions.js';
import { datedSourceReminder, dueSource } from '../src/planner/source-reminder.js';
import { habitReminderOccurs } from '../src/planner/habit-reminders.js';
import { dayInZone, nextDay, toInstant } from '../src/domain.js';
import { agendaReminder, reminderPending, seriesReminderOccurrences } from '../src/planner/reminder-rules.js';
import { getMonitorPreferences } from '../src/planner/aurora-monitor.js';

export function desiredReminderDeliveries({ reminders, marks, events, medical = new Map(), dated = new Map(), habits = new Map(), rituals = [], zone, today }) {
  const desired = new Map();
  for (const original of reminders) {
    if (original.archived || !/^[a-f0-9-]{36}$/i.test(original.id)) continue;
    const habitLink = original.source?.startsWith('habito:');
    const habit = habitLink && habits.get(original.source);
    if (habitLink && !habit) continue;
    const source = original.source && medical.get(original.source);
    const medicalLink = /^(tratamentos|atendimentos):/.test(original.source ?? '');
    if (medicalLink && (!source?.time || ['cancelado','realizado'].includes(source.status))) continue;
    const row = dueSource(original.source) ? datedSourceReminder(original,dated.get(original.source),today) : medicalLink ? { ...original, date: source.date, time: source.time, end: source.end,
      frequency: source.recurring ?? 'nenhuma' } : agendaReminder(original, events, zone);
    if (row.archived) continue;
    for (const day of [today, nextDay(today)]) {
      if (habit && !habitReminderOccurs(row, habit, day, zone, date =>
        routineState(chooseRoutine(rituals,date,today),'habit:' + habit.id) === 'dispensado')) continue;
      const instances = row.source?.startsWith('serie:') ? seriesReminderOccurrences(row, events, day, zone) : [row];
      for (const instance of instances) {
        if (!instance.time || !reminderPending(instance, day, marks)) continue;
        try {
          const key = 'lembrete:' + row.id + ':' + (instance.occurrenceId ? instance.occurrenceId + ':' : '') + day;
          desired.set(key, new Date(toInstant(day + 'T' + instance.time, zone)));
        } catch {
          // Horários civis inexistentes não geram avisos em outra hora.
        }
      }
    }
  }
  return desired;
}

export async function syncReminderDeliveries(ctx, owner, outbox, now) {
  const prefs = await getMonitorPreferences(ctx);
  const desired = new Map();
  if (prefs?.enabled && prefs.areas?.includes('lembretes') && ctx.enabledModules.includes('lembretes')) {
    const [reminders, marks, events, treatments, encounters, habits, documents, entries, areas, socials, spiritual, itineraries, rituals] = await Promise.all([
      ctx.planner.list('reminders'), ctx.planner.list('reminderMarks'),
      ctx.enabledModules.includes('agenda') ? ctx.store.list('agenda') : [],
      ctx.enabledModules.includes('saude') ? ctx.planner.list('tratamentos') : [],
      ctx.enabledModules.includes('saude') ? ctx.planner.list('atendimentos') : [],
      ctx.enabledModules.includes('habitos') ? ctx.store.list('habitos') : [],
      ctx.enabledModules.includes('documentos') ? ctx.planner.list('documentos') : [],
      ctx.planner.list('customEntries'),ctx.planner.list('customAreas'),
      ctx.enabledModules.includes('social') ? ctx.planner.list('social') : [],
      ctx.enabledModules.includes('espiritualidade') ? ctx.planner.list('espiritual') : [],
      ctx.enabledModules.includes('viagens') ? ctx.planner.list('roteiros') : [],
      ctx.planner.list('rituais'),
    ]);
    const medical = new Map([...treatments.map(row => ['tratamentos:' + row.id, row]),
      ...encounters.map(row => ['atendimentos:' + row.id, row])]);
    const dated = new Map([...documents.map(row => ['documentos:' + row.id,row]),
      ...[ ['social',socials], ['espiritual',spiritual], ['roteiros',itineraries] ].flatMap(([kind,rows]) => rows.map(row => [kind + ':' + row.id,row])),
      ...entries.filter(row => areas.some(area => area.id === row.area && area.enabled !== false)).map(row => ['customEntries:' + row.id,row])]);
    for (const [key, due] of desiredReminderDeliveries({ reminders, marks, events, medical, dated, rituals, habits: new Map(habits.map(row => ['habito:' + row.id, row])), zone: ctx.zone, today: dayInZone(now, ctx.zone) })) {
      desired.set(key, due);
    }
  }
  await outbox.syncReminders(owner, desired);
}
