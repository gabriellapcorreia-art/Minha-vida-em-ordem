-- Aplicar exclusivamente no ambiente de homologação descartável.
create function public.mvo_commit_mixed(owner_id uuid, expected_revision bigint, operation_id uuid, new_records jsonb, legacy_actions jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; fields jsonb; target text; allowed text[]; row_id uuid; existing jsonb;
  cols text; assignments text; checked bigint; rep bigint; applied bigint;
begin
  if owner_id is null or owner_id is distinct from auth.uid() then
    raise exception 'Conta inválida' using errcode = '42501';
  end if;
  if jsonb_typeof(legacy_actions) is distinct from 'array' or jsonb_array_length(legacy_actions) not between 1 and 16
    or octet_length(legacy_actions::text) > 131072 then raise exception 'Lote inválido' using errcode = '22023'; end if;
  insert into public.mvo_workspaces(user_id) values(owner_id) on conflict do nothing;
  perform 1 from public.mvo_workspaces where user_id = owner_id for update;
  select revision into rep from public.mvo_workspace_writes w where w.user_id = owner_id and w.operation_id = mvo_commit_mixed.operation_id;
  if found then return rep; end if;
  checked := public.mvo_commit_workspace(owner_id, expected_revision, operation_id, new_records);
  for item in select value from jsonb_array_elements(legacy_actions) loop
    target := item->>'table';
    fields := item->'fields';
    row_id := (item->>'id')::uuid;
    allowed := case target
      when 'agenda' then array['titulo','descricao','categoria','inicio','fim','dia_inteiro','local','status']
      when 'compras' then array['nome','categoria','quantidade','unidade','prioridade','valor_estimado','valor_pago','comprado','data_compra','link','observacao']
      when 'habitos' then array['nome','categoria','periodo','horario','frequencia','fase','lembrete','ativo']
      when 'habitos_registros' then array['habito_id','data','status','observacao']
      when 'conquistas' then array['titulo','descricao','categoria','data_conquista','reflexao']
      when 'test_notes' then array['content']
    end;
    if allowed is null or row_id is null or jsonb_typeof(fields) is distinct from 'object'
      or fields = '{}'::jsonb or exists(select 1 from jsonb_object_keys(fields) k where not k = any(allowed))
      or not (item ? 'before') then raise exception 'Alteração inválida' using errcode = '22023'; end if;
    if (target = 'agenda' and fields ? 'status' and coalesce(fields->>'status','') not in ('agendado','concluido','cancelado')) then
      raise exception 'Situação inválida' using errcode = '22023';
    end if;
    execute format('select to_jsonb(r) from public.%I r where id=$1 and user_id=$2 for update', target)
      into existing using row_id, owner_id;
    if item->'before' <> 'null'::jsonb then
      execute format('select to_jsonb(r) from jsonb_populate_record(null::public.%I,$1) r', target)
        into item using item->'before';
    else
      item := null;
    end if;
    if existing is distinct from item then
      raise exception 'Registro alterado em outro dispositivo' using errcode = '40001';
    end if;
    select string_agg(format('%I', k), ',' order by k), string_agg(format('%1$I=src.%1$I', k), ',' order by k)
      into cols, assignments from jsonb_object_keys(fields) k;
    if existing is null then
      if (target = 'agenda' and exists (
        select 1 from public.agenda a where a.user_id=owner_id and a.status <> 'cancelado'
          and a.inicio=(fields->>'inicio')::timestamptz and lower(btrim(a.titulo))=lower(btrim(fields->>'titulo'))
      )) or (target = 'compras' and exists (
        select 1 from public.compras c where c.user_id=owner_id and not c.comprado and lower(btrim(c.nome))=lower(btrim(fields->>'nome'))
      )) or (target = 'test_notes' and exists (
        select 1 from public.test_notes n where n.user_id=owner_id and n.content=fields->>'content'
      )) then raise exception 'Registro duplicado' using errcode = '23505'; end if;
      execute format('insert into public.%1$I (id,user_id,%2$s) select $1,$2,%2$s from jsonb_populate_record(null::public.%1$I,$3)',target,cols)
        using row_id,owner_id,fields;
    else
      execute format('update public.%1$I set %2$s from jsonb_populate_record(null::public.%1$I,$3) src where %1$I.id=$1 and %1$I.user_id=$2',target,assignments)
        using row_id,owner_id,fields;
    end if;
    get diagnostics applied = row_count;
    if applied <> 1 then raise exception 'Registro indisponível' using errcode = '42501'; end if;
  end loop;
  return checked;
end;
$$;
revoke execute on function public.mvo_commit_mixed(uuid,bigint,uuid,jsonb,jsonb) from public, anon;
grant execute on function public.mvo_commit_mixed(uuid,bigint,uuid,jsonb,jsonb) to authenticated;

create table public.mvo_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  endpoint text not null unique check(length(endpoint) <= 1500 and endpoint like 'https://%'),
  keys jsonb not null check(octet_length(keys::text) <= 512 and jsonb_typeof(keys) = 'object'),
  enabled boolean not null default true
);
alter table public.mvo_push_devices enable row level security;
create policy mvo_push_self on public.mvo_push_devices for all to authenticated
  using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
revoke all on public.mvo_push_devices from public, anon, authenticated;
grant select, insert on public.mvo_push_devices to authenticated;
grant update (enabled, keys) on public.mvo_push_devices to authenticated;
grant select, update on public.mvo_push_devices to service_role;

create table public.mvo_push_outbox (
  user_id uuid not null references auth.users(id),
  device_id uuid not null references public.mvo_push_devices(id),
  window_key text not null check(length(window_key) between 1 and 120),
  due_at timestamptz not null,
  attempts integer not null default 0,
  state text not null default 'pendente' check(state in ('pendente','enviando','aceita','revogada','cancelada','falhou')),
  lease uuid,
  lease_until timestamptz,
  primary key(device_id,window_key)
);
alter table public.mvo_push_outbox enable row level security;
revoke all on public.mvo_push_outbox from public, anon, authenticated;
grant select, insert, update on public.mvo_push_outbox to service_role;
create index mvo_push_pending on public.mvo_push_outbox(due_at) where state in ('pendente','enviando');

create function public.mvo_claim_push(limit_jobs integer)
returns table(device_id uuid, window_key text, lease uuid, endpoint text, keys jsonb)
language sql security invoker set search_path = '' as $$
  with expired as (
    update public.mvo_push_outbox
    set state='falhou', lease=null, lease_until=null
    where state='enviando' and attempts >= 4 and lease_until < now()
  ), due as (
    select o.device_id, o.window_key from public.mvo_push_outbox o
    join public.mvo_push_devices d on d.id=o.device_id and d.user_id=o.user_id
    where d.enabled and o.due_at <= now() and o.attempts < 4
      and (o.state='pendente' or o.state='enviando' and o.lease_until < now())
    order by o.due_at, o.device_id
    limit greatest(1, least(50, coalesce(limit_jobs, 10)))
    for update of o skip locked
  ), claimed as (
    update public.mvo_push_outbox o set state='enviando', attempts=attempts+1, lease=gen_random_uuid(), lease_until=now()+interval '2 minutes'
    from due where o.device_id=due.device_id and o.window_key=due.window_key
    returning o.device_id,o.user_id,o.window_key,o.lease
  )
  select c.device_id,c.window_key,c.lease,d.endpoint,d.keys from claimed c
  join public.mvo_push_devices d on d.id=c.device_id and d.user_id=c.user_id;
$$;

create function public.mvo_finish_push(device uuid, window_name text, claim_id uuid, outcome text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  if outcome is null or outcome not in ('aceita','revogada','retentar') then return false; end if;
  update public.mvo_push_outbox set state=case
    when outcome <> 'retentar' then outcome when attempts >= 4 then 'falhou' else 'pendente' end,
    due_at=case when outcome='retentar' then now() + interval '1 minute' * power(2, attempts) else due_at end,
    lease=null, lease_until=null
  where device_id=device and window_key=window_name and lease=claim_id and state='enviando' and lease_until > now();
  get diagnostics n=row_count;
  if n=1 and outcome='revogada' then update public.mvo_push_devices set enabled=false where id=device; end if;
  return n=1;
end;
$$;
revoke execute on function public.mvo_claim_push(integer), public.mvo_finish_push(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.mvo_claim_push(integer), public.mvo_finish_push(uuid,text,uuid,text) to service_role;
