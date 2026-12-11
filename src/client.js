const defaultConfig = {
  url: 'https://xzcqbndncpuyermlierp.supabase.co',
  publishableKey: 'sb_publishable_ivGC-JvGTJJDqF8NNE8VCg_cD-MduV-',
};

export async function connect(config = defaultConfig) {
  if (!config.publishableKey.startsWith('sb_publishable_')) {
    throw new Error('Configure uma chave publicável do Supabase.');
  }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
  return createClient(config.url, config.publishableKey);
}
