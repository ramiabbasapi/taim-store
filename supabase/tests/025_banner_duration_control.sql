begin;
do $$
begin
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='banners' and column_name='duration_seconds') then
    raise exception 'Missing banners.duration_seconds';
  end if;
  if exists(select 1 from public.banners where duration_seconds not between 2 and 30) then
    raise exception 'Invalid banner duration exists';
  end if;
end $$;
rollback;
