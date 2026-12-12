-- Validação somente em PostgreSQL descartável. A configuração da implantação continua separada.
create table public.account_experience (
  user_id uuid primary key default auth.uid() references auth.users(id),
  nickname text not null default '' check (length(nickname) <= 60),
  assistant_name text not null check (length(btrim(assistant_name)) between 1 and 60),
  palette text not null default 'neutra' check (palette in ('neutra','rose','oceano','bosque')),
  theme text not null default 'automatico' check (theme in ('automatico','claro','escuro')),
  communication text not null default 'direto' check (communication in ('direto','acolhedor','detalhado')),
  proactivity text not null default 'desligada' check (proactivity in ('desligada','discreta','ativa')),
  modules text[] not null default '{}' check (cardinality(modules) <= 100),
  labels jsonb not null default '{}' check (jsonb_typeof(labels) = 'object' and octet_length(labels::text) <= 12000),
  suggested_area text not null default '' check (length(suggested_area) <= 2000)
);
create table public.custom_areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(btrim(name)) between 1 and 80),
  unique (user_id, id)
);
create unique index custom_area_unique_name on public.custom_areas (user_id, lower(btrim(name)));
create table public.custom_area_fields (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  area_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 60),
  type text not null check (type in ('text','number','date')),
  foreign key (user_id, area_id) references public.custom_areas(user_id, id)
);
create table public.custom_area_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  area_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 150),
  kind text not null check (kind in ('registro','tarefa','meta','lembrete')),
  category text not null default '',
  due_date date,
  target numeric check (target > 0),
  progress numeric check (progress >= 0),
  completed boolean not null default false,
  fields jsonb not null default '{}' check (jsonb_typeof(fields) = 'object' and octet_length(fields::text) <= 20000),
  foreign key (user_id, area_id) references public.custom_areas(user_id, id),
  check (kind <> 'lembrete' or due_date is not null),
  check (kind <> 'meta' or target is not null)
);
alter table public.account_experience enable row level security;
alter table public.custom_areas enable row level security;
alter table public.custom_area_fields enable row level security;
alter table public.custom_area_items enable row level security;
create policy account_experience_self on public.account_experience for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy custom_areas_self on public.custom_areas for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy custom_area_fields_self on public.custom_area_fields for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy custom_area_items_self on public.custom_area_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.account_experience, public.custom_areas, public.custom_area_fields, public.custom_area_items from public, anon, authenticated;
grant select, insert on public.account_experience, public.custom_areas, public.custom_area_fields, public.custom_area_items to authenticated;
grant update (nickname, assistant_name, palette, theme, communication, proactivity, modules, labels, suggested_area) on public.account_experience to authenticated;
grant update (name) on public.custom_areas to authenticated;
grant update (name) on public.custom_area_fields to authenticated;
grant update (title, kind, category, due_date, target, progress, completed, fields) on public.custom_area_items to authenticated;

alter table public.planner_records drop constraint planner_records_kind_check;
alter table public.planner_records add constraint planner_records_kind_check check (kind in (
  'checklists','checklistItems','checklistMarks','goals','progress','projects','courses','subjects','topics',
  'sessions','books','quotes','readingGoals','contacts','cartoes','faturas','movimentacoes','obrigacoes',
  'contas','reservas','familia','treinos','exercicios','medidas','hidratacao','cuidados','produtos',
  'ambientes','tarefasdomesticas','documentos','atendimentos','tratamentos','sintomas','diario','espiritual',
  'social','destinos','roteiros','desejos','rituais','reminders','reminderMarks','auroraHistory','dependentes','personalInbox'
));
alter table public.planner_records add column child_id uuid, add column child_kind text generated always as ('dependentes'::text) stored;
alter table public.planner_records add constraint planner_child_same_owner
  foreign key (user_id, child_id, child_kind) references public.planner_records (user_id, id, kind);
alter table public.planner_records add constraint planner_child_family_only check (child_id is null or kind = 'familia');
grant update (child_id) on public.planner_records to authenticated;
