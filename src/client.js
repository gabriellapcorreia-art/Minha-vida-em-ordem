import { deployment } from './deployment.js';


export async function connect(config = deployment.supabase) {
  if (!config.publishableKey.startsWith('sb_publishable_')) {
    throw new Error('Configure uma chave publicável do Supabase.');
  }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
  return createClient(config.url, config.publishableKey);
}
