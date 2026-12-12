import { readFileSync } from 'node:fs';
const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const kind = process.argv[3];
function find(node) {
  if (!node || typeof node !== 'object') return;
  for (const [name, value] of Object.entries(node)) {
    if (typeof value === 'string' && (kind === 'public'
      ? /^(publishable_key|anon_key)$/i.test(name) || value.startsWith('sb_publishable_')
      : /^(secret_key|service_role_key)$/i.test(name) || value.startsWith('sb_secret_'))) return value;
    const found = find(value);
    if (found) return found;
  }
}
const result = find(data);
if (!result) throw new Error('O CLI não retornou a chave local solicitada.');
process.stdout.write(result);
