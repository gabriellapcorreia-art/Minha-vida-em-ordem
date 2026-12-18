-- Segmentação interna. Nenhum segmento fica visível antes do commit de todo o pacote.
create function public.mvo_commit_annual_plan(owner_id uuid, expected_revision bigint, operation_id uuid, new_records jsonb, legacy_actions jsonb)
returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  segment jsonb;
  revision bigint := expected_revision;
  replay bigint;
  current_operation uuid := operation_id;
begin
  if owner_id is null or owner_id is distinct from auth.uid() then
    raise exception 'Conta inválida' using errcode = '42501';
  end if;
  if operation_id is null or jsonb_typeof(legacy_actions) is distinct from 'array' then
    raise exception 'Lote inválido' using errcode = '22023';
  end if;
  if jsonb_array_length(legacy_actions) not between 1 and 800
    or octet_length(legacy_actions::text) > 1048576
    or exists (select 1 from jsonb_array_elements(legacy_actions) a where
      coalesce(a->>'table','') not in ('agenda','habitos') or octet_length(a::text) > 8000) then
    raise exception 'Lote inválido' using errcode = '22023';
  end if;
  insert into public.mvo_workspaces(user_id) values(owner_id) on conflict do nothing;
  perform 1 from public.mvo_workspaces where user_id = owner_id for update;
  select w.revision into replay from public.mvo_workspace_writes w
    where w.user_id = owner_id and w.operation_id = mvo_commit_annual_plan.operation_id;
  if found then return replay; end if;

  for segment in
    select jsonb_agg(action order by position)
    from jsonb_array_elements(legacy_actions) with ordinality as items(action,position)
    group by (position - 1) / 16 order by (position - 1) / 16
  loop
    revision := public.mvo_commit_mixed(owner_id, revision, current_operation, new_records, segment);
    current_operation := gen_random_uuid();
  end loop;
  return revision;
end;
$$;
revoke execute on function public.mvo_commit_annual_plan(uuid,bigint,uuid,jsonb,jsonb) from public, anon;
grant execute on function public.mvo_commit_annual_plan(uuid,bigint,uuid,jsonb,jsonb) to authenticated;

alter table public.agenda add column planejamento_protegido boolean default false;

-- Todos os escritores de horários adquirem a mesma trava por titular.
-- Horários comuns podem se sobrepor entre si; lotes confirmados reservam a faixa.
create function public.mvo_guard_planning_slot() returns trigger
language plpgsql volatile security invoker set search_path = '' as $$
declare
  reserve_slot boolean;
begin
  if tg_op = 'UPDATE' and old.planejamento_protegido is true then new.planejamento_protegido := true; end if;
  new.planejamento_protegido := coalesce(new.planejamento_protegido
    or new.descricao like 'Proposta da revisão %' or new.descricao like 'Planejamento anual · %', false);
  if new.status = 'cancelado' or new.arquivado or new.inicio is null then return new; end if;
  if tg_op = 'UPDATE' and row(new.inicio,new.fim,new.status,new.arquivado,new.planejamento_protegido,new.user_id)
      is not distinct from row(old.inicio,old.fim,old.status,old.arquivado,old.planejamento_protegido,old.user_id) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mvo:agenda:' || new.user_id::text, 0));
  reserve_slot := new.planejamento_protegido;
  if exists (
    select 1 from public.agenda a
    where a.user_id = new.user_id and a.id <> new.id and not a.arquivado and a.status <> 'cancelado'
      and a.inicio < greatest(coalesce(new.fim,new.inicio),new.inicio + interval '1 microsecond')
      and new.inicio < greatest(coalesce(a.fim,a.inicio),a.inicio + interval '1 microsecond')
      and (reserve_slot or a.planejamento_protegido or a.descricao like 'Proposta da revisão %' or a.descricao like 'Planejamento anual · %')
  ) then
    raise exception 'Já existe um compromisso neste horário.' using errcode = '23P01';
  end if;
  return new;
end;
$$;
create trigger mvo_guard_planning_slot before insert or update on public.agenda
for each row execute function public.mvo_guard_planning_slot();
