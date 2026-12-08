-- Run only against a disposable/staging Supabase database after migration 016.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='topup_methods' and column_name='provider_id') then
    raise exception 'topup_methods.provider_id missing';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='topup_methods' and column_name='payment_config') then
    raise exception 'topup_methods.payment_config missing';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='topups' and column_name='provider_ref') then
    raise exception 'topups.provider_ref missing';
  end if;
  if to_regprocedure('public.submit_automatic_topup(uuid,integer,numeric,text,text,text)') is null then
    raise exception 'submit_automatic_topup missing';
  end if;
  if to_regprocedure('public.complete_automatic_topup(integer,text,text,numeric,text)') is null then
    raise exception 'complete_automatic_topup missing';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='topup_methods' and policyname='topup_methods_manage_permission') then
    raise exception 'topup_methods permission policy missing';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='providers' and policyname='providers_select_for_products') then
    raise exception 'products provider read policy missing';
  end if;
end $$;
