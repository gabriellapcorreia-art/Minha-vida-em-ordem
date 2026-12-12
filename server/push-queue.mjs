import { deliverPushJobs } from './web-push.mjs';

const unwrap = result => { if (result.error) throw result.error; return result.data; };

export function pushQueue(db) {
  return {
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
}
