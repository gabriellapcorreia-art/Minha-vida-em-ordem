#!/usr/bin/env bash
set -eu

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/mvo-supabase-XXXXXXXX")"
chmod 700 "$scratch"
cd "$scratch"
stop_local() {
  supabase stop --no-backup >"$scratch/stop.log" 2>&1 || true
}
trap stop_local EXIT
supabase init >"$scratch/init.log" 2>&1
project="$(basename "$scratch")"
# O CLI usa `project_id` do arquivo gerado, que pode normalizar o nome do diretório.
config="$(find supabase -maxdepth 1 \( -name config.jsonc -o -name config.toml \) -print -quit)"
if [[ "$config" == *.jsonc ]]; then
  project="$(sed -nE 's/^ *"project_id": *"([^"]+)".*/\1/p' "$config")"
else
  project="$(sed -nE 's/^ *project_id *= *"([^"]+)".*/\1/p' "$config")"
fi
test -n "$project"
if ! supabase start -x realtime,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor >"$scratch/start.log" 2>&1; then
  printf 'A pilha local não iniciou. Consulte o log local protegido.\n' >&2
  exit 1
fi
docker exec -i "supabase_db_$project" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 <"$tests_dir/local-schema.sql" >/dev/null
for migration in "$tests_dir"/../../supabase/migrations/*.sql; do
  docker exec -i "supabase_db_$project" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -1 <"$migration" >/dev/null
done
docker exec -i "supabase_db_$project" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "notify pgrst, 'reload schema';" >/dev/null
supabase status -o json >"$scratch/status.json" 2>"$scratch/status.log"
MVO_TEST_PUBLIC_KEY="$(node --input-type=module - "$scratch/status.json" <<'NODE'
import { readFileSync } from 'node:fs';
const status = JSON.parse(readFileSync(process.argv[2], 'utf8'));
function publicKey(node) {
  if (!node || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string' && ((/^(publishable_key|anon_key)$/i.test(key)) ||
      (/^sb_publishable_/.test(value)))) return value;
    const found = publicKey(value);
    if (found) return found;
  }
}
const found = publicKey(status);
if (!found) throw new Error('O CLI não reportou uma chave pública local.');
process.stdout.write(found);
NODE
)" MVO_TEST_URL=http://127.0.0.1:54321 MVO_PROVISION_LOCAL=yes MVO_TEST_PLANNER_MIGRATION=yes \
  node "$tests_dir/supabase.mjs"
