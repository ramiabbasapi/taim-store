-- Run only against a disposable/staging Supabase database after migration 020.
do $$
declare
  fn text;
  normalized text;
  policy_expr text;
begin
  select pg_get_functiondef('public.refund_order(bigint,text)'::regprocedure) into fn;
  if position('PROVIDER_RESULT_UNCONFIRMED' in fn)=0
     or position('ORDER_NOT_REFUNDABLE' in fn)=0
     or position('q.status=''failed''' in replace(lower(fn),' ',''))=0
     or position('for update' in lower(fn))=0
     or position('refund:' in fn)=0 then
    raise exception 'FAIL: provider orders must not be refunded before a definitive failure; duplicate protection must remain';
  end if;

  select pg_get_functiondef('public.normalize_order_delivery_type()'::regprocedure) into fn;
  if position('PROVIDER_UNAVAILABLE' in fn)=0 or position('new.status:=''queued''' in replace(lower(fn),' ',''))=0 then
    raise exception 'FAIL: API orders must require an active provider and be queued before insertion';
  end if;

  select pg_get_functiondef('public.fulfill_stock_code_order()'::regprocedure) into fn;
  if position('for update skip locked' in lower(fn))=0
     or position('out_of_stock' in lower(fn))=0
     or position('max_stock_order_qty' in lower(fn))=0
     or position('status=''sold''' in replace(lower(fn),' ',''))=0
     or position('status=''completed''' in replace(lower(fn),' ',''))=0 then
    raise exception 'FAIL: stock-code fulfillment must reserve exact inventory atomically and complete the order';
  end if;

  select pg_get_functiondef('public.admin_requeue_provider_job(bigint,text)'::regprocedure) into fn;
  normalized := regexp_replace(lower(fn), '\s+', '', 'g');
  if position('target_statusnotin(''manual_review'',''failed'')' in normalized)=0
     or position('target_statusnotin(''manual_review'',''failed'')' in normalized)
        > position('frompublic.orderswhereid=target_orderforupdate' in normalized)
     or position('frompublic.orderswhereid=target_orderforupdate' in normalized)=0
     or position('frompublic.provider_queuewhereid=p_queue_idforupdate' in normalized)=0
     or position('frompublic.orderswhereid=target_orderforupdate' in normalized)
        > position('frompublic.provider_queuewhereid=p_queue_idforupdate' in normalized) then
    raise exception 'FAIL: provider requeue must lock the order before the queue to serialize with refunds';
  end if;

  select qual into policy_expr from pg_policies
  where schemaname='public' and tablename='digital_codes'
    and policyname='digital_codes_customer_delivered_read';
  normalized := regexp_replace(lower(coalesce(policy_expr,'')), '\s+', '', 'g');
  if policy_expr is null or position('auth.uid()' in policy_expr)=0
     or position('sold' in policy_expr)=0
     or position('o.user_id=auth.uid()' in normalized)=0 then
    raise exception 'FAIL: customers may only read codes delivered through their own orders';
  end if;
  if has_table_privilege('anon','public.digital_codes','SELECT')
     or not has_table_privilege('authenticated','public.digital_codes','SELECT') then
    raise exception 'FAIL: digital-code table access grants are not constrained as expected';
  end if;

  select pg_get_functiondef('public.admin_stock_code_inventory()'::regprocedure) into fn;
  if position('products.manage' in fn)=0
     or has_function_privilege('anon','public.admin_stock_code_inventory()','EXECUTE') then
    raise exception 'FAIL: stock inventory counts must be permission-gated and unavailable to anonymous users';
  end if;
  if has_function_privilege('anon','public.admin_requeue_provider_job(bigint,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.admin_requeue_provider_job(bigint,text)','EXECUTE') then
    raise exception 'FAIL: provider requeue RPC grants are not constrained as expected';
  end if;
  raise notice 'PASS: provider refund guard, API queue normalization, stock-code fulfillment, owner-only code reads, and admin inventory authorization are defined';
end $$;
