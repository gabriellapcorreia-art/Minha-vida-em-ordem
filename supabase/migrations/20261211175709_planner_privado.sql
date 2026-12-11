-- Validar em uma instância descartável com o esquema da agenda já instalado.
create table public.planner_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  kind text not null check (kind in (
    'checklists','checklistItems','checklistMarks','goals','progress','projects',
    'courses','subjects','topics','sessions','books','quotes','readingGoals','contacts',
    'cartoes','faturas','movimentacoes','obrigacoes','contas','reservas','familia',
    'treinos','exercicios','medidas','hidratacao','cuidados','produtos','ambientes',
    'tarefasdomesticas','documentos'
  )),
  title text not null check (length(btrim(title)) between 1 and 150),
  category text not null default '' check (length(category) <= 150),
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 32768),
  natural_key text generated always as (
    case
      when kind = 'faturas' and payload->>'card' <> '' and payload->>'month' <> ''
        then (payload->>'card') || '/' || (payload->>'month')
      when kind = 'readingGoals' then payload->>'year'
      when kind = 'checklistMarks' then (payload->>'item') || '/' || (payload->>'date')
      when payload->>'origin' <> '' and payload->>'date' <> ''
        then (payload->>'origin') || '/' || (payload->>'date')
      else null
    end
  ) stored,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, kind, natural_key),
  unique (user_id, id),
  unique (user_id, id, kind),
  check (kind not in ('checklistMarks','readingGoals','faturas') or nullif(natural_key, '') is not null)
);
create index planner_records_owner_category on public.planner_records (user_id, kind, category);

create table public.planner_links (
  user_id uuid not null default auth.uid(),
  source_id uuid not null,
  target_id uuid not null,
  relation text not null check (relation in ('parent','reference','attachment','tracks','recurrence')),
  active boolean not null default true,
  primary key (user_id, source_id, target_id, relation),
  foreign key (user_id, source_id) references public.planner_records (user_id, id),
  foreign key (user_id, target_id) references public.planner_records (user_id, id),
  check (source_id <> target_id)
);

create table public.planner_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  project_kind text generated always as ('projects'::text) stored,
  assignee_id uuid,
  assignee_kind text generated always as ('contacts'::text) stored,
  assignee_label text not null default '' check (length(assignee_label) <= 80),
  title text not null check (length(btrim(title)) between 1 and 150),
  description text not null default '',
  state text not null default 'aberta' check (state in ('aberta','em_andamento','concluida','cancelada','arquivada')),
  priority text not null default 'normal' check (priority in ('baixa','normal','alta')),
  cost_cents bigint check (cost_cents >= 0),
  scheduled_at timestamptz,
  all_day boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, id, project_id),
  foreign key (user_id, project_id, project_kind) references public.planner_records (user_id, id, kind),
  foreign key (user_id, assignee_id, assignee_kind) references public.planner_records (user_id, id, kind)
);

create table public.planner_dependencies (
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  task_id uuid not null,
  prerequisite_id uuid not null,
  active boolean not null default true,
  primary key (user_id, task_id, prerequisite_id),
  foreign key (user_id, task_id, project_id) references public.planner_tasks (user_id, id, project_id),
  foreign key (user_id, prerequisite_id, project_id) references public.planner_tasks (user_id, id, project_id),
  check (task_id <> prerequisite_id)
);

alter table public.planner_records enable row level security;
alter table public.planner_links enable row level security;
alter table public.planner_tasks enable row level security;
alter table public.planner_dependencies enable row level security;

create policy records_do_proprietario on public.planner_records for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy vinculos_do_proprietario on public.planner_links for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tarefas_do_proprietario on public.planner_tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy dependencias_do_proprietario on public.planner_dependencies for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.planner_records, public.planner_links, public.planner_tasks, public.planner_dependencies from anon, authenticated;
grant select, insert on public.planner_records, public.planner_links, public.planner_tasks, public.planner_dependencies to authenticated;
grant update (title, category, payload, archived_at) on public.planner_records to authenticated;
grant update (active) on public.planner_links, public.planner_dependencies to authenticated;
grant update (assignee_id, assignee_label, title, description, state, priority, cost_cents, scheduled_at, all_day)
  on public.planner_tasks to authenticated;

create function public.planner_sync_task_agenda() returns trigger language plpgsql security invoker
set search_path = '' as $$
begin
  if new.scheduled_at is null then
    update public.agenda set status = 'cancelado'
      where id = new.id and user_id = new.user_id and categoria = 'Projetos';
  else
    insert into public.agenda (id, user_id, titulo, categoria, inicio, dia_inteiro, status)
    values (new.id, new.user_id, new.title, 'Projetos', new.scheduled_at, new.all_day,
      case when new.state = 'concluida' then 'concluido'
        when new.state in ('cancelada','arquivada') then 'cancelado' else 'agendado' end)
    on conflict (id) do update set titulo = excluded.titulo, inicio = excluded.inicio,
      fim = null, dia_inteiro = excluded.dia_inteiro, status = excluded.status
    where agenda.user_id = excluded.user_id and agenda.categoria = 'Projetos';
    if not found then raise exception 'Compromisso já vinculado a outra origem'; end if;
  end if;
  return new;
end;
$$;
create trigger planner_task_to_agenda after insert or update of title, scheduled_at, all_day, state
  on public.planner_tasks for each row execute function public.planner_sync_task_agenda();
revoke execute on function public.planner_sync_task_agenda() from public, anon, authenticated;

create function public.planner_check_dependencies() returns trigger language plpgsql security invoker
set search_path = '' as $$
begin
  if not new.active then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  if exists (
    with recursive upstream(task) as (
      select new.prerequisite_id
      union
      select dep.prerequisite_id from public.planner_dependencies dep join upstream u on dep.task_id = u.task
        where dep.user_id = new.user_id and dep.active and dep.project_id = new.project_id
    ) select 1 from upstream where task = new.task_id
  ) then raise exception 'Ciclo nas dependências' using errcode = '23514'; end if;
  if exists (select 1 from public.planner_tasks where user_id = new.user_id and id = new.task_id and state = 'concluida')
    and not exists (select 1 from public.planner_tasks where user_id = new.user_id and id = new.prerequisite_id and state = 'concluida')
    then raise exception 'Dependência não concluída' using errcode = '23514'; end if;
  return new;
end;
$$;
create trigger planner_guard_dependencies before insert or update on public.planner_dependencies
  for each row execute function public.planner_check_dependencies();
revoke execute on function public.planner_check_dependencies() from public, anon, authenticated;

create function public.planner_check_task_state() returns trigger language plpgsql security invoker
set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  if new.state = 'concluida' and exists (
    select 1 from public.planner_dependencies dep join public.planner_tasks prereq
      on prereq.user_id = dep.user_id and prereq.id = dep.prerequisite_id
    where dep.active and dep.user_id = new.user_id and dep.task_id = new.id and prereq.state <> 'concluida'
  ) then raise exception 'Dependência não concluída' using errcode = '23514'; end if;
  if old.state = 'concluida' and new.state <> 'concluida' and exists (
    select 1 from public.planner_dependencies dep join public.planner_tasks dependent
      on dependent.user_id = dep.user_id and dependent.id = dep.task_id
    where dep.active and dep.user_id = new.user_id and dep.prerequisite_id = new.id and dependent.state = 'concluida'
  ) then raise exception 'Reabra a tarefa dependente primeiro' using errcode = '23514'; end if;
  return new;
end;
$$;
create trigger planner_guard_task_state before update of state on public.planner_tasks
  for each row execute function public.planner_check_task_state();
revoke execute on function public.planner_check_task_state() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos-privados','documentos-privados',false,10485760,array['image/png','image/jpeg','application/pdf']);

create policy documento_privado_leitura on storage.objects for select to authenticated using (
  bucket_id = 'documentos-privados' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (
    select 1 from public.planner_records
    where kind = 'documentos' and user_id = (select auth.uid()) and id::text = (storage.foldername(name))[2]
  )
);
create policy documento_privado_insercao on storage.objects for insert to authenticated with check (
  bucket_id = 'documentos-privados' and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|pdf)$' and exists (
    select 1 from public.planner_records
    where kind = 'documentos' and user_id = (select auth.uid()) and id::text = (storage.foldername(name))[2] and archived_at is null
  )
);
