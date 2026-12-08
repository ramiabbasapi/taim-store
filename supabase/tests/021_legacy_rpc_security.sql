-- Run only on a disposable/staging Supabase database after migration 021.
-- Requires one active is_admin profile and two ordinary, non-frozen profiles.
-- All fixture changes are rolled back.
begin;

do $$
declare
  signature text;
  function_oid oid;
  public_execute boolean;
  admin_user uuid;
  customer_user uuid;
  other_customer uuid;
  category_id int;
  test_product_id int;
  api_product_id int;
  manual_order_id bigint;
  api_order_id bigint;
  failed_api_no_queue_order_id bigint;
  failed_api_order_id bigint;
  worker_complete_order_id bigint;
  worker_stale_order_id bigint;
  worker_failure_queue_id bigint;
  worker_complete_queue_id bigint;
  worker_stale_queue_id bigint;
  provider_id int;
  merchant_key_id uuid;
  payment_method_id int;
  customer_balance_after numeric(14,3);
begin
  if exists (select 1 from public.provider_queue) then
    raise exception 'Use an isolated staging database with an empty provider_queue and pause its worker before this test';
  end if;

  foreach signature in array array[
    'public.place_order(integer,text,integer)',
    'public.place_order_v2(integer,bigint,text,integer,text)',
    'public.submit_topup(integer,text,numeric,text)',
    'public.admin_review_topup(bigint,boolean,text)',
    'public.admin_set_order(bigint,text,text)',
    'public.admin_adjust_balance(uuid,numeric,text)',
    'public.admin_set_user(uuid,boolean,boolean)',
    'public.admin_stats()',
    'public.reserve_digital_code(integer,bigint,bigint)'
  ] loop
    function_oid := to_regprocedure(signature)::oid;
    if function_oid is null then
      raise exception 'Missing expected retired RPC: %', signature;
    end if;
    if has_function_privilege('anon', function_oid, 'EXECUTE')
       or has_function_privilege('authenticated', function_oid, 'EXECUTE')
       or has_function_privilege('service_role', function_oid, 'EXECUTE') then
      raise exception 'Retired RPC remains executable by an API role: %', signature;
    end if;
    select exists (
      select 1
      from pg_proc p
      cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid = function_oid
        and a.grantee = 0
        and a.privilege_type = 'EXECUTE'
    ) into public_execute;
    if public_execute then
      raise exception 'PUBLIC retains EXECUTE on retired RPC: %', signature;
    end if;
  end loop;

  if has_function_privilege('anon', 'public.refresh_customer_vip(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.refresh_customer_vip(uuid)', 'EXECUTE')
     or has_function_privilege('service_role', 'public.refresh_customer_vip(uuid)', 'EXECUTE') then
    raise exception 'An API/service role can directly execute refresh_customer_vip';
  end if;

  foreach signature in array array[
    'public.is_admin()',
    'public.has_permission(text)'
  ] loop
    if not has_function_privilege('anon', signature, 'EXECUTE')
       or not has_function_privilege('authenticated', signature, 'EXECUTE') then
      raise exception 'RLS authorization helper grants are missing: %', signature;
    end if;
  end loop;

  foreach signature in array array[
    'public.place_order_v3(integer,bigint,text,integer,text,text)',
    'public.quote_product_price(integer,text)',
    'public.admin_set_currency(text,boolean,boolean)',
    'public.admin_set_exchange_rate(numeric,text)',
    'public.admin_save_vip_level(smallint,numeric,numeric,boolean)',
    'public.submit_topup_v2(integer,text,numeric,text,text,text)',
    'public.admin_review_topup_v2(bigint,boolean,text)',
    'public.admin_set_customer_vip(uuid,smallint,boolean,text)',
    'public.admin_clear_customer_vip_override(uuid)',
    'public.create_support_ticket(text,text,text,bigint)',
    'public.reply_support_ticket(bigint,text,boolean)',
    'public.admin_update_ticket(bigint,text,text,uuid)',
    'public.mark_notification_read(bigint)',
    'public.admin_set_user_state(uuid,boolean,boolean,text)',
    'public.admin_assign_role(uuid,text,boolean)',
    'public.refund_order(bigint,text)',
    'public.request_withdrawal(numeric,text,text)',
    'public.admin_review_withdrawal(bigint,text,text)',
    'public.admin_complete_manual_order(bigint,text)',
    'public.admin_list_provider_jobs(text,integer)',
    'public.admin_requeue_provider_job(bigint,text)',
    'public.admin_stock_code_inventory()',
    'public.admin_log_provider_action(text,jsonb)'
  ] loop
    if not has_function_privilege('authenticated', signature, 'EXECUTE')
       or has_function_privilege('anon', signature, 'EXECUTE') then
      raise exception 'Current authenticated application RPC grants are incorrect: %', signature;
    end if;
  end loop;

  foreach signature in array array[
    'public.claim_provider_job()',
    'public.complete_provider_job(bigint,uuid,text)',
    'public.fail_provider_job(bigint,uuid,text,boolean,boolean,integer)',
    'public.review_stale_provider_jobs(integer)',
    'public.consume_merchant_api_quota(uuid,integer)',
    'public.submit_automatic_topup(uuid,integer,numeric,text,text,text)',
    'public.complete_automatic_topup(integer,text,text,numeric,text)'
  ] loop
    if not has_function_privilege('service_role', signature, 'EXECUTE')
       or has_function_privilege('anon', signature, 'EXECUTE')
       or has_function_privilege('authenticated', signature, 'EXECUTE') then
      raise exception 'Service-role-only RPC grant is incorrect: %', signature;
    end if;
  end loop;

  if has_function_privilege('anon', 'public.log_admin(text,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.log_admin(text,jsonb)', 'EXECUTE')
     or has_function_privilege('service_role', 'public.log_admin(text,jsonb)', 'EXECUTE') then
    raise exception 'Generic audit logger must not be directly executable';
  end if;
  if exists (
    select 1
    from pg_proc p
    where p.oid = 'public.log_admin(text,jsonb)'::regprocedure
      and exists (
        select 1
        from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      )
  ) then
    raise exception 'PUBLIC retains EXECUTE on the generic audit logger';
  end if;
  if exists (
    select 1
    from pg_proc p
    where p.oid = 'public.refresh_customer_vip(uuid)'::regprocedure
      and exists (
        select 1
        from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      )
  ) then
    raise exception 'PUBLIC retains EXECUTE on refresh_customer_vip';
  end if;
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
      and (
        has_function_privilege('anon', p.oid, 'EXECUTE')
        or has_function_privilege('authenticated', p.oid, 'EXECUTE')
        or has_function_privilege('service_role', p.oid, 'EXECUTE')
      )
  ) then
    raise exception 'An API/service role can directly execute a trigger function';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and not exists (
        select 1 from pg_options_to_table(p.proconfig) o
        where o.option_name = 'search_path'
          and regexp_replace(o.option_value, '\s', '', 'g') = 'pg_catalog,pg_temp'
      )
  ) then
    raise exception 'A SECURITY DEFINER function has a missing or unsafe search_path';
  end if;

  select id into admin_user
  from public.profiles
  where is_admin and not banned and not coalesce(frozen, false)
  order by id
  limit 1;
  select p.id into customer_user
  from public.profiles p
  where not p.is_admin and not p.banned and not coalesce(p.frozen, false)
    and p.balance >= 10 and coalesce(p.vip_level, 1) = 1
    and not exists (
      select 1
      from public.user_roles ur
      join public.role_permissions rp on rp.role_code = ur.role_code
      where ur.user_id = p.id
        and rp.permission_code in (
          'orders.manage','orders.refund','payments.review',
          'providers.manage','products.manage'
        )
    )
  order by p.id
  limit 1;
  select p.id into other_customer
  from public.profiles p
  where p.id <> customer_user
    and not p.is_admin and not p.banned and not coalesce(p.frozen, false)
    and not exists (
      select 1
      from public.user_roles ur
      join public.role_permissions rp on rp.role_code = ur.role_code
      where ur.user_id = p.id
        and rp.permission_code in (
          'orders.manage','orders.refund','payments.review',
          'providers.manage','products.manage'
        )
    )
  order by p.id
  limit 1;
  if admin_user is null or customer_user is null or other_customer is null then
    raise exception 'Create one active is_admin profile and two active ordinary profiles; the checkout/refund fixture needs one ordinary VIP-1 profile with at least USD 10';
  end if;

  perform set_config('taim021.admin_id', admin_user::text, true);
  perform set_config('taim021.customer_id', customer_user::text, true);
  perform set_config('taim021.other_customer_id', other_customer::text, true);
  insert into public.providers(name, code, active)
  values (
    'RPC-021 provider audit test',
    'rpc021_' || substr(md5(gen_random_uuid()::text), 1, 12),
    true
  )
  returning id into provider_id;
  perform set_config('taim021.provider_id', provider_id::text, true);
  perform set_config('taim021.provider_code', (select code from public.providers where id = provider_id), true);

  insert into public.categories(title, name)
  values ('RPC-021 test category', 'RPC-021 test category')
  returning id into category_id;
  insert into public.products(
    category_id, name, unit, unit_price, min_qty, max_qty,
    target_label, target_regex, delivery_type, fulfillment, active
  ) values (
    category_id, 'RPC-021 stock test product', 'unit', 1, 1, 1,
    'test', '^test$', 'stock_codes', 'manual', true
  ) returning id into test_product_id;
  perform set_config('taim021.test_product_id', test_product_id::text, true);
  insert into public.products(
    category_id, name, unit, unit_price, min_qty, max_qty,
    target_label, target_regex, delivery_type, fulfillment, provider_id, active
  ) values (
    category_id, 'RPC-021 API worker test product', 'unit', 10, 1, 1,
    'test', '^test$', 'api', 'api', provider_id, true
  ) returning id into api_product_id;
  perform set_config('taim021.api_product_id', api_product_id::text, true);
  insert into public.digital_codes(product_id, code_value)
  values (test_product_id, 'RPC021-TEST-CODE');
  insert into public.vip_product_exclusions(level, product_id)
  values (1, test_product_id);

  insert into public.orders(user_id, product_name, target, qty, price, status, delivery_type)
  values (customer_user, 'RPC-021 manual order', 'manual', 1, 1, 'processing', 'manual')
  returning id into manual_order_id;
  insert into public.orders(user_id, product_name, target, qty, price, status, delivery_type)
  values (customer_user, 'RPC-021 API order', 'api', 1, 1, 'processing', 'api')
  returning id into api_order_id;
  insert into public.orders(user_id, product_name, target, qty, price, status, delivery_type)
  values (customer_user, 'RPC-021 API order without queue', 'no-queue', 1, 1, 'failed', 'api')
  returning id into failed_api_no_queue_order_id;

  insert into public.orders(
    user_id, product_id, product_name, target, qty, price, status, delivery_type
  ) values (
    customer_user, api_product_id, 'RPC-021 provider failure order', 'test', 1, 7, 'processing', 'api'
  ) returning id into failed_api_order_id;
  update public.profiles
  set balance = balance - 7
  where id = customer_user and balance >= 7
  returning balance into customer_balance_after;
  if not found then raise exception 'Insufficient fixture balance for the provider-refund debit'; end if;
  insert into public.ledger(
    user_id, kind, amount, balance_after, reference_type, reference_id, note, idempotency_key
  ) values (
    customer_user, 'order', -7, customer_balance_after, 'order', failed_api_order_id::text,
    'RPC-021 fixture provider order debit', 'order:' || failed_api_order_id::text
  );
  select id into worker_failure_queue_id
  from public.provider_queue where order_id = failed_api_order_id;

  insert into public.orders(
    user_id, product_id, product_name, target, qty, price, status, delivery_type
  ) values (
    customer_user, api_product_id, 'RPC-021 provider completion order', 'test', 1, 5, 'processing', 'api'
  ) returning id into worker_complete_order_id;
  select id into worker_complete_queue_id
  from public.provider_queue where order_id = worker_complete_order_id;

  insert into public.orders(
    user_id, product_id, product_name, target, qty, price, status, delivery_type
  ) values (
    customer_user, api_product_id, 'RPC-021 stale provider order', 'test', 1, 6, 'processing', 'api'
  ) returning id into worker_stale_order_id;
  select id into worker_stale_queue_id
  from public.provider_queue where order_id = worker_stale_order_id;

  insert into public.merchant_api_keys(user_id, label, key_prefix, secret_hash)
  values (
    customer_user,
    'RPC-021 quota test',
    'taim_' || substr(md5(gen_random_uuid()::text), 1, 12),
    md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text)
  ) returning id into merchant_key_id;
  insert into public.topup_methods(
    name, head, currency, min_amount, account_info, active, payment_mode, provider_id
  ) values (
    'RPC-021 automatic payment test', 'RPC-021', 'USD', 1, 'Test-only payment details',
    true, 'automatic', provider_id
  ) returning id into payment_method_id;

  perform set_config('taim021.manual_order_id', manual_order_id::text, true);
  perform set_config('taim021.api_order_id', api_order_id::text, true);
  perform set_config('taim021.failed_api_no_queue_order_id', failed_api_no_queue_order_id::text, true);
  perform set_config('taim021.failed_api_order_id', failed_api_order_id::text, true);
  perform set_config('taim021.worker_failure_queue_id', worker_failure_queue_id::text, true);
  perform set_config('taim021.worker_complete_order_id', worker_complete_order_id::text, true);
  perform set_config('taim021.worker_complete_queue_id', worker_complete_queue_id::text, true);
  perform set_config('taim021.worker_stale_order_id', worker_stale_order_id::text, true);
  perform set_config('taim021.worker_stale_queue_id', worker_stale_queue_id::text, true);
  perform set_config('taim021.merchant_key_id', merchant_key_id::text, true);
  perform set_config('taim021.payment_method_id', payment_method_id::text, true);
end
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('taim021.customer_id'), true);
select set_config('request.jwt.claim.role', 'authenticated', true);
do $$
declare
  first_order_id bigint;
  replay_order_id bigint;
  balance_before numeric(14,3);
  balance_after numeric(14,3);
  charged_amount numeric(14,3);
  visible_count bigint;
begin
  select balance into balance_before
  from public.profiles where id = auth.uid();
  first_order_id := public.place_order_v3(
    current_setting('taim021.test_product_id')::integer,
    null,
    'test',
    1,
    'rpc021-stock-idem-1',
    'USD'
  );
  select price into charged_amount
  from public.orders where id = first_order_id and user_id = auth.uid();
  select balance into balance_after
  from public.profiles where id = auth.uid();
  if charged_amount is null or balance_after <> balance_before - charged_amount
     or not exists (
       select 1 from public.orders where id = first_order_id and status = 'completed'
     )
     or not exists (
       select 1 from public.digital_codes
       where product_id = current_setting('taim021.test_product_id')::integer
         and order_id = first_order_id and status = 'sold'
     ) then
    raise exception 'Checkout did not atomically debit the wallet and deliver the stock code';
  end if;
  perform set_config('taim021.stock_order_id', first_order_id::text, true);

  replay_order_id := public.place_order_v3(
    current_setting('taim021.test_product_id')::integer,
    null,
    'test',
    1,
    'rpc021-stock-idem-1',
    'USD'
  );
  if replay_order_id <> first_order_id
     or (select balance from public.profiles where id = auth.uid()) <> balance_after
     or (select count(*) from public.ledger where idempotency_key = 'order:' || first_order_id::text) <> 1 then
    raise exception 'Repeated stock checkout idempotency key caused duplicate delivery or debit';
  end if;

  begin
    perform public.place_order_v3(
      current_setting('taim021.test_product_id')::integer,
      null,
      'test',
      1,
      'rpc021-stock-idem-2',
      'USD'
    );
    raise exception 'TEST FAILED: stock code was delivered to a second order';
  exception when others then
    if sqlerrm <> 'OUT_OF_STOCK' then raise; end if;
  end;
  select balance into balance_after
  from public.profiles where id = auth.uid();
  select count(*) into visible_count
  from public.digital_codes
  where product_id = current_setting('taim021.test_product_id')::integer
    and status = 'sold';
  if balance_after <> balance_before - charged_amount
     or visible_count <> 1
     or (select count(*) from public.orders
         where user_id = auth.uid()
           and product_id = current_setting('taim021.test_product_id')::integer) <> 1
     or (select count(*) from public.ledger
         where idempotency_key = 'order:' || first_order_id::text) <> 1 then
    raise exception 'Out-of-stock retry left a duplicate order, code delivery, debit, or ledger entry';
  end if;
end
$$;
reset role;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);
do $$
declare
  call_text text;
begin
  begin
    perform public.admin_set_order(
      current_setting('taim021.api_order_id')::bigint, 'rejected', 'unauthorized test'
    );
    raise exception 'TEST FAILED: anon executed legacy admin_set_order';
  exception when insufficient_privilege then
    null;
  end;
  for call_text in
    select unnest(array[
      'select * from public.claim_provider_job()',
      'select public.complete_provider_job(-1::bigint, null::uuid, null::text)',
      'select public.fail_provider_job(-1::bigint, null::uuid, ''test'', false, false, 60)',
      'select public.review_stale_provider_jobs(60)',
      'select public.consume_merchant_api_quota(current_setting(''taim021.merchant_key_id'')::uuid, 1)',
      'select public.submit_automatic_topup(current_setting(''taim021.customer_id'')::uuid, current_setting(''taim021.payment_method_id'')::integer, 10, ''rpc021-anon-idem'', ''rpc021-anon-ref'', ''https://example.test/checkout'')',
      'select public.complete_automatic_topup(current_setting(''taim021.provider_id'')::integer, ''rpc021-anon-ref'', ''rpc021-anon-event'', 10, ''USD'')'
    ])
  loop
    begin
      execute call_text;
      raise exception 'TEST FAILED: anon executed service-only RPC: %', call_text;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
end
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('taim021.customer_id'), true);
select set_config('request.jwt.claim.role', 'authenticated', true);
do $$
declare
  visible_codes bigint;
  call_text text;
begin
  begin
    perform public.admin_set_order(
      current_setting('taim021.api_order_id')::bigint, 'rejected', 'unauthorized test'
    );
    raise exception 'TEST FAILED: ordinary user executed legacy admin_set_order';
  exception when insufficient_privilege then
    null;
  end;
  for call_text in
    select unnest(array[
      'select * from public.claim_provider_job()',
      'select public.complete_provider_job(-1::bigint, null::uuid, null::text)',
      'select public.fail_provider_job(-1::bigint, null::uuid, ''test'', false, false, 60)',
      'select public.review_stale_provider_jobs(60)',
      'select public.consume_merchant_api_quota(current_setting(''taim021.merchant_key_id'')::uuid, 1)',
      'select public.submit_automatic_topup(current_setting(''taim021.customer_id'')::uuid, current_setting(''taim021.payment_method_id'')::integer, 10, ''rpc021-auth-idem'', ''rpc021-auth-ref'', ''https://example.test/checkout'')',
      'select public.complete_automatic_topup(current_setting(''taim021.provider_id'')::integer, ''rpc021-auth-ref'', ''rpc021-auth-event'', 10, ''USD'')'
    ])
  loop
    begin
      execute call_text;
      raise exception 'TEST FAILED: authenticated executed service-only RPC: %', call_text;
    exception when insufficient_privilege then
      null;
    end;
  end loop;

  begin
    perform public.admin_review_topup_v2(-1, false, null);
    raise exception 'TEST FAILED: ordinary user performed deposit review';
  exception when others then
    if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;
  begin
    perform public.refund_order(
      current_setting('taim021.api_order_id')::bigint, 'unauthorized test'
    );
    raise exception 'TEST FAILED: ordinary user performed an order refund';
  exception when others then
    if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;
  begin
    perform public.admin_log_provider_action('provider_created', '{}'::jsonb);
    raise exception 'TEST FAILED: ordinary user wrote a provider admin audit event';
  exception when others then
    if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;

  select count(*) into visible_codes
  from public.digital_codes
  where order_id = current_setting('taim021.stock_order_id')::bigint
    and status = 'sold';
  if visible_codes <> 1 then
    raise exception 'Code owner cannot read the sold code for their own order';
  end if;
  perform set_config('request.jwt.claim.sub', current_setting('taim021.other_customer_id'), true);
  select count(*) into visible_codes
  from public.digital_codes
  where order_id = current_setting('taim021.stock_order_id')::bigint
    and status = 'sold';
  if visible_codes <> 0 then
    raise exception 'A different customer can read another customer''s sold code';
  end if;
end
$$;
reset role;

set local role service_role;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'service_role', true);
do $$
declare
  claimed_queue_id bigint;
  claimed_order_id bigint;
  current_lock_token uuid;
  result_state text;
  changed_jobs integer;
  allowed boolean;
  test_merchant_key_id uuid := current_setting('taim021.merchant_key_id')::uuid;
  test_admin_id uuid := current_setting('taim021.admin_id')::uuid;
  test_provider_id integer := current_setting('taim021.provider_id')::integer;
  test_payment_method_id integer := current_setting('taim021.payment_method_id')::integer;
  topup_id bigint;
  duplicate_topup_id bigint;
  balance_before numeric(14,3);
  credited_amount numeric(14,3);
  settlement_ref text := 'rpc021-' || replace(gen_random_uuid()::text, '-', '');
  settlement_event text := 'rpc021-' || replace(gen_random_uuid()::text, '-', '');
  idempotency_key text := 'rpc021-' || replace(gen_random_uuid()::text, '-', '');
begin
  select queue_id, order_id, lock_token
  into claimed_queue_id, claimed_order_id, current_lock_token
  from public.claim_provider_job() claimed;
  if claimed_queue_id is distinct from current_setting('taim021.worker_failure_queue_id')::bigint
     or claimed_order_id is distinct from current_setting('taim021.failed_api_order_id')::bigint
     or current_lock_token is null then
    raise exception 'Service-role claim did not claim the expected first fixture job';
  end if;
  result_state := public.fail_provider_job(
    claimed_queue_id, current_lock_token, 'RPC-021 definitive failure', false, false, 60
  );
  if result_state <> 'failed'
     or not exists (
       select 1 from public.provider_queue
       where id = claimed_queue_id and status = 'failed'
     )
     or not exists (
       select 1 from public.orders
       where id = claimed_order_id and status = 'failed'
     ) then
    raise exception 'Service-role failure operation did not fail the fixture job and order';
  end if;
  begin
    perform public.fail_provider_job(
      claimed_queue_id, current_lock_token, 'duplicate failure', false, false, 60
    );
    raise exception 'TEST FAILED: duplicate provider failure was accepted';
  exception when others then
    if sqlerrm <> 'STALE_LOCK' then raise; end if;
  end;

  select queue_id, order_id, lock_token
  into claimed_queue_id, claimed_order_id, current_lock_token
  from public.claim_provider_job() claimed;
  if claimed_queue_id is distinct from current_setting('taim021.worker_complete_queue_id')::bigint
     or claimed_order_id is distinct from current_setting('taim021.worker_complete_order_id')::bigint
     or current_lock_token is null then
    raise exception 'Service-role claim did not claim the expected completion fixture job';
  end if;
  perform public.complete_provider_job(claimed_queue_id, current_lock_token, 'RPC021-EXTERNAL-REF');
  if not exists (
    select 1 from public.provider_queue
    where id = claimed_queue_id and status = 'completed'
      and external_ref = 'RPC021-EXTERNAL-REF'
  ) or not exists (
    select 1 from public.orders
    where id = claimed_order_id and status = 'completed'
  ) then
    raise exception 'Service-role completion did not complete the fixture job and order';
  end if;
  begin
    perform public.complete_provider_job(claimed_queue_id, current_lock_token, 'duplicate');
    raise exception 'TEST FAILED: duplicate provider completion was accepted';
  exception when others then
    if sqlerrm <> 'STALE_LOCK' then raise; end if;
  end;

  select queue_id, order_id, lock_token
  into claimed_queue_id, claimed_order_id, current_lock_token
  from public.claim_provider_job() claimed;
  if claimed_queue_id is distinct from current_setting('taim021.worker_stale_queue_id')::bigint
     or claimed_order_id is distinct from current_setting('taim021.worker_stale_order_id')::bigint
     or current_lock_token is null then
    raise exception 'Service-role claim did not claim the expected stale-job fixture';
  end if;
  update public.provider_queue q
  set locked_at = now() - interval '2 hours'
  where q.id = claimed_queue_id and q.lock_token = current_lock_token;
  changed_jobs := public.review_stale_provider_jobs(60);
  if changed_jobs <> 1
     or not exists (
       select 1 from public.provider_queue
       where id = claimed_queue_id and status = 'manual_review'
     )
     or not exists (
       select 1 from public.orders
       where id = claimed_order_id and status = 'processing'
     ) then
    raise exception 'Service-role stale-job review did not route the fixture to manual review';
  end if;

  allowed := public.consume_merchant_api_quota(test_merchant_key_id, 1);
  if not allowed or public.consume_merchant_api_quota(test_merchant_key_id, 1) then
    raise exception 'Service-role merchant quota did not allow exactly one request at limit 1';
  end if;
  if not exists (
    select 1 from public.merchant_api_rate_windows
    where key_id = test_merchant_key_id
      and window_start = date_trunc('minute', now())
      and request_count = 1
  ) then
    raise exception 'Merchant quota usage was not recorded atomically';
  end if;

  select balance into balance_before from public.profiles where id = test_admin_id;
  topup_id := public.submit_automatic_topup(
    test_admin_id, test_payment_method_id, 10, idempotency_key, settlement_ref,
    'https://example.test/rpc021-checkout'
  );
  if topup_id is null or not exists (
    select 1 from public.topups t
    where t.id = topup_id and t.status = 'pending'
      and t.provider_id = test_provider_id and t.provider_ref = settlement_ref
  ) then
    raise exception 'Service-role automatic top-up submission did not create its pending fixture';
  end if;
  select credit into credited_amount from public.topups where id = topup_id;
  duplicate_topup_id := public.complete_automatic_topup(
    test_provider_id, settlement_ref, settlement_event, 10, 'USD'
  );
  if duplicate_topup_id <> topup_id then
    raise exception 'Service-role webhook settlement returned the wrong top-up';
  end if;
  if (select balance from public.profiles where id = test_admin_id) <> balance_before + credited_amount
     or not exists (
       select 1 from public.ledger
       where user_id = test_admin_id and kind = 'topup'
         and idempotency_key = 'topup:' || topup_id::text
         and balance_after = balance_before + credited_amount
     ) then
    raise exception 'Automatic top-up did not credit the wallet and ledger exactly once';
  end if;
  duplicate_topup_id := public.complete_automatic_topup(
    test_provider_id, settlement_ref, settlement_event, 10, 'USD'
  );
  if duplicate_topup_id <> topup_id
     or (select balance from public.profiles where id = test_admin_id) <> balance_before + credited_amount
     or (select count(*) from public.ledger where idempotency_key = 'topup:' || topup_id::text) <> 1 then
    raise exception 'Duplicate automatic-top-up webhook changed balance or duplicated its ledger entry';
  end if;
end
$$;
reset role;

do $$
declare
  customer_user uuid := current_setting('taim021.customer_id')::uuid;
  api_product_id integer := current_setting('taim021.api_product_id')::integer;
  pending_order_id bigint;
  pending_queue_id bigint;
  processing_order_id bigint;
  processing_queue_id bigint;
  manual_review_order_id bigint;
  manual_review_queue_id bigint;
  requeue_order_id bigint;
  requeue_queue_id bigint;
begin
  insert into public.orders(
    user_id, product_id, product_name, target, qty, price, status, delivery_type
  ) values (
    customer_user, api_product_id, 'RPC-021 pending-job refund guard', 'test', 1, 4, 'processing', 'api'
  ) returning id into pending_order_id;
  select id into pending_queue_id from public.provider_queue where order_id = pending_order_id;
  update public.orders set status = 'failed' where id = pending_order_id;

  insert into public.orders(
    user_id, product_id, product_name, target, qty, price, status, delivery_type
  ) values (
    customer_user, api_product_id, 'RPC-021 processing-job refund guard', 'test', 1, 4, 'processing', 'api'
  ) returning id into processing_order_id;
  select id into processing_queue_id from public.provider_queue where order_id = processing_order_id;
  update public.provider_queue
  set status = 'processing', locked_at = now(), lock_token = gen_random_uuid()
  where id = processing_queue_id;
  update public.orders set status = 'failed' where id = processing_order_id;

  insert into public.orders(
    user_id, product_id, product_name, target, qty, price, status, delivery_type
  ) values (
    customer_user, api_product_id, 'RPC-021 manual-review refund guard', 'test', 1, 4, 'processing', 'api'
  ) returning id into manual_review_order_id;
  select id into manual_review_queue_id from public.provider_queue where order_id = manual_review_order_id;
  update public.provider_queue set status = 'manual_review' where id = manual_review_queue_id;
  update public.orders set status = 'failed' where id = manual_review_order_id;

  insert into public.orders(
    user_id, product_id, product_name, target, qty, price, status, delivery_type
  ) values (
    customer_user, api_product_id, 'RPC-021 requeue-refund serialization guard', 'test', 1, 4, 'processing', 'api'
  ) returning id into requeue_order_id;
  select id into requeue_queue_id from public.provider_queue where order_id = requeue_order_id;
  update public.provider_queue set status = 'failed' where id = requeue_queue_id;
  update public.orders set status = 'failed' where id = requeue_order_id;

  perform set_config('taim021.pending_refund_order_id', pending_order_id::text, true);
  perform set_config('taim021.processing_refund_order_id', processing_order_id::text, true);
  perform set_config('taim021.manual_review_refund_order_id', manual_review_order_id::text, true);
  perform set_config('taim021.requeue_order_id', requeue_order_id::text, true);
  perform set_config('taim021.requeue_queue_id', requeue_queue_id::text, true);
end
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('taim021.admin_id'), true);
select set_config('request.jwt.claim.role', 'authenticated', true);
do $$
declare
  order_status text;
  audit_count integer;
  wallet_before numeric(14,3);
  wallet_after numeric(14,3);
begin
  begin
    perform public.admin_set_order(
      current_setting('taim021.api_order_id')::bigint, 'rejected', 'unauthorized test'
    );
    raise exception 'TEST FAILED: root account can still execute retired admin_set_order';
  exception when insufficient_privilege then
    null;
  end;

  perform public.admin_complete_manual_order(
    current_setting('taim021.manual_order_id')::bigint,
    'Verified manual fulfillment by test'
  );
  select status into order_status
  from public.orders
  where id = current_setting('taim021.manual_order_id')::bigint;
  if order_status <> 'done' then
    raise exception 'Authorized manual completion did not transition the manual order';
  end if;

  begin
    perform public.admin_complete_manual_order(
      current_setting('taim021.api_order_id')::bigint,
      'Attempted API completion by test'
    );
    raise exception 'TEST FAILED: manual RPC completed an API order';
  exception when others then
    if sqlerrm <> 'NOT_MANUAL_ORDER' then raise; end if;
  end;
  begin
    perform public.refund_order(
      current_setting('taim021.api_order_id')::bigint, 'Attempted API refund by test'
    );
    raise exception 'TEST FAILED: in-flight API order was refunded';
  exception when others then
    if sqlerrm <> 'ORDER_NOT_REFUNDABLE' then raise; end if;
  end;
  perform public.admin_log_provider_action(
    'provider_created',
    jsonb_build_object(
      'provider_id', current_setting('taim021.provider_id')::integer,
      'code', current_setting('taim021.provider_code'),
      'actor', current_setting('taim021.customer_id')
    )
  );
  perform public.admin_log_provider_action(
    'provider_updated',
    jsonb_build_object(
      'provider_id', current_setting('taim021.provider_id')::integer,
      'code', current_setting('taim021.provider_code')
    )
  );
  perform public.admin_log_provider_action(
    'provider_enabled',
    jsonb_build_object('provider_id', current_setting('taim021.provider_id')::integer)
  );
  perform public.admin_log_provider_action(
    'provider_disabled',
    jsonb_build_object('provider_id', current_setting('taim021.provider_id')::integer)
  );
  perform public.admin_log_provider_action(
    'provider_connection_tested',
    jsonb_build_object(
      'provider_id', current_setting('taim021.provider_id')::integer,
      'ok', true,
      'http_status', 200
    )
  );

  select count(*) into audit_count
  from public.admin_log
  where admin_id = auth.uid()
    and action in (
      'provider_created','provider_updated','provider_enabled',
      'provider_disabled','provider_connection_tested'
    )
    and details->>'provider_id' = current_setting('taim021.provider_id');
  if audit_count <> 5 or exists (
    select 1 from public.admin_log
    where action in (
      'provider_created','provider_updated','provider_enabled',
      'provider_disabled','provider_connection_tested'
    )
      and details->>'provider_id' = current_setting('taim021.provider_id')
      and admin_id is distinct from auth.uid()
  ) then
    raise exception 'The five provider audit actions were not recorded under auth.uid()';
  end if;
  if not exists (
    select 1 from public.admin_log
    where admin_id = auth.uid()
      and action = 'provider_created'
      and details->>'provider_id' = current_setting('taim021.provider_id')
      and details->>'code' = current_setting('taim021.provider_code')
      and not (details ? 'actor')
  ) then
    raise exception 'Provider audit caller could forge actor identity';
  end if;

  begin
    perform public.admin_log_provider_action(
      'unlisted_action',
      jsonb_build_object('provider_id', current_setting('taim021.provider_id')::integer)
    );
    raise exception 'TEST FAILED: unknown provider audit action was accepted';
  exception when others then
    if sqlerrm <> 'BAD_ACTION' then raise; end if;
  end;
  begin
    perform public.admin_log_provider_action(
      'provider_enabled',
      jsonb_build_object('provider_id', 'not-an-id')
    );
    raise exception 'TEST FAILED: invalid provider ID was accepted';
  exception when others then
    if sqlerrm <> 'BAD_DETAILS' then raise; end if;
  end;
  begin
    perform public.admin_log_provider_action(
      'provider_created',
      jsonb_build_object(
        'provider_id', current_setting('taim021.provider_id')::integer,
        'code', 'invalid-code'
      )
    );
    raise exception 'TEST FAILED: invalid provider code was accepted';
  exception when others then
    if sqlerrm <> 'BAD_DETAILS' then raise; end if;
  end;
  begin
    perform public.admin_log_provider_action(
      'provider_updated',
      jsonb_build_object(
        'provider_id', current_setting('taim021.provider_id')::integer,
        'code', case
          when current_setting('taim021.provider_code') = 'zz' then 'zy'
          else 'zz'
        end
      )
    );
    raise exception 'TEST FAILED: mismatched provider ID/code was accepted';
  exception when others then
    if sqlerrm <> 'BAD_DETAILS' then raise; end if;
  end;
  begin
    perform public.admin_log_provider_action(
      'provider_disabled',
      jsonb_build_object(
        'provider_id', current_setting('taim021.provider_id')::integer,
        'is_admin', true
      )
    );
    raise exception 'TEST FAILED: unexpected provider audit detail was accepted';
  exception when others then
    if sqlerrm <> 'BAD_DETAILS' then raise; end if;
  end;
  begin
    perform public.admin_log_provider_action(
      'provider_enabled',
      jsonb_build_object(
        'provider_id', current_setting('taim021.provider_id')::integer,
        'actor', repeat('x', 9000)
      )
    );
    raise exception 'TEST FAILED: oversized provider audit payload was accepted';
  exception when others then
    if sqlerrm <> 'BAD_DETAILS' then raise; end if;
  end;
  begin
    perform public.admin_log_provider_action(
      'provider_created',
      jsonb_build_object(
        'provider_id', current_setting('taim021.provider_id')::integer,
        'code', 123
      )
    );
    raise exception 'TEST FAILED: incorrect provider-code type was accepted';
  exception when others then
    if sqlerrm <> 'BAD_DETAILS' then raise; end if;
  end;
  begin
    perform public.admin_log_provider_action(
      'provider_connection_tested',
      jsonb_build_object(
        'provider_id', current_setting('taim021.provider_id')::integer,
        'ok', 'true',
        'http_status', 200
      )
    );
    raise exception 'TEST FAILED: incorrect connection-test field type was accepted';
  exception when others then
    if sqlerrm <> 'BAD_DETAILS' then raise; end if;
  end;

  perform public.admin_requeue_provider_job(
    current_setting('taim021.requeue_queue_id')::bigint,
    'Verified no provider fulfillment before requeue'
  );
  if not exists (
    select 1 from public.provider_queue
    where id = current_setting('taim021.requeue_queue_id')::bigint and status = 'pending'
  ) or not exists (
    select 1 from public.orders
    where id = current_setting('taim021.requeue_order_id')::bigint and status = 'queued'
  ) then
    raise exception 'Authorized provider requeue did not transition the fixture';
  end if;
  begin
    perform public.refund_order(
      current_setting('taim021.requeue_order_id')::bigint, 'Attempted refund after requeue'
    );
    raise exception 'TEST FAILED: a requeued provider order was refunded';
  exception when others then
    if sqlerrm <> 'ORDER_NOT_REFUNDABLE' then raise; end if;
  end;

  begin
    perform public.refund_order(
      current_setting('taim021.pending_refund_order_id')::bigint, 'pending job refund guard'
    );
    raise exception 'TEST FAILED: order with a pending provider job was refunded';
  exception when others then
    if sqlerrm <> 'PROVIDER_RESULT_UNCONFIRMED' then raise; end if;
  end;
  begin
    perform public.refund_order(
      current_setting('taim021.processing_refund_order_id')::bigint, 'processing job refund guard'
    );
    raise exception 'TEST FAILED: order with a processing provider job was refunded';
  exception when others then
    if sqlerrm <> 'PROVIDER_RESULT_UNCONFIRMED' then raise; end if;
  end;
  begin
    perform public.refund_order(
      current_setting('taim021.manual_review_refund_order_id')::bigint, 'manual review refund guard'
    );
    raise exception 'TEST FAILED: order with a manual-review provider job was refunded';
  exception when others then
    if sqlerrm <> 'PROVIDER_RESULT_UNCONFIRMED' then raise; end if;
  end;
  begin
    perform public.refund_order(
      current_setting('taim021.failed_api_no_queue_order_id')::bigint, 'missing failure job guard'
    );
    raise exception 'TEST FAILED: failed API order without a failed queue job was refunded';
  exception when others then
    if sqlerrm <> 'PROVIDER_RESULT_UNCONFIRMED' then raise; end if;
  end;

  select balance into wallet_before
  from public.profiles
  where id = (select user_id from public.orders
              where id = current_setting('taim021.failed_api_order_id')::bigint);
  perform public.refund_order(
    current_setting('taim021.failed_api_order_id')::bigint,
    'Verified definitive provider failure'
  );
  if not exists (
    select 1 from public.orders
    where id = current_setting('taim021.failed_api_order_id')::bigint and status = 'refunded'
  ) then
    raise exception 'Authorized refund did not transition the failed API order';
  end if;
  select p.balance into wallet_after
  from public.profiles p
  join public.orders o on o.user_id = p.id
  where o.id = current_setting('taim021.failed_api_order_id')::bigint;
  if wallet_after <> wallet_before + 7 then
    raise exception 'Authorized refund credited the wrong wallet balance';
  end if;
  if not exists (
    select 1 from public.ledger
    where reference_type = 'order'
      and reference_id = current_setting('taim021.failed_api_order_id')
      and kind = 'refund'
      and amount = 7
      and balance_after = wallet_before + 7
      and idempotency_key = 'refund:' || current_setting('taim021.failed_api_order_id')
  ) then
    raise exception 'Authorized refund did not create its expected idempotent ledger entry';
  end if;
  begin
    perform public.refund_order(
      current_setting('taim021.failed_api_order_id')::bigint, 'duplicate refund attempt'
    );
    raise exception 'TEST FAILED: duplicate refund was accepted';
  exception when others then
    if sqlerrm <> 'ALREADY_REFUNDED' then raise; end if;
  end;
  if (select balance from public.profiles
      where id = (select user_id from public.orders
                  where id = current_setting('taim021.failed_api_order_id')::bigint)) <> wallet_after
     or (select count(*) from public.ledger
      where idempotency_key = 'refund:' || current_setting('taim021.failed_api_order_id')) <> 1 then
    raise exception 'Duplicate refund changed the wallet or produced more than one ledger entry';
  end if;
end
$$;
reset role;

rollback;
