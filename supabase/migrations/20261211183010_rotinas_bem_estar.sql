-- Extensão aditiva das coleções privadas. Sem aplicação ao projeto hospedado.
alter table public.planner_records drop constraint planner_records_kind_check;
alter table public.planner_records add constraint planner_records_kind_check check (kind in (
  'checklists','checklistItems','checklistMarks','goals','progress','projects','courses','subjects','topics',
  'sessions','books','quotes','readingGoals','contacts','cartoes','faturas','movimentacoes','obrigacoes',
  'contas','reservas','familia','treinos','exercicios','medidas','hidratacao','cuidados','produtos',
  'ambientes','tarefasdomesticas','documentos','atendimentos','tratamentos','sintomas','diario','espiritual',
  'social','destinos','roteiros','desejos','rituais','reminders','reminderMarks','auroraHistory'
));
alter table public.planner_records add constraint planner_rotinas_chaves_presentes check (
  (kind <> 'rituais' or coalesce(payload->>'date','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') and
  (kind <> 'reminderMarks' or (
    coalesce(payload->>'reminder','') ~ '^[a-f0-9-]{36}$' and
    coalesce(payload->>'date','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  ))
);
create unique index planner_ritual_por_data on public.planner_records (user_id, (payload->>'date'))
  where kind = 'rituais';
create unique index planner_marcacao_de_lembrete on public.planner_records
  (user_id, (payload->>'reminder'), (payload->>'date')) where kind = 'reminderMarks';
create unique index planner_lembrete_por_origem on public.planner_records (user_id, (payload->>'source'))
  where kind = 'reminders' and coalesce(payload->>'source','') <> '';

create unique index planner_previsao_por_desejo on public.planner_records (user_id, (payload->>'origin'))
  where kind = 'movimentacoes' and payload->>'originKind' = 'wish';

-- Fila para um futuro entregador autorizado. Sem worker ativo e sem conteúdo sensível no payload.
create table public.planner_notification_deliveries (
  user_id uuid not null default auth.uid(),
  reminder_id uuid not null,
  reminder_kind text generated always as ('reminders'::text) stored,
  occurs_at timestamptz not null,
  channel text not null check (channel in ('in_app','calendar','push')),
  state text not null default 'pendente' check (state in ('pendente','enviado','cancelado','erro')),
  created_at timestamptz not null default now(),
  primary key (user_id, reminder_id, occurs_at, channel),
  foreign key (user_id, reminder_id, reminder_kind) references public.planner_records (user_id, id, kind)
);
alter table public.planner_notification_deliveries enable row level security;
create policy entregas_do_proprietario on public.planner_notification_deliveries for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.planner_notification_deliveries from public, anon, authenticated;
grant select on public.planner_notification_deliveries to authenticated;
