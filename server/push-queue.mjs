import { deliverPushJobs } from './web-push.mjs';

const unwrap = result => { if (result.error) throw result.error; return result.data; };

export function pushQueue(db) {
  const api = {
    async syncReminders(owner, desired) {
      const active = unwrap(await db.from('mvo_push_outbox').select('window_key,due_at,attempts').eq('user_id', owner)
        .like('window_key', 'lembrete:%').eq('state', 'pendente'));
      for (const key of new Set(active.map(row => row.window_key))) {
        if (!desired.has(key)) await api.revise(owner, key, null);
      }
      for (const [key, due] of desired) {
        if (active.some(row => row.window_key === key && row.attempts === 0 && Date.parse(row.due_at) !== +due)) {
          unwrap(await db.from('mvo_push_outbox').update({ due_at: due.toISOString() })
            .eq('user_id', owner).eq('window_key', key).eq('state', 'pendente').eq('attempts', 0));
        }
        // Uma ocorrência desativada pode voltar a ficar pendente; aceite e lease não são reabertos.
        unwrap(await db.from('mvo_push_outbox').update({ state: 'pendente', due_at: due.toISOString() })
          .eq('user_id', owner).eq('window_key', key).eq('state', 'cancelada').eq('attempts', 0));
        await api.enqueue(owner, key, due);
      }
    },
    async enqueue(owner, window, due) {
      const devices = unwrap(await db.from('mvo_push_devices').select('id').eq('user_id', owner).eq('enabled', true));
      if (!devices.length) return;
      unwrap(await db.from('mvo_push_outbox').upsert(devices.map(({ id }) => ({ user_id: owner, device_id: id, window_key: window, due_at: due.toISOString() })),
        { onConflict: 'device_id,window_key', ignoreDuplicates: true }));
    },
    async revise(owner, window, due) {
      const fields = due ? { due_at: due.toISOString() } : { state: 'cancelada' };
      unwrap(await db.from('mvo_push_outbox').update(fields).eq('user_id', owner).eq('window_key', window).eq('state', 'pendente'));
    },
    drain(send) {
      return deliverPushJobs({
        claim: async limit => unwrap(await db.rpc('mvo_claim_push', { limit_jobs: limit })).map(row => ({
          device: row.device_id, window: row.window_key, lease: row.lease, subscription: { endpoint: row.endpoint, keys: row.keys },
        })),
        complete: async (row, state) => unwrap(await db.rpc('mvo_finish_push', {
          device: row.device, window_name: row.window, claim_id: row.lease, outcome: state,
        })),
        send,
      });
    },
  };
  return api;
}
