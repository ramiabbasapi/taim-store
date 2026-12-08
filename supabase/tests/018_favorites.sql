-- Run only against a disposable/staging Supabase database after migration 018.
do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema='public' and table_name='favorites') then
    raise exception 'favorites table missing';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='favorites' and c.relrowsecurity) then
    raise exception 'RLS is not enabled on public.favorites';
  end if;
  if (select count(*) from pg_policies where schemaname='public' and tablename='favorites') < 3 then
    raise exception 'favorites policies missing';
  end if;
  if has_table_privilege('anon','public.favorites','select') then
    raise exception 'anon must not read favorites';
  end if;
end $$;
