create or replace function public.mvo_commit_workspace(owner_id uuid, expected_revision bigint, operation_id uuid, new_records jsonb)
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
        'customEntries','personalInbox','agendaRules','careerRecords','studyAssessments','studyPlanning','atendimentos','tratamentos','utilizacoes','sintomas','intestino','refeicoes','diario','espiritual','social','destinos',
        'roteiros','desejos','cartoes','faturas','movimentacoes','obrigacoes','contas','reservas','saldos','orcamentos','transferencias','ajustescontas','extratos','dependentes','familia',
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

