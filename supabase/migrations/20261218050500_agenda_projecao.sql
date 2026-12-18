-- A regra é consultada na mesma transação que reserva o horário.
create function public.mvo_rule_day(rule jsonb, day date) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
declare
  anchor date := (rule->>'start')::date;
  stride int := (rule->>'interval')::int;
  cap int := (rule->>'count')::int;
  mode text := rule->>'frequency';
  distance int;
  months int;
  anchor_dow int;
  target_dow int;
  weeks int;
  seen int;
  weekday int;
  allowed int[];
  candidate date;
begin
  if anchor is null or stride is null or stride not between 1 and 365 or day < anchor
    or day < (rule->>'validFrom')::date or day > nullif(rule->>'end','')::date
    or coalesce((rule->>'cancelled')::boolean,false) or coalesce((rule->>'archived')::boolean,false) then return false; end if;
  distance := day-anchor;
  if mode = 'diaria' then return distance % stride = 0 and (cap is null or distance / stride < cap); end if;
  if mode = 'semanal' then
    anchor_dow := extract(isodow from anchor)::int;
    target_dow := extract(isodow from day)::int;
    weeks := (distance + anchor_dow - 1) / 7;
    select array_agg(distinct ((value::int + 6) % 7) + 1) into allowed
      from jsonb_array_elements_text(coalesce(rule->'weekdays','[]'::jsonb));
    allowed := coalesce(allowed,array[anchor_dow]);
    if weeks % stride <> 0 or not target_dow = any(allowed) then return false; end if;
    if cap is null then return true; end if;
    seen := weeks / stride * cardinality(allowed);
    foreach weekday in array allowed loop
      if weekday < anchor_dow then seen := seen - 1; end if;
      if weekday <= target_dow then seen := seen + 1; end if;
    end loop;
    return seen <= cap;
  end if;
  if mode not in ('mensal','anual') then return false; end if;
  stride := stride * case when mode = 'anual' then 12 else 1 end;
  months := (extract(year from day)::int - extract(year from anchor)::int) * 12
    + extract(month from day)::int - extract(month from anchor)::int;
  if months % stride <> 0 or extract(day from day) <> extract(day from anchor) then return false; end if;
  if cap is null then return true; end if;
  if months / stride < cap then return true; end if;
  seen := 0;
  for i in 0..months / stride loop
    candidate := (date_trunc('month',anchor::timestamp) + make_interval(months=>i*stride))::date + extract(day from anchor)::int - 1;
    if extract(day from candidate) = extract(day from anchor) then seen := seen + 1; end if;
    if seen > cap then return false; end if;
  end loop;
  return true;
end;
$$;

create function public.mvo_projected_slots(rules jsonb, lo timestamptz, hi timestamptz)
returns table(root uuid, day date, start_at timestamptz, end_at timestamptz, protected boolean)
language sql stable security invoker set search_path = '' as $$
  with versions as (
    select r, coalesce(r->>'root',r->>'id')::uuid root_id,
      lead((r->>'validFrom')::date) over (partition by coalesce(r->>'root',r->>'id') order by r->>'validFrom',r->>'id') next_day
    from jsonb_array_elements(coalesce(rules,'[]'::jsonb)) r
  )
  select root_id, stamp::date, local_slot,
    local_slot + greatest(coalesce((r->>'duration')::numeric,0) * interval '1 millisecond',interval '1 microsecond'),
    coalesce((r->>'protected')::boolean,false) or coalesce(r->>'note' like 'Planejamento anual · %',false)
  from versions
  cross join lateral generate_series(
    greatest(((lo - greatest(coalesce((r->>'duration')::numeric,0),0) * interval '1 millisecond') at time zone (r->>'zone'))::date,(r->>'validFrom')::date)::timestamp,
    least((hi at time zone (r->>'zone'))::date, next_day - 1, nullif(r->>'end','')::date)::timestamp,
    interval '1 day'
  ) stamp
  cross join lateral (select stamp::date + (r->>'time')::time as local_time, r->>'zone' as tz) stamp_info
  cross join lateral (
    select min(candidate) as local_slot
    from generate_series(-1,1) delta
    cross join lateral (select (local_time at time zone 'UTC') + delta * interval '1 day' as sample) sample_info
    cross join lateral (select (local_time at time zone 'UTC') - ((sample at time zone tz) - (sample at time zone 'UTC')) as candidate) choice
    where candidate at time zone tz = local_time
  ) s
  where public.mvo_rule_day(r,stamp::date)
    and local_slot at time zone (r->>'zone') = stamp::date + (r->>'time')::time
    and local_slot < hi
    and local_slot + greatest(coalesce((r->>'duration')::numeric,0) * interval '1 millisecond',interval '1 microsecond') > lo
$$;

-- Horários efetivos e exceções individuais têm precedência sobre a projeção.
create function public.mvo_guard_projected_agenda() returns trigger
language plpgsql volatile security invoker set search_path = '' as $$
declare
  rules jsonb;
  lo timestamptz := new.inicio;
  hi timestamptz := greatest(coalesce(new.fim,new.inicio),new.inicio + interval '1 microsecond');
  guarded boolean;
begin
  if new.status = 'cancelado' or new.arquivado or lo is null then return new; end if;
  if tg_op = 'UPDATE' and row(new.inicio,new.fim,new.status,new.arquivado,new.planejamento_protegido,new.serie_id,new.serie_ocorrencia)
      is not distinct from row(old.inicio,old.fim,old.status,old.arquivado,old.planejamento_protegido,old.serie_id,old.serie_ocorrencia) then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('mvo:agenda:' || new.user_id::text, 0));
  select records->'agendaRules' into rules from public.mvo_workspaces where user_id = new.user_id;
  guarded := coalesce(new.planejamento_protegido,false)
    or coalesce((new.descricao like 'Proposta da revisão %' or new.descricao like 'Planejamento anual · %'),false);
  if exists (
    select 1 from public.mvo_projected_slots(rules,lo,hi) s
    where (guarded or s.protected) and s.root is distinct from new.serie_id
      and not exists (select 1 from public.agenda a where a.user_id = new.user_id
        and a.serie_id = s.root and a.serie_ocorrencia = s.day
        and (a.serie_excecao or a.status <> 'agendado'))
  ) then raise exception 'Há uma série recorrente neste horário.' using errcode = '23P01'; end if;
  return new;
end;
$$;
create trigger mvo_guard_projected_agenda before insert or update on public.agenda
for each row execute function public.mvo_guard_projected_agenda();

create function public.mvo_guard_agenda_rules() returns trigger
language plpgsql volatile security invoker set search_path = '' as $$
declare
  rules jsonb := coalesce(new.records->'agendaRules','[]'::jsonb);
  protected_rule jsonb;
  removed_root uuid;
  series_start timestamptz;
  series_end timestamptz;
begin
  if rules = coalesce(old.records->'agendaRules','[]'::jsonb) then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('mvo:agenda:' || new.user_id::text, 0));
  for removed_root in
    select distinct coalesce(r->>'root',r->>'id')::uuid
    from jsonb_array_elements(coalesce(old.records->'agendaRules','[]'::jsonb)) r
    where coalesce((r->>'protected')::boolean,false)
      and not exists (select 1 from jsonb_array_elements(rules) n
        where coalesce(n->>'root',n->>'id') = coalesce(r->>'root',r->>'id'))
  loop
    if exists (select 1 from public.agenda a where a.user_id = new.user_id and a.serie_id = removed_root
      and (a.serie_excecao or a.status <> 'agendado' or a.revisao_origem > 0)) then
      raise exception 'A série já tem ocorrências alteradas. Nada foi revertido.' using errcode = '23P01';
    end if;
    update public.agenda set arquivado = true
      where user_id = new.user_id and serie_id = removed_root and not arquivado;
  end loop;
  if exists (
    select 1 from public.agenda a
    cross join lateral public.mvo_projected_slots(rules, a.inicio,
      greatest(coalesce(a.fim,a.inicio),a.inicio+interval '1 microsecond')) s
    where a.user_id = new.user_id and not a.arquivado and a.status <> 'cancelado'
      and s.root is distinct from a.serie_id
      and (s.protected or a.planejamento_protegido or a.descricao like 'Proposta da revisão %' or a.descricao like 'Planejamento anual · %')
      and not exists (select 1 from public.agenda exception where exception.user_id = new.user_id
        and exception.serie_id = s.root and exception.serie_ocorrencia = s.day
        and (exception.serie_excecao or exception.status <> 'agendado'))
  ) then raise exception 'A série coincide com um compromisso reservado.' using errcode = '23P01'; end if;
  for protected_rule in select rule from jsonb_array_elements(rules) rule
    where (coalesce((rule->>'protected')::boolean,false) or rule->>'note' like 'Planejamento anual · %')
      and not coalesce((rule->>'archived')::boolean,false) and not coalesce((rule->>'cancelled')::boolean,false)
  loop
    series_start := (protected_rule->>'validFrom')::date::timestamp at time zone (protected_rule->>'zone');
    series_end := (nullif(protected_rule->>'end','')::date + 1)::timestamp at time zone (protected_rule->>'zone');
    if series_end is null or series_end - series_start > interval '367 days' then
      raise exception 'Use um período de até um ano para a série reservada.' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.mvo_projected_slots(rules,series_start,series_end) p
      cross join lateral public.mvo_projected_slots(rules,p.start_at,p.end_at) other
      where p.root = coalesce(protected_rule->>'root',protected_rule->>'id')::uuid
        and p.protected and p.root <> other.root
        and not exists (select 1 from public.agenda a where a.user_id = new.user_id
          and ((a.serie_id = p.root and a.serie_ocorrencia = p.day)
            or (a.serie_id = other.root and a.serie_ocorrencia = other.day))
          and (a.serie_excecao or a.status <> 'agendado'))
    ) then raise exception 'As séries coincidem em um horário reservado.' using errcode = '23P01'; end if;
  end loop;
  return new;
end;
$$;
create trigger mvo_guard_agenda_rules before update of records on public.mvo_workspaces
for each row execute function public.mvo_guard_agenda_rules();
