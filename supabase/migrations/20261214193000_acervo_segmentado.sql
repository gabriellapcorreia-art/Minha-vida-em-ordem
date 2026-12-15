create policy acervo_workspace_leitura on storage.objects for select to authenticated using (
  bucket_id = 'documentos-privados'
  and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|pdf)$'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.mvo_workspaces w, lateral jsonb_array_elements(coalesce(w.records->'documentos','[]')) d
    where w.user_id = (select auth.uid()) and d->>'id' = (storage.foldername(name))[2]
  )
);
create policy acervo_workspace_insercao on storage.objects for insert to authenticated with check (
  bucket_id = 'documentos-privados'
  and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|pdf)$'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.mvo_workspaces w, lateral jsonb_array_elements(coalesce(w.records->'documentos','[]')) d
    where w.user_id = (select auth.uid()) and d->>'id' = (storage.foldername(name))[2]
      and coalesce(d->'archived','false'::jsonb) = 'false'::jsonb
  )
);
