-- TAIM STORE clean schema contract checks. Read-only.
DO $$
DECLARE
  v_bad integer;
BEGIN
  IF (SELECT count(*) FROM pg_tables WHERE schemaname='public') <> 47 THEN
    RAISE EXCEPTION 'Unexpected public table count; expected 47';
  END IF;
  SELECT count(*) INTO v_bad
  FROM pg_tables t
  JOIN pg_class c ON c.relname=t.tablename
  JOIN pg_namespace n ON n.oid=c.relnamespace AND n.nspname='public'
  WHERE t.schemaname='public' AND NOT c.relrowsecurity;
  IF v_bad<>0 THEN RAISE EXCEPTION 'RLS is disabled on % public tables',v_bad; END IF;
  IF EXISTS (
    SELECT 1 FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id
    WHERE p.id IS NULL
  ) THEN RAISE EXCEPTION 'An Auth user has no application profile'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.supported_currencies WHERE code='USD' AND enabled AND is_default
  ) THEN RAISE EXCEPTION 'USD default currency is missing'; END IF;
  IF NOT has_function_privilege('authenticated','public.place_order_v4(integer,bigint,text,integer,text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated checkout RPC grant is missing'; END IF;
  IF has_function_privilege('anon','public.place_order_v4(integer,bigint,text,integer,text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous role can execute checkout RPC'; END IF;
  IF NOT has_function_privilege('service_role','public.submit_automatic_topup(uuid,integer,numeric,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Service-role automatic topup grant is missing'; END IF;
  IF has_function_privilege('authenticated','public.submit_automatic_topup(uuid,integer,numeric,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role can execute service-only topup RPC'; END IF;
  IF NOT has_function_privilege('service_role','public.complete_automatic_topup(integer,text,text,numeric,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Service-role webhook settlement grant is missing'; END IF;
  IF has_function_privilege('authenticated','public.complete_automatic_topup(integer,text,text,numeric,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role can execute service-only settlement RPC'; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='product-images') OR
     NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='deposit-proofs') OR
     NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='receipts') THEN
    RAISE EXCEPTION 'Required Storage buckets are missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='provider_products_sync_aliases' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Provider catalog compatibility trigger is missing'; END IF;
END
$$;
