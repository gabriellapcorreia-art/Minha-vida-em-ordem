create or replace function public.mvo_lock_agenda_write()
returns trigger language plpgsql set search_path = '' as $$
declare actor uuid;
begin
  actor := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mvo.agenda:' || actor::text, 0));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger mvo_agenda_write_lock
  before insert or update or delete on public.agenda
  for each row execute function public.mvo_lock_agenda_write();

create or replace function public.mvo_commit_study_plan(
  owner_id uuid, expected_revision bigint, operation_id uuid, new_records jsonb, expected_agenda jsonb
)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare saved bigint; current_agenda jsonb;
begin
  if owner_id is null or owner_id is distinct from auth.uid() then
    raise exception 'Conta inválida' using errcode = '42501';
  end if;
  if jsonb_typeof(expected_agenda) is distinct from 'array' or pg_catalog.octet_length(expected_agenda::text) > 4194304 then
    raise exception 'Agenda inválida' using errcode = '22023';
  end if;
  select w.revision into saved from public.mvo_workspace_writes w
    where w.user_id = owner_id and w.operation_id = mvo_commit_study_plan.operation_id;
  if found then return saved; end if;

  -- Keep the lock order shared by mixed batches: workspace, then the account's Agenda.
  saved := public.mvo_commit_workspace(owner_id, expected_revision, operation_id, new_records);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mvo.agenda:' || owner_id::text, 0));
  select coalesce(jsonb_agg(jsonb_build_array(
    event.id,
    pg_catalog.to_char(event.inicio at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    pg_catalog.to_char(event.fim at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    event.dia_inteiro
  ) order by event.id), '[]'::jsonb) into current_agenda
  from public.agenda event
  where event.user_id = owner_id and not event.arquivado and event.status = 'agendado';
  if current_agenda is distinct from expected_agenda then
    raise exception 'A Agenda mudou desde a proposta' using errcode = '40001';
  end if;
  return saved;
end;
$$;
revoke execute on function public.mvo_commit_study_plan(uuid,bigint,uuid,jsonb,jsonb) from public, anon;
grant execute on function public.mvo_commit_study_plan(uuid,bigint,uuid,jsonb,jsonb) to authenticated;
