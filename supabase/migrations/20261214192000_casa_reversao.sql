alter table public.compras
  add column arquivado boolean not null default false,
  add column revisao_origem bigint not null default 0;
alter table public.agenda add column revisao_origem bigint not null default 0;

alter table public.habitos_registros add column revisao_origem bigint not null default 0;

create function public.mvo_touch_origin_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revisao_origem := old.revisao_origem + 1;
  return new;
end;
$$;
create trigger mvo_compras_origin_revision before update on public.compras
for each row execute function public.mvo_touch_origin_revision();
create trigger mvo_agenda_origin_revision before update on public.agenda
for each row execute function public.mvo_touch_origin_revision();

create trigger mvo_habit_record_origin_revision before update on public.habitos_registros
for each row execute function public.mvo_touch_origin_revision();

create or replace function public.mvo_commit_mixed(owner_id uuid, expected_revision bigint, operation_id uuid, new_records jsonb, legacy_actions jsonb)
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
      when 'agenda' then array['titulo','descricao','categoria','inicio','fim','dia_inteiro','local','status','arquivado','serie_id','serie_ocorrencia','serie_excecao','revisao_origem']
      when 'compras' then array['nome','categoria','quantidade','unidade','prioridade','valor_estimado','valor_pago','comprado','data_compra','link','observacao','arquivado','revisao_origem']
      when 'habitos' then array['nome','categoria','periodo','horario','frequencia','fase','lembrete','ativo','programacao']
      when 'habitos_registros' then array['habito_id','data','status','observacao']
      when 'conquistas' then array['titulo','descricao','categoria','data_conquista','reflexao','arquivado','vinculo_tipo','vinculo_id']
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
    if fields ? 'revisao_origem' and (existing is not null or fields->>'revisao_origem' is distinct from '0') then
      raise exception 'Revisão de origem inválida' using errcode = '22023';
    end if;
    if existing is null then
      if (target = 'agenda' and exists (
        select 1 from public.agenda a where a.user_id=owner_id and a.status <> 'cancelado'
          and a.inicio=(fields->>'inicio')::timestamptz and lower(btrim(a.titulo))=lower(btrim(fields->>'titulo'))
      )) or (target = 'compras' and exists (
        select 1 from public.compras c where c.user_id=owner_id and not c.comprado and not c.arquivado and lower(btrim(c.nome))=lower(btrim(fields->>'nome'))
      )) or (target = 'conquistas' and exists (
        select 1 from public.conquistas c where c.user_id=owner_id and not c.arquivado
          and c.data_conquista=(fields->>'data_conquista')::date and lower(btrim(c.titulo))=lower(btrim(fields->>'titulo'))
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
