-- Staging-only manual verification for Phase 14. Run as service_role in a disposable DB.
-- Replace the UUID below with an existing test merchant_api_keys.id.
begin;
do $$
declare k uuid; a boolean; i integer;
begin
  select id into k from public.merchant_api_keys where active limit 1;
  if k is null then raise notice 'SKIP: create a test API key before running quota checks'; return; end if;
  for i in 1..60 loop
    select public.consume_merchant_api_quota(k,60) into a;
    if not a then raise exception 'quota rejected request % before limit', i; end if;
  end loop;
  select public.consume_merchant_api_quota(k,60) into a;
  if a then raise exception 'quota accepted request above limit'; end if;
end $$;
rollback;
