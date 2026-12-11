-- Apenas desenvolvimento e CI descartável. Não agenda entregas no ambiente hospedado.
create table public.aurora_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  category text not null check (category in ('preferencia','rotina','objetivo','prioridade','decisao')),
  title text not null check (length(btrim(title)) between 1 and 100),
  content text not null check (length(btrim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table public.aurora_settings (
  user_id uuid primary key default auth.uid() references auth.users(id),
  enabled boolean not null default false,
  cadence text not null default 'diaria' check (cadence in ('diaria','semanal')),
  not_before time without time zone not null default '09:00',
  channel text not null default 'in_app' check (channel in ('in_app','push')),
  style text not null default 'direto' check (style in ('direto','acolhedor','detalhado')),
  configuration jsonb not null default '{}' check (jsonb_typeof(configuration) = 'object' and octet_length(configuration::text) <= 4096)
);

create table public.aurora_operation_runs (
  user_id uuid not null default auth.uid() references auth.users(id),
  operation_id uuid not null,
  action_count integer not null check (action_count >= 0),
  state text not null check (state in ('executada','desfeita','falhou')),
  created_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);

create table public.aurora_check_jobs (
  user_id uuid not null references auth.users(id),
  window_key text not null check (length(window_key) <= 40),
  due_at timestamptz not null,
  state text not null default 'pendente' check (state in ('pendente','processando','concluida','erro')),
  attempts integer not null default 0 check (attempts >= 0),
  primary key (user_id, window_key)
);
create index aurora_checks_due on public.aurora_check_jobs (due_at) where state = 'pendente';

alter table public.aurora_memory enable row level security;
alter table public.aurora_settings enable row level security;
alter table public.aurora_operation_runs enable row level security;
alter table public.aurora_check_jobs enable row level security;
create policy aurora_memory_owner on public.aurora_memory for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy aurora_settings_owner on public.aurora_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy aurora_runs_owner on public.aurora_operation_runs for select to authenticated
  using (user_id = (select auth.uid()));
create policy aurora_jobs_owner on public.aurora_check_jobs for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.aurora_memory, public.aurora_settings, public.aurora_operation_runs, public.aurora_check_jobs
  from public, anon, authenticated;
grant select, insert, delete on public.aurora_memory to authenticated;
grant update (category, title, content) on public.aurora_memory to authenticated;
grant select, insert on public.aurora_settings to authenticated;
grant update (enabled, cadence, not_before, channel, style, configuration) on public.aurora_settings to authenticated;
grant select on public.aurora_operation_runs, public.aurora_check_jobs to authenticated;

-- A fila usa lease para retomar a execução depois de uma interrupção.
alter table public.aurora_check_jobs add column lease_id uuid, add column lease_until timestamptz;
grant select, insert, update on public.aurora_check_jobs to service_role;
grant select, insert, update on public.aurora_operation_runs to service_role;

create function public.aurora_claim_checks(max_jobs integer default 10)
returns table (user_id uuid, window_key text, due_at timestamptz, lease_id uuid)
language sql security invoker set search_path = '' as $$
  with expired as (
    update public.aurora_check_jobs
    set state = 'erro', lease_id = null, lease_until = null
    where state = 'processando' and attempts >= 3 and lease_until < now()
  ), eligible as (
    select job.user_id, job.window_key
    from public.aurora_check_jobs as job
    where job.attempts < 3 and job.due_at <= now()
      and (job.state = 'pendente' or job.state = 'processando' and job.lease_until < now())
    order by job.due_at, job.user_id, job.window_key
    limit greatest(1, least(50, coalesce(max_jobs, 10)))
    for update skip locked
  )
  update public.aurora_check_jobs as job set
    state = 'processando', attempts = job.attempts + 1, lease_id = gen_random_uuid(),
    lease_until = now() + interval '5 minutes'
  from eligible
  where job.user_id = eligible.user_id and job.window_key = eligible.window_key
  returning job.user_id, job.window_key, job.due_at, job.lease_id;
$$;
revoke execute on function public.aurora_claim_checks(integer) from public, anon, authenticated;
grant execute on function public.aurora_claim_checks(integer) to service_role;

create function public.aurora_finish_check(owner_id uuid, job_window text, lease uuid, succeeded boolean)
returns boolean language sql security invoker set search_path = '' as $$
  with updated as (
    update public.aurora_check_jobs set
      state = case when succeeded then 'concluida' when attempts >= 3 then 'erro' else 'pendente' end,
      due_at = case when succeeded or attempts >= 3 then due_at else now() + interval '5 minutes' end,
      lease_id = null, lease_until = null
    where user_id = owner_id and window_key = job_window and lease_id = lease
      and state = 'processando' and lease_until > now()
    returning 1
  ) select exists (select 1 from updated);
$$;
revoke execute on function public.aurora_finish_check(uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.aurora_finish_check(uuid, text, uuid, boolean) to service_role;

-- Prova do contrato do executor privado para hidratação e despesa.
-- O gateway de servidor deve derivar owner_id da sessão e validar a aprovação.
grant select, insert on public.planner_records to service_role;
create function public.aurora_apply_record_batch(owner_id uuid, command_id uuid, actions jsonb, approved boolean default false)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  action jsonb;
  action_type text;
  action_date date;
  amount numeric;
  name text;
  size integer;
begin
  if jsonb_typeof(actions) is distinct from 'array' then
    raise exception 'Lote inválido' using errcode = '22023';
  end if;
  size := jsonb_array_length(actions);
  if size not between 1 and 8 or octet_length(actions::text) > 16000 then
    raise exception 'Lote inválido' using errcode = '22023';
  end if;
  insert into public.aurora_operation_runs(user_id, operation_id, action_count, state)
    values (owner_id, command_id, size, 'executada') on conflict do nothing;
  if not found then return 0; end if;
  for action in select value from jsonb_array_elements(actions) loop
    action_type := action->>'type';
    if jsonb_typeof(action) is distinct from 'object' or action_type is null or
       coalesce(action->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or
       jsonb_typeof(action->'value') is distinct from 'number' then
      raise exception 'Ação inválida' using errcode = '22023';
    end if;
    action_date := (action->>'date')::date;
    amount := (action->>'value')::numeric;
    if action_type = 'hydration' and amount between 1 and 10000000 and trunc(amount) = amount then
      insert into public.planner_records(user_id, kind, title, payload)
        values (owner_id, 'hidratacao', 'Hidratação', jsonb_build_object('date', action_date, 'volume', amount));
    elsif action_type = 'expense' and amount between 0 and 100000000 and trunc(amount, 2) = amount then
      if approved is distinct from true then raise exception 'Confirmação requerida' using errcode = '22023'; end if;
      name := btrim(coalesce(action->>'title',''));
      if length(name) not between 1 and 150 then raise exception 'Título inválido' using errcode = '22023'; end if;
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
      if exists (select 1 from public.planner_records
        where user_id = owner_id and kind = 'movimentacoes' and lower(title) = lower(name)
          and payload @> jsonb_build_object('type', 'despesa', 'date', action_date, 'value', amount, 'status', 'realizado'))
      then raise exception 'Despesa duplicada' using errcode = '23505'; end if;
      insert into public.planner_records(user_id, kind, title, payload)
        values (owner_id, 'movimentacoes', name, jsonb_build_object('date', action_date,
          'value', amount, 'type', 'despesa', 'recurring', 'nenhuma', 'status', 'realizado'));
    else
      raise exception 'Ação indisponível' using errcode = '22023';
    end if;
  end loop;
  return size;
end;
$$;
revoke execute on function public.aurora_apply_record_batch(uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.aurora_apply_record_batch(uuid, uuid, jsonb, boolean) to service_role;
