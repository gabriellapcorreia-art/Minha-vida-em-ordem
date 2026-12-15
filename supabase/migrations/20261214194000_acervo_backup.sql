-- A cópia pode carregar um objeto antes de mesclar o documento correspondente.
-- O namespace permanece privado e permite apenas inserção, sem substituição.
create policy acervo_copia_privada_leitura on storage.objects for select to authenticated using (
  bucket_id = 'documentos-privados'
  and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|pdf)$'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy acervo_copia_privada_insercao on storage.objects for insert to authenticated with check (
  bucket_id = 'documentos-privados'
  and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|pdf)$'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
