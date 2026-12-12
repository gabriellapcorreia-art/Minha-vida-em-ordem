-- Guarda as coleções do planner com concorrência otimista e isolamento por conta.
-- Agenda, hábitos, compras, perfil, conquistas e notas continuam nas tabelas originais.
create table public.mvo_workspaces (
  user_id uuid primary key default auth.uid() references auth.users(id),
  revision bigint not null default 0 check (revision >= 0),
  records jsonb not null default '{}' check (jsonb_typeof(records) = 'object' and octet_length(records::text) <= 4194304),
  updated_at timestamptz not null default now()
);
create table public.mvo_workspace_writes (
  user_id uuid not null references auth.users(id),
  operation_id uuid not null,
  revision bigint not null check (revision > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);
alter table public.mvo_workspaces enable row level security;
alter table public.mvo_workspace_writes enable row level security;
create policy mvo_workspace_self on public.mvo_workspaces for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy mvo_write_self on public.mvo_workspace_writes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.mvo_workspaces, public.mvo_workspace_writes from public, anon, authenticated;
grant select, insert on public.mvo_workspaces, public.mvo_workspace_writes to authenticated, service_role;
grant update (revision, records, updated_at) on public.mvo_workspaces to authenticated, service_role;

create function public.mvo_commit_workspace(owner_id uuid, expected_revision bigint, operation_id uuid, new_records jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare latest bigint; replay bigint;
begin
  if owner_id is null or (current_user <> 'service_role' and owner_id is distinct from auth.uid()) then
    raise exception 'Conta inválida' using errcode = '42501';
  end if;
  if expected_revision < 0 or operation_id is null or jsonb_typeof(new_records) is distinct from 'object'
    or octet_length(new_records::text) > 4194304 or exists (
      select 1 from jsonb_each(new_records) as collection(name, rows)
      where jsonb_typeof(rows) <> 'array' or name not in (
        'checklists','checklistItems','checklistMarks','goals','progress','projects','tasks','courses','subjects','topics',
        'sessions','books','quotes','readingGoals','rituais','reminders','reminderMarks','auroraHistory','auroraOperations',
        'auroraPreferences','auroraMemory','auroraAlerts','experience','moduleLabels','customAreas','customFields',
        'customEntries','personalInbox','atendimentos','tratamentos','sintomas','diario','espiritual','social','destinos',
        'roteiros','desejos','cartoes','faturas','movimentacoes','obrigacoes','contas','reservas','dependentes','familia',
        'treinos','exercicios','medidas','hidratacao','cuidados','produtos','ambientes','tarefasdomesticas','documentos'
      )
    ) then raise exception 'Espaço inválido' using errcode = '22023'; end if;
  insert into public.mvo_workspaces(user_id) values (owner_id) on conflict do nothing;
  select revision into latest from public.mvo_workspaces where user_id = owner_id for update;
  select history.revision into replay from public.mvo_workspace_writes history
    where history.user_id = owner_id and history.operation_id = mvo_commit_workspace.operation_id;
  if found then return replay; end if;
  if latest is distinct from expected_revision then raise exception 'Revisão desatualizada' using errcode = '40001'; end if;
  update public.mvo_workspaces set revision = latest + 1, records = new_records, updated_at = now()
    where user_id = owner_id;
  insert into public.mvo_workspace_writes(user_id, operation_id, revision) values (owner_id, operation_id, latest + 1);
  return latest + 1;
end;
$$;
revoke execute on function public.mvo_commit_workspace(uuid,bigint,uuid,jsonb) from public, anon;
grant execute on function public.mvo_commit_workspace(uuid,bigint,uuid,jsonb) to authenticated, service_role;

-- O arquivo já foi decifrado e validado no cliente. RLS e chaves continuam ativas.
create function public.mvo_restore_backup(owner_id uuid, expected_revision bigint, operation_id uuid, new_records jsonb, legacy jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare result bigint;
begin
  if owner_id is distinct from auth.uid() or owner_id is null then raise exception 'Conta inválida' using errcode = '42501'; end if;
  if jsonb_typeof(legacy) is distinct from 'object' or octet_length(legacy::text) > 4194304 then
    raise exception 'Cópia legada inválida' using errcode = '22023';
  end if;
  result := public.mvo_commit_workspace(owner_id, expected_revision, operation_id, new_records);
  -- Titular vem da sessão. Somente inserção de IDs ausentes, preservando registros atuais.
  insert into public.agenda select row.* from jsonb_populate_recordset(null::public.agenda, coalesce(legacy->'agenda', '[]')) row
    where row.user_id = owner_id on conflict do nothing;
  insert into public.habitos select row.* from jsonb_populate_recordset(null::public.habitos, coalesce(legacy->'habitos', '[]')) row
    where row.user_id = owner_id on conflict do nothing;
  insert into public.habitos_registros select row.* from jsonb_populate_recordset(null::public.habitos_registros, coalesce(legacy->'habitos_registros', '[]')) row
    where row.user_id = owner_id on conflict do nothing;
  insert into public.compras select row.* from jsonb_populate_recordset(null::public.compras, coalesce(legacy->'compras', '[]')) row
    where row.user_id = owner_id on conflict do nothing;
  insert into public.perfil select row.* from jsonb_populate_recordset(null::public.perfil, coalesce(legacy->'perfil', '[]')) row
    where row.user_id = owner_id and (row.foto_path is null or split_part(row.foto_path, '/', 1) = owner_id::text) on conflict do nothing;
  insert into public.conquistas select row.* from jsonb_populate_recordset(null::public.conquistas, coalesce(legacy->'conquistas', '[]')) row
    where row.user_id = owner_id and (row.foto_path is null or split_part(row.foto_path, '/', 1) = owner_id::text) on conflict do nothing;
  insert into public.test_notes select row.* from jsonb_populate_recordset(null::public.test_notes, coalesce(legacy->'test_notes', '[]')) row
    where row.user_id = owner_id on conflict do nothing;
  return result;
end;
$$;
revoke execute on function public.mvo_restore_backup(uuid,bigint,uuid,jsonb,jsonb) from public, anon;
grant execute on function public.mvo_restore_backup(uuid,bigint,uuid,jsonb,jsonb) to authenticated;

create function public.mvo_export_backup()
returns jsonb language sql stable security invoker set search_path = '' as $$
select jsonb_build_object(
  'owner', auth.uid(),
  'planner', jsonb_build_object('format','mvo-planner','version',1,'owner',auth.uid(),
    'records', coalesce((select records - 'auroraOperations' from public.mvo_workspaces where user_id=auth.uid()), '{}'::jsonb)),
  'legacy', jsonb_build_object(
    'agenda', coalesce((select jsonb_agg(a) from public.agenda a where user_id=auth.uid()), '[]'),
    'habitos', coalesce((select jsonb_agg(a) from public.habitos a where user_id=auth.uid()), '[]'),
    'habitos_registros', coalesce((select jsonb_agg(a) from public.habitos_registros a where user_id=auth.uid()), '[]'),
    'compras', coalesce((select jsonb_agg(a) from public.compras a where user_id=auth.uid()), '[]'),
    'perfil', coalesce((select jsonb_agg(a) from public.perfil a where user_id=auth.uid()), '[]'),
    'conquistas', coalesce((select jsonb_agg(a) from public.conquistas a where user_id=auth.uid()), '[]'),
    'test_notes', coalesce((select jsonb_agg(a) from public.test_notes a where user_id=auth.uid()), '[]')
  )
);
$$;
revoke execute on function public.mvo_export_backup() from public, anon;
grant execute on function public.mvo_export_backup() to authenticated;
