-- Objetos recuperados antes da mesclagem só podem usar uma reserva individual temporária.
drop policy acervo_copia_privada_leitura on storage.objects;
drop policy acervo_copia_privada_insercao on storage.objects;

create table public.mvo_attachment_restore_slots (
  user_id uuid not null references auth.users(id) on delete cascade,
  path text not null,
  expires_at timestamptz not null,
  primary key (user_id,path),
  check (path ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|pdf)$'
    and split_part(path,'/',1) = user_id::text)
);
alter table public.mvo_attachment_restore_slots enable row level security;
revoke all on public.mvo_attachment_restore_slots from public, anon, authenticated;
grant select on public.mvo_attachment_restore_slots to authenticated;
create policy mvo_restore_slot_self on public.mvo_attachment_restore_slots for select to authenticated
  using (user_id = (select auth.uid()));

create function public.mvo_reserve_attachment_restore(object_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare holder uuid := (select auth.uid());
begin
  if holder is null or object_path is null or split_part(object_path,'/',1) <> holder::text or
      object_path !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|pdf)$' then
    raise exception 'Caminho de restauração inválido' using errcode = '42501';
  end if;
  delete from public.mvo_attachment_restore_slots where user_id = holder and expires_at <= now();
  insert into public.mvo_attachment_restore_slots(user_id,path,expires_at)
    values(holder,object_path,now() + interval '20 minutes')
    on conflict (user_id,path) do update set expires_at = excluded.expires_at;
end;
$$;
revoke execute on function public.mvo_reserve_attachment_restore(text) from public, anon;
grant execute on function public.mvo_reserve_attachment_restore(text) to authenticated;

create policy acervo_copia_reservada_leitura on storage.objects for select to authenticated using (
  bucket_id = 'documentos-privados' and exists (
    select 1 from public.mvo_attachment_restore_slots reservation
    where reservation.user_id = (select auth.uid()) and reservation.path = name and reservation.expires_at > now()
  )
);
create policy acervo_copia_reservada_insercao on storage.objects for insert to authenticated with check (
  bucket_id = 'documentos-privados' and exists (
    select 1 from public.mvo_attachment_restore_slots reservation
    where reservation.user_id = (select auth.uid()) and reservation.path = name and reservation.expires_at > now()
  )
);
