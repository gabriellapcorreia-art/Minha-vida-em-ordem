import { projectedAgenda } from '../src/planner/agenda-rules.js';
import { syncReminderDeliveries } from './reminder-delivery.mjs';
import { isolatedPushSender } from './web-push.mjs';
import { createClient } from '@supabase/supabase-js';
import { setTimeout as delay } from 'node:timers/promises';
import { dayInZone, defaultZone } from '../src/domain.js';
import { pathToFileURL } from 'node:url';
import { createPlanner } from '../src/planner/store.js';
import { supabaseRepository } from '../src/planner/supabase-repository.js';
import { checkWindow, getMonitorPreferences, runAuroraCheck } from '../src/planner/aurora-monitor.js';
import { modules } from '../src/views.js';
import { pushQueue } from './push-queue.mjs';
import { processAuroraJobs } from './aurora-worker.mjs';

export function monitorClient(env) {
  const origin = new URL(env.MVO_TEST_URL);
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || env.MVO_DISPOSABLE !== 'yes' ||
      origin.origin !== env.MVO_TEST_URL || !env.MVO_TEST_SERVICE_KEY) {
    throw new Error('O monitor desta etapa só opera no Supabase descartável em loopback.');
  }
  return createClient(origin.origin, env.MVO_TEST_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

function unwrap(result) {
  if (result.error) throw result.error;
  return result.data;
}

export async function scheduledCycle(db, now = new Date(), sendPush) {
  const ownerRows = [];
  for (let start = 0; ; start += 100) {
    const page = unwrap(await db.from('mvo_workspaces').select('user_id').order('user_id').range(start, start + 99));
    ownerRows.push(...page);
    if (page.length < 100) break;
  }
  const repo = supabaseRepository(db);
  async function context(owner) {
    const planner = createPlanner(null, async () => owner, null, repo);
    let zone = defaultZone;
    const store = { async list(name) {
      const rows = [];
      for (let start = 0; ; start += 500) {
        const page = unwrap(await db.from(name).select('*').eq('user_id', owner)
          .order(name === 'perfil' ? 'user_id' : 'id').range(start, start + 499));
        rows.push(...page);
        if (page.length < 500) return name === 'agenda'
          ? projectedAgenda(await planner.list('agendaRules'), rows, dayInZone(now, zone)) : rows;
      }
    } };
    const profile = (await store.list('perfil'))[0];
    const personal = (await planner.list('experience'))[0];
    zone = profile?.fuso_horario || defaultZone;
    try { dayInZone(new Date(), zone); } catch { zone = defaultZone; }
    return { planner, store, personal, zone,
      enabledModules: personal?.configured ? personal.enabled : [...modules.keys()] };
  }
  const outbox = pushQueue(db);
  for (const { user_id: owner } of ownerRows) {
    const ctx = await context(owner);
    await syncReminderDeliveries(ctx, owner, outbox, now);
    const window = checkWindow(now, ctx.zone, await getMonitorPreferences(ctx));
    if (window) unwrap(await db.from('aurora_check_jobs').upsert({ user_id: owner, window_key: window.key, due_at: now.toISOString() },
      { onConflict: 'user_id,window_key', ignoreDuplicates: true }));
  }
  const stats = await processAuroraJobs({
    claim: async limit => unwrap(await db.rpc('aurora_claim_checks', { max_jobs: limit })),
    evaluate: async ({ owner, window }) => {
      const ctx = await context(owner);
      const preferences = await getMonitorPreferences(ctx);
      if (!preferences?.enabled) return;
      await runAuroraCheck(ctx, now);
      const alerts = (await ctx.planner.list('auroraAlerts')).find(row => row.window === window);
      if (alerts?.alerts?.length && alerts.keys?.some(key => !key.startsWith('lembretes:'))) await outbox.enqueue(owner, window, now);
    },
    finish: async (owner, window, lease, succeeded) => unwrap(await db.rpc('aurora_finish_check',
      { owner_id: owner, job_window: window, lease, succeeded })),
  });
  if (sendPush) return { ...stats, push: await outbox.drain(sendPush) };
  return stats;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const db = monitorClient(process.env);
    const send = process.env.MVO_ISOLATED_PUSH_PORT ? isolatedPushSender({
      port: Number(process.env.MVO_ISOLATED_PUSH_PORT), subject: 'mailto:isolated@example.invalid',
      publicKey: process.env.MVO_ISOLATED_PUSH_PUBLIC, privateKey: process.env.MVO_ISOLATED_PUSH_PRIVATE,
    }) : undefined;
    const rawInterval = Number(process.env.MVO_MONITOR_INTERVAL_SECONDS || 0);
    const interval = rawInterval ? Math.max(60, Math.min(3600, rawInterval)) : 0;
    do {
      try { console.log(JSON.stringify(await scheduledCycle(db, new Date(), send))); }
      catch {
        if (!interval) throw new Error('Verificação falhou.');
        console.error('A verificação será tentada novamente no próximo ciclo.');
      }
      if (interval) await delay(interval * 1000);
    } while (interval);
  } catch {
    console.error('A verificação descartável falhou.');
    process.exitCode = 1;
  }
}
