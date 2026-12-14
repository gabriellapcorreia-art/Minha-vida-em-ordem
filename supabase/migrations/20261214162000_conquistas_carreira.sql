alter table public.conquistas
  drop constraint conquistas_vinculo_completo,
  add constraint conquistas_vinculo_completo check (
    (vinculo_tipo is null and vinculo_id is null) or
    (vinculo_tipo is not null and vinculo_id is not null and vinculo_tipo in
      ('goals', 'projects', 'topics', 'books', 'careerRecords'))
  );
