-- TAIM STORE clean schema / 5 of 5
-- Application RPC compatibility, provider catalog/log compatibility and safe payment settlement.

-- Fields expected by the provider catalog sync/admin connection-test workflows.
alter table public.provider_products
  add column external_sku text,
  add column external_name text,
  add column cost_price numeric(18,4),
  add column currency text not null default 'USD',
  add column raw_meta jsonb not null default '{}'::jsonb;
update public.provider_products
set external_sku=external_product_id,
    external_name=name,
    cost_price=provider_price,
    currency=currency_code,
    raw_meta=coalesce(raw_catalog,'{}'::jsonb);
alter table public.provider_products
  alter column external_sku set not null,
  alter column external_name set not null;
create unique index provider_products_provider_external_sku_uq
  on public.provider_products(provider_id,external_sku);

-- Keep the normalized legacy mapping columns and the current catalog-sync columns in sync.
create or replace function private.sync_provider_product_aliases()
returns trigger language plpgsql
set search_path=pg_catalog,public
as $$
begin
  new.external_product_id:=coalesce(nullif(new.external_sku,''),new.external_product_id);
  new.external_sku:=coalesce(nullif(new.external_sku,''),new.external_product_id);
  new.name:=coalesce(nullif(new.external_name,''),new.name,new.external_sku);
  new.external_name:=coalesce(nullif(new.external_name,''),new.name);
  new.provider_price:=coalesce(new.cost_price,new.provider_price);
  new.cost_price:=coalesce(new.cost_price,new.provider_price);
  new.currency_code:=coalesce(nullif(new.currency,''),new.currency_code,'USD');
  new.currency:=coalesce(nullif(new.currency,''),new.currency_code,'USD');
  new.raw_catalog:=coalesce(new.raw_meta,new.raw_catalog,'{}'::jsonb);
  new.raw_meta:=coalesce(new.raw_meta,new.raw_catalog,'{}'::jsonb);
  return new;
end
$$;
revoke all on function private.sync_provider_product_aliases() from public,anon,authenticated;
create trigger provider_products_sync_aliases
before insert or update on public.provider_products
for each row execute function private.sync_provider_product_aliases();

alter table public.provider_logs
  add column ok boolean,
  add column http_status integer,
  add column error text;

-- Currency settings editor writes an audit timestamp.
alter table public.supported_currencies
  add column updated_at timestamptz not null default now();

-- Place-order endpoint used by the current storefront. The client submits only after
-- its review/countdown phase; all price, VIP, balance, ledger and provider queue work
-- remains inside the database transaction.
create or replace function public.place_order_v4(
  p_product int,
  p_variant bigint,
  p_target text,
  p_qty int,
  p_idem text,
  p_currency text default 'USD',
  p_recipient jsonb default '{}'::jsonb
) returns bigint
language plpgsql
security definer
set search_path=pg_catalog,public,private
as $$
declare
  v_product public.products%rowtype;
  v_intent jsonb;
  v_order_id bigint;
  v_target text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select * into v_product from public.products
  where id=p_product and active and not is_archived;
  if not found then raise exception 'NO_PRODUCT'; end if;

  -- Instant-purchase items have no player ID; the storefront uses this sentinel
  -- only for its form state, so do not feed it into a product's player-ID regex.
  v_target:=case when v_product.purchase_model='instant_purchase' then '' else coalesce(p_target,'') end;

  v_intent:=public.create_checkout_intent(
    p_product::bigint,p_variant,null,v_target,p_qty,p_idem,p_currency,
    coalesce(p_recipient,'{}'::jsonb)
  );
  v_order_id:=(v_intent->>'order_id')::bigint;
  if v_order_id is null then raise exception 'CHECKOUT_INTENT_FAILED'; end if;

  update public.orders
  set recipient=coalesce(p_recipient,'{}'::jsonb),
      target=case when v_product.purchase_model='instant_purchase' then 'digital_code' else coalesce(p_target,'') end,
      confirmation_expires_at=now()
  where id=v_order_id and user_id=auth.uid() and status='pending_confirmation';

  perform public.confirm_checkout(v_order_id);
  return v_order_id;
end
$$;
revoke all on function public.place_order_v4(int,bigint,text,int,text,text,jsonb) from public,anon;
grant execute on function public.place_order_v4(int,bigint,text,int,text,text,jsonb) to authenticated;

-- Manual/staff completion is an audited state transition; it cannot complete provider jobs.
create or replace function public.admin_complete_manual_order(p_order bigint,p_note text)
returns void
language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare o public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not private.has_permission('orders.manage') then raise exception 'FORBIDDEN'; end if;
  if char_length(trim(coalesce(p_note,'')))<8 then raise exception 'REVIEW_NOTE_REQUIRED'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status not in ('queued','processing','manual_review') then raise exception 'ORDER_NOT_OPEN'; end if;
  if coalesce(o.delivery_type,o.fulfillment,'manual') not in ('manual','staff')
     or o.provider_id is not null then raise exception 'NOT_MANUAL_ORDER'; end if;
  if exists(select 1 from public.provider_queue where order_id=o.id) then raise exception 'PROVIDER_QUEUE_EXISTS'; end if;
  update public.orders
  set status='completed',fulfilled_at=now(),note=left(trim(p_note),1000),
      last_error=null,error=null,updated_at=now()
  where id=o.id;
  insert into public.admin_log(admin_id,action,details)
  values(auth.uid(),'complete_manual_order',jsonb_build_object('order_id',o.id,'note',left(trim(p_note),1000)));
end
$$;
revoke all on function public.admin_complete_manual_order(bigint,text) from public,anon;
grant execute on function public.admin_complete_manual_order(bigint,text) to authenticated;

-- User state RPC: only ban/freeze flags, never role or administrator escalation.
create or replace function public.admin_set_user_state(
  p_user uuid,p_banned boolean,p_frozen boolean,p_note text default ''
) returns void
language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare target public.profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not private.has_permission('users.manage') then raise exception 'FORBIDDEN'; end if;
  if p_user is null or p_user=auth.uid() then raise exception 'INVALID_TARGET'; end if;
  select * into target from public.profiles where id=p_user for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  if target.is_admin or exists(
    select 1 from public.user_roles ur join public.roles r on r.id=ur.role_id
    where ur.user_id=p_user and r.code='super_admin'
  ) then raise exception 'CANNOT_CHANGE_SUPER_ADMIN_STATE'; end if;
  update public.profiles
  set banned=coalesce(p_banned,false),frozen=coalesce(p_frozen,false),updated_at=now()
  where id=p_user;
  insert into public.admin_log(admin_id,action,details)
  values(auth.uid(),'user_state_changed',jsonb_build_object(
    'user_id',p_user,'banned',coalesce(p_banned,false),
    'frozen',coalesce(p_frozen,false),'note',left(coalesce(p_note,''),500)
  ));
  if coalesce(p_banned,false) or coalesce(p_frozen,false) then
    insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
    values(p_user,'admin','تنبيه بخصوص حسابك','Account notice',
      case when p_banned then 'تم حظر الحساب.' else 'تم تجميد الحساب مؤقتاً.' end,
      case when p_banned then 'Your account has been banned.' else 'Your account has been temporarily frozen.' end,
      '/account');
  end if;
end
$$;
revoke all on function public.admin_set_user_state(uuid,boolean,boolean,text) from public,anon;
grant execute on function public.admin_set_user_state(uuid,boolean,boolean,text) to authenticated;

-- Clear a manual VIP override and recalculate from the configured lifetime-spend tiers.
create or replace function public.admin_clear_customer_vip_override(p_user uuid)
returns smallint
language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare pf public.profiles%rowtype; result_level smallint;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not private.has_permission('users.vip.manage') then raise exception 'FORBIDDEN'; end if;
  select * into pf from public.profiles where id=p_user for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  select coalesce(max(v.level),1)::smallint into result_level
  from public.vip_levels v
  where v.enabled and v.lifetime_spend_usd<=pf.lifetime_spend
    and (not v.wholesale_only or pf.is_wholesale);
  if result_level=6 and not pf.is_wholesale then result_level:=5; end if;
  update public.profiles
  set vip_manual_override=false,vip_manual_note=null,vip_level=result_level,updated_at=now()
  where id=p_user;
  insert into public.admin_log(admin_id,action,details)
  values(auth.uid(),'vip_override_cleared',jsonb_build_object('user_id',p_user,'result_level',result_level));
  return result_level;
end
$$;
revoke all on function public.admin_clear_customer_vip_override(uuid) from public,anon;
grant execute on function public.admin_clear_customer_vip_override(uuid) to authenticated;

-- Currency editor RPC; default currency is always enabled and exactly one default remains.
create or replace function public.admin_set_currency(p_code text,p_enabled boolean,p_default boolean)
returns void
language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not private.has_permission('prices.manage') then raise exception 'FORBIDDEN'; end if;
  if p_code not in ('USD','SYP') then raise exception 'BAD_CURRENCY'; end if;
  if p_default and not p_enabled then raise exception 'DEFAULT_MUST_BE_ENABLED'; end if;
  if p_default then update public.supported_currencies set is_default=false,updated_at=now() where is_default=true; end if;
  update public.supported_currencies
  set enabled=p_enabled,is_default=p_default,updated_at=now()
  where code=p_code;
  if not found then raise exception 'CURRENCY_NOT_FOUND'; end if;
  if not exists(select 1 from public.supported_currencies where enabled and is_default) then
    update public.supported_currencies set enabled=true,is_default=true,updated_at=now() where code='USD';
  end if;
  insert into public.admin_log(admin_id,action,details)
  values(auth.uid(),'currency_updated',jsonb_build_object('code',p_code,'enabled',p_enabled,'is_default',p_default));
end
$$;
revoke all on function public.admin_set_currency(text,boolean,boolean) from public,anon;
grant execute on function public.admin_set_currency(text,boolean,boolean) to authenticated;

-- Provider audit RPC with a narrow, validated action/detail allowlist.
create or replace function public.admin_log_provider_action(p_action text,p_details jsonb)
returns void
language plpgsql security definer
set search_path=pg_catalog,pg_temp,public
as $$
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not private.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if p_action not in ('provider_created','provider_updated','provider_enabled','provider_disabled','provider_connection_tested','provider_catalog_synced') then
    raise exception 'BAD_ACTION';
  end if;
  if p_details is null or jsonb_typeof(p_details) is distinct from 'object' or octet_length(p_details::text)>8192 then
    raise exception 'BAD_DETAILS';
  end if;
  p_details:=p_details-'actor';
  if coalesce(p_details->>'provider_id','') !~ '^[1-9][0-9]{0,9}$'
     or not exists(select 1 from public.providers p where p.id::text=p_details->>'provider_id') then
    raise exception 'BAD_DETAILS';
  end if;
  if p_action in ('provider_created','provider_updated') then
    if jsonb_typeof(p_details->'code') is distinct from 'string'
       or char_length(p_details->>'code') not between 2 and 30
       or p_details->>'code' !~ '^[a-z0-9_]+$'
       or not exists(select 1 from public.providers p where p.id::text=p_details->>'provider_id' and p.code=p_details->>'code')
       or p_details- array['provider_id','code']<>'{}'::jsonb then raise exception 'BAD_DETAILS'; end if;
  elsif p_action in ('provider_enabled','provider_disabled') then
    if p_details-'provider_id'<>'{}'::jsonb then raise exception 'BAD_DETAILS'; end if;
  elsif p_action='provider_catalog_synced' then
    if jsonb_typeof(p_details->'products_count') is distinct from 'number'
       or (p_details->>'products_count')::numeric not between 1 and 5000
       or p_details- array['provider_id','products_count']<>'{}'::jsonb then raise exception 'BAD_DETAILS'; end if;
  else
    if jsonb_typeof(p_details->'ok') is distinct from 'boolean'
       or (p_details ? 'http_status' and jsonb_typeof(p_details->'http_status') not in ('number','null'))
       or p_details- array['provider_id','ok','http_status']<>'{}'::jsonb then raise exception 'BAD_DETAILS'; end if;
  end if;
  insert into public.admin_log(admin_id,action,details) values(auth.uid(),p_action,p_details);
end
$$;
revoke all on function public.admin_log_provider_action(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.admin_log_provider_action(text,jsonb) to authenticated;

-- Server-only automatic deposit creation. The client cannot choose provider references.
create or replace function public.submit_automatic_topup(
  p_user_id uuid,p_method int,p_amount numeric,p_idem text,p_provider_ref text,p_payment_url text
) returns bigint
language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare
  m public.topup_methods%rowtype;
  pf public.profiles%rowtype;
  tid bigint;
  rate numeric(24,10):=1;
  gross_usd numeric(18,3);
  credit_usd numeric(18,3);
  txn_value text;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
  if p_user_id is null or p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_REQUEST'; end if;
  if p_provider_ref is null or char_length(p_provider_ref) not between 3 and 200 then raise exception 'BAD_PROVIDER_REFERENCE'; end if;
  if p_payment_url is null or p_payment_url !~ '^https://' or char_length(p_payment_url)>2000 then raise exception 'BAD_PAYMENT_URL'; end if;
  select * into pf from public.profiles where id=p_user_id for update;
  if not found or pf.banned or pf.frozen then raise exception 'ACCOUNT_UNAVAILABLE'; end if;
  select id into tid from public.topups where user_id=p_user_id and idempotency_key=p_idem;
  if found then return tid; end if;
  select * into m from public.topup_methods where id=p_method and active for share;
  if not found or m.payment_mode<>'automatic' or m.provider_id is null then raise exception 'AUTOMATIC_METHOD_NOT_CONFIGURED'; end if;
  if not exists(select 1 from public.payment_providers pp where pp.id=m.provider_id and pp.active and pp.mode='live') then raise exception 'PAYMENT_PROVIDER_DISABLED'; end if;
  if p_amount is null or p_amount<m.min_amount or (m.max_amount is not null and p_amount>m.max_amount) then raise exception 'BAD_AMOUNT'; end if;
  if (select count(*) from public.topups where user_id=p_user_id and status='pending')>=5 then raise exception 'TOO_MANY_PENDING'; end if;
  if m.currency='SYP' then
    select rate into rate from public.exchange_rates where base_currency='USD' and quote_currency='SYP' order by effective_at desc,id desc limit 1;
    if rate is null or rate<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
    gross_usd:=round(p_amount/rate,3);
  elsif m.currency='USD' then gross_usd:=round(p_amount,3);
  else raise exception 'UNSUPPORTED_CURRENCY'; end if;
  credit_usd:=round(gross_usd-(m.fee_fixed+gross_usd*m.fee_percent/100),3);
  if credit_usd<=0 then raise exception 'BAD_AMOUNT'; end if;
  txn_value:='API'||upper(substr(md5(p_user_id::text||':'||p_idem),1,32));
  insert into public.topups(user_id,method_id,method_name,txn,amount,credit,currency_code,exchange_rate_snapshot,
    idempotency_key,status,provider_id,provider_ref,payment_url,note)
  values(p_user_id,m.id,m.name,txn_value,p_amount,credit_usd,m.currency,rate,p_idem,'pending',m.provider_id,p_provider_ref,p_payment_url,
    'Provider checkout created; awaiting a verified payment webhook')
  returning id into tid;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  values(p_user_id,'deposit','تم إنشاء طلب الدفع','Payment request created',
    'تم إنشاء طلب الإيداع #'||tid||'. أكمل الدفع من الرابط، وسيتم تحديث الرصيد بعد تأكيد المزود.',
    'Deposit #'||tid||' was created. Complete payment using the link; wallet credit follows provider confirmation.','/account/wallet');
  return tid;
end
$$;
revoke all on function public.submit_automatic_topup(uuid,int,numeric,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_automatic_topup(uuid,int,numeric,text,text,text) to service_role;

-- Exactly-once provider webhook settlement; event deduplication and ledger credit share one transaction.
create or replace function public.complete_automatic_topup(
  p_provider_id int,p_provider_ref text,p_event_id text,p_amount numeric,p_currency text
) returns bigint
language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare
  t public.topups%rowtype;
  pf public.profiles%rowtype;
  event_row bigint;
  original_topup_id bigint;
  new_balance numeric(18,2);
  payload_digest text;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
  if p_provider_id is null or p_provider_ref is null or p_event_id is null or char_length(p_event_id) not between 1 and 200 then raise exception 'BAD_EVENT'; end if;
  select * into t from public.topups where provider_id=p_provider_id and provider_ref=p_provider_ref for update;
  if not found then raise exception 'TOPUP_NOT_FOUND'; end if;
  if round(coalesce(p_amount,-1),3)<>round(t.amount,3) or upper(coalesce(p_currency,''))<>upper(t.currency_code) then raise exception 'PAYMENT_AMOUNT_MISMATCH'; end if;
  payload_digest:=md5(concat_ws('|',p_provider_id,p_provider_ref,p_event_id,round(p_amount,3),upper(p_currency)));
  insert into public.deposit_webhook_events(provider_id,event_id,topup_id,payload_hash)
  values(p_provider_id,p_event_id,t.id,payload_digest)
  on conflict(provider_id,event_id) do nothing returning id into event_row;
  if event_row is null then
    select topup_id into original_topup_id from public.deposit_webhook_events where provider_id=p_provider_id and event_id=p_event_id;
    if original_topup_id is distinct from t.id then raise exception 'EVENT_REFERENCE_MISMATCH'; end if;
    return t.id;
  end if;
  if t.status='completed' then return t.id; end if;
  if t.status<>'pending' then raise exception 'TOPUP_NOT_PENDING'; end if;
  if exists(select 1 from public.ledger where user_id=t.user_id and idempotency_key='topup-credit:'||t.id::text) then
    raise exception 'TOPUP_LEDGER_EXISTS';
  end if;
  select * into pf from public.profiles where id=t.user_id for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  update public.profiles set balance=balance+t.credit where id=t.user_id returning balance into new_balance;
  update public.topups set status='completed',reviewed_at=now(),note='Payment confirmed by verified provider webhook'
  where id=t.id;
  insert into public.ledger(user_id,kind,amount,currency_code,balance_after,note,reference_type,reference_id,idempotency_key)
  values(t.user_id,'deposit',t.credit,'USD',new_balance,'API deposit #'||t.id,'topup',t.id::text,'topup-credit:'||t.id::text);
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  values(t.user_id,'success','تم تأكيد الإيداع','Deposit confirmed',
    'تمت إضافة '||t.credit||' USD إلى محفظتك.','Your wallet was credited with '||t.credit||' USD.','/account/wallet');
  return t.id;
end
$$;
revoke all on function public.complete_automatic_topup(int,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public.complete_automatic_topup(int,text,text,numeric,text) to service_role;
