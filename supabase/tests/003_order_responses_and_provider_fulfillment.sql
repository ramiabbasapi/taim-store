-- Read-only contract checks for provider fulfillment and customer order responses.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='customer_message') THEN
    RAISE EXCEPTION 'orders.customer_message is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='response_mode') OR
     NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='success_message_ar') OR
     NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='failure_message_ar') THEN
    RAISE EXCEPTION 'Product response templates are missing';
  END IF;
  IF position('API_PROVIDER_MAPPING_REQUIRED' in pg_get_functiondef('public.create_checkout_intent(bigint,bigint,bigint,text,integer,text,text,jsonb)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'API checkout mapping validation is missing';
  END IF;
  IF position('v_product.provider_id' in pg_get_functiondef('public.create_checkout_intent(bigint,bigint,bigint,text,integer,text,text,jsonb)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Provider id is not persisted on API orders';
  END IF;
  IF position('PROVIDER_QUANTITY_NOT_ALLOWED' in pg_get_functiondef('public.create_checkout_intent(bigint,bigint,bigint,text,integer,text,text,jsonb)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Alzaeem discrete quantity validation is missing';
  END IF;
  IF position('p_final_failure' in pg_get_functiondef('public.fail_provider_job(bigint,uuid,text,boolean,integer,boolean)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Definitive provider failure classification is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='orders_notify_customer_result' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Order result notification trigger is missing';
  END IF;
  IF NOT has_function_privilege('authenticated','public.admin_review_order(bigint,text,text,text)','EXECUTE') OR
     has_function_privilege('anon','public.admin_review_order(bigint,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Order review RPC grants are incorrect';
  END IF;
  IF NOT has_function_privilege('authenticated','public.admin_send_order_message(bigint,text)','EXECUTE') OR
     has_function_privilege('anon','public.admin_send_order_message(bigint,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Order message RPC grants are incorrect';
  END IF;
END
$$;
