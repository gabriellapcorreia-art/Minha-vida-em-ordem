import { habitReminderOccurs } from '../src/planner/habit-reminders.js';
import { dayInZone, nextDay, toInstant } from '../src/domain.js';
import { agendaReminder, reminderPending, seriesReminderOccurrences } from '../src/planner/reminder-rules.js';
import { getMonitorPreferences } from '../src/planner/aurora-monitor.js';

export function desiredReminderDeliveries({ reminders, marks, events, medical = new Map(), habits = new Map(), zone, today }) {
  const desired = new Map();
  for (const original of reminders) {
    if (original.archived || !/^[a-f0-9-]{36}$/i.test(original.id)) continue;
    const habitLink = original.source?.startsWith('habito:');
    const habit = habitLink && habits.get(original.source);
    if (habitLink && !habit) continue;
    const source = original.source && medical.get(original.source);
    const medicalLink = /^(tratamentos|atendimentos):/.test(original.source ?? '');
    if (medicalLink && (!source?.time || ['cancelado','realizado'].includes(source.status))) continue;
    const row = medicalLink ? { ...original, date: source.date, time: source.time, end: source.end,
      frequency: source.recurring ?? 'nenhuma' } : agendaReminder(original, events, zone);
    for (const day of [today, nextDay(today)]) {
      if (habit && !habitReminderOccurs(row, habit, day, zone)) continue;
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
    const [reminders, marks, events, treatments, encounters, habits] = await Promise.all([
      ctx.planner.list('reminders'), ctx.planner.list('reminderMarks'),
      ctx.enabledModules.includes('agenda') ? ctx.store.list('agenda') : [],
      ctx.enabledModules.includes('saude') ? ctx.planner.list('tratamentos') : [],
      ctx.enabledModules.includes('saude') ? ctx.planner.list('atendimentos') : [],
      ctx.enabledModules.includes('habitos') ? ctx.store.list('habitos') : [],
    ]);
    const medical = new Map([...treatments.map(row => ['tratamentos:' + row.id, row]),
      ...encounters.map(row => ['atendimentos:' + row.id, row])]);
    for (const [key, due] of desiredReminderDeliveries({ reminders, marks, events, medical, habits: new Map(habits.map(row => ['habito:' + row.id, row])), zone: ctx.zone, today: dayInZone(now, ctx.zone) })) {
      desired.set(key, due);
    }
  }
  await outbox.syncReminders(owner, desired);
}
