import webPush from 'web-push';
import { createHash } from 'node:crypto';

export function isolatedPushSender({ subject, publicKey, privateKey, port, agent }) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('Configure a porta isolada do receptor de testes.');
  }
  return async ({ subscription, window }) => {
    const endpoint = new URL(subscription.endpoint);
    if (endpoint.origin !== 'https://127.0.0.1:' + port || endpoint.username || endpoint.password || endpoint.hash) {
      throw new Error('Endpoint fora do receptor isolado.');
    }
    try {
      const outcome = await webPush.sendNotification(subscription, JSON.stringify({ type: 'mvo-alert' }), {
        TTL: 3600, agent, timeout: 5000, urgency: 'normal',
        topic: createHash('sha256').update(window).digest('base64url').slice(0, 32),
        vapidDetails: { subject, publicKey, privateKey },
      });
      return outcome.statusCode >= 200 && outcome.statusCode < 300 ? 'aceita' : 'retentar';
    } catch (error) {
      return [404, 410].includes(error.statusCode) ? 'revogada' : 'retentar';
    }
  };
}

export async function deliverPushJobs({ claim, complete, send }, limit = 10) {
  const totals = { aceita: 0, revogada: 0, retentar: 0 };
  for (const job of await claim(limit)) {
    let state = 'retentar';
    try { state = await send(job); } catch {}
    await complete(job, state);
    totals[state]++;
  }
  return totals;
}
