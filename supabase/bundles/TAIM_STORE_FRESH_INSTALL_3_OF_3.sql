-- TAIM STORE — FRESH DATABASE INSTALL (PART 3 OF 3)
-- Apply after parts 1 and 2.
-- BRAND-NEW EMPTY DATABASE ONLY. Existing installations must apply only missing
-- numbered migrations after checking Supabase migration history. Back up first.

-- ===== SOURCE: 018_favorites.sql =====
-- TAIM STORE · Phase 21 · المفضلة (قلب المنتج)
-- كل عميل يرى ويعدّل مفضلته فقط (RLS). آمن لإعادة التشغيل.
create table if not exists public.favorites (
  user_id    uuid   not null references auth.users(id) on delete cascade,
  product_id int    not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index if not exists favorites_user_idx on public.favorites (user_id, created_at desc);

alter table public.favorites enable row level security;

drop policy if exists favorites_select_own on public.favorites;
create policy favorites_select_own on public.favorites for select to authenticated using (auth.uid() = user_id);
drop policy if exists favorites_insert_own on public.favorites;
create policy favorites_insert_own on public.favorites for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists favorites_delete_own on public.favorites;
create policy favorites_delete_own on public.favorites for delete to authenticated using (auth.uid() = user_id);

revoke all on public.favorites from anon, public;
grant select, insert, delete on public.favorites to authenticated;


-- ===== SOURCE: 019_financial_operations_repair.sql =====
-- TAIM STORE 019: recoverable provider failures, fee parity, and audited manual operations.
-- Additive function replacements only; apply after reviewing against a staging database.
begin;

-- A definitive provider failure remains refundable. Rejected orders may already have
-- been refunded by the legacy admin RPC, so detect those historical ledger entries.
create or replace function public.refund_order(p_order bigint,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare
  o public.orders;
  new_balance numeric(14,3);
  refund_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('orders.refund') then raise exception 'FORBIDDEN'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status in ('refunded','cancelled') then raise exception 'ALREADY_REFUNDED'; end if;
  if o.status in ('completed','done') then raise exception 'ALREADY_COMPLETED'; end if;
  if o.price is null or o.price<=0 then raise exception 'INVALID_REFUND_AMOUNT'; end if;

  if exists (
    select 1 from public.ledger l
    where l.user_id=o.user_id and l.kind='refund'
      and (
        (l.reference_type='order' and l.reference_id=o.id::text)
        or l.idempotency_key='refund:'||o.id::text
        or (l.reference_type is null and l.note='استرجاع طلب #'||o.id and l.amount=o.price)
      )
  ) then raise exception 'ALREADY_REFUNDED'; end if;

  refund_key := 'refund:'||o.id::text;
  if exists(select 1 from public.ledger where idempotency_key=refund_key) then
    raise exception 'REFUND_LEDGER_EXISTS';
  end if;
  update public.profiles set balance=balance+o.price
    where id=o.user_id returning balance into new_balance;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(o.user_id,'refund',o.price,new_balance,'order',o.id::text,
      coalesce(p_note,'استرجاع طلب #'||o.id),refund_key);
  update public.orders set status='refunded',note=coalesce(p_note,note),updated_at=now() where id=o.id;
  perform public.log_admin('refund_order',jsonb_build_object('id',o.id,'amount',o.price));
end $$;
revoke all on function public.refund_order(bigint,text) from public,anon;
grant execute on function public.refund_order(bigint,text) to authenticated;

-- Failed provider requests are recoverable as failed orders; ambiguous results stay
-- in manual review and are never automatically refunded or retried.
create or replace function public.fail_provider_job(
  p_queue_id bigint,
  p_lock_token uuid,
  p_error text,
  p_retryable boolean default false,
  p_ambiguous boolean default true,
  p_retry_delay_seconds int default 60
) returns text language plpgsql security definer set search_path=public as $$
declare q public.provider_queue; next_state text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select * into q from public.provider_queue
  where id=p_queue_id and status='processing' and lock_token=p_lock_token
  for update;
  if not found then raise exception 'STALE_LOCK'; end if;

  if p_ambiguous then
    next_state := 'manual_review';
  elsif p_retryable and q.attempts < q.max_attempts then
    next_state := 'retry';
  else
    next_state := 'failed';
  end if;

  update public.provider_queue
  set status=next_state,
      last_error=left(coalesce(p_error,'Provider execution failed'),2000),
      available_at=case when next_state='retry'
        then now()+make_interval(secs=>greatest(5,least(coalesce(p_retry_delay_seconds,60),86400)))
        else available_at end,
      locked_at=null, lock_token=null, updated_at=now()
  where id=p_queue_id;

  if next_state='manual_review' then
    update public.orders set status='processing',
      last_error='Manual review required: '||left(coalesce(p_error,'ambiguous provider result'),1500),
      updated_at=now()
    where id=q.order_id;
  elsif next_state='retry' then
    update public.orders set status='queued',
      last_error=left(coalesce(p_error,'Provider retry scheduled'),1500),
      updated_at=now()
    where id=q.order_id;
  else
    update public.orders set status='failed',
      last_error=left(coalesce(p_error,'Provider execution failed'),1500),
      updated_at=now()
    where id=q.order_id;
  end if;

  return next_state;
end $$;
revoke execute on function public.fail_provider_job(bigint,uuid,text,boolean,boolean,int) from public,anon,authenticated;
grant execute on function public.fail_provider_job(bigint,uuid,text,boolean,boolean,int) to service_role;

-- Manual/staff orders can only be completed by an authorized operator with an
-- audit note. API and stock-code products require their own verified fulfillment.
create or replace function public.admin_complete_manual_order(p_order bigint,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare o public.orders;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('orders.manage') then raise exception 'FORBIDDEN'; end if;
  if char_length(trim(coalesce(p_note,''))) < 8 then raise exception 'REVIEW_NOTE_REQUIRED'; end if;

  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status not in ('queued','processing') then raise exception 'ORDER_NOT_OPEN'; end if;
  if coalesce(o.delivery_type,'manual') not in ('manual','staff') or o.provider_id is not null then
    raise exception 'NOT_MANUAL_ORDER';
  end if;
  if exists(select 1 from public.provider_queue where order_id=o.id) then
    raise exception 'PROVIDER_QUEUE_EXISTS';
  end if;

  update public.orders set status='done',fulfilled_at=now(),note=left(trim(p_note),1000),
    last_error=null,updated_at=now() where id=o.id;
  perform public.log_admin('complete_manual_order',jsonb_build_object('id',o.id,'note',left(trim(p_note),1000)));
end $$;
revoke all on function public.admin_complete_manual_order(bigint,text) from public,anon;
grant execute on function public.admin_complete_manual_order(bigint,text) to authenticated;

create or replace function public.admin_list_provider_jobs(p_status text default null,p_limit int default 100)
returns table (
  queue_id bigint,
  order_id bigint,
  provider_name text,
  queue_status text,
  attempts int,
  max_attempts int,
  last_error text,
  queue_created_at timestamptz,
  order_status text,
  product_name text,
  target text
)
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if p_status is not null and p_status not in ('pending','processing','retry','manual_review','completed','failed') then
    raise exception 'BAD_STATUS';
  end if;

  return query
  select q.id,q.order_id,p.name,q.status,q.attempts,q.max_attempts,q.last_error,
    q.created_at,o.status,o.product_name,o.target
  from public.provider_queue q
  join public.orders o on o.id=q.order_id
  left join public.providers p on p.id=q.provider_id
  where p_status is null or q.status=p_status
  order by q.updated_at desc,q.id desc
  limit greatest(1,least(coalesce(p_limit,100),200));
end $$;
revoke all on function public.admin_list_provider_jobs(text,int) from public,anon;
grant execute on function public.admin_list_provider_jobs(text,int) to authenticated;

-- Requeue only after an operator has verified the provider did not fulfill the order.
create or replace function public.admin_requeue_provider_job(p_queue_id bigint,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare q public.provider_queue; o public.orders;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if char_length(trim(coalesce(p_note,''))) < 8 then raise exception 'REVIEW_NOTE_REQUIRED'; end if;

  select * into q from public.provider_queue where id=p_queue_id for update;
  if not found then raise exception 'NO_JOB'; end if;
  if q.status not in ('manual_review','failed') then raise exception 'NOT_REQUEUEABLE'; end if;
  select * into o from public.orders where id=q.order_id for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status not in ('processing','failed') then raise exception 'ORDER_NOT_REQUEUEABLE'; end if;

  update public.provider_queue set status='pending',attempts=0,available_at=now(),
    locked_at=null,lock_token=null,
    last_error='Manually requeued after verification: '||left(trim(p_note),1000),updated_at=now()
  where id=q.id;
  update public.orders set status='queued',last_error=null,updated_at=now() where id=o.id;
  perform public.log_admin('provider_job_requeued',
    jsonb_build_object('queue_id',q.id,'order_id',q.order_id,'note',left(trim(p_note),1000)));
end $$;
revoke all on function public.admin_requeue_provider_job(bigint,text) from public,anon;
grant execute on function public.admin_requeue_provider_job(bigint,text) to authenticated;

-- Deposit fee semantics match the storefront estimate: fee is deducted from the
-- credited amount after conversion, while the submitted settlement amount is retained.
create or replace function public.submit_topup_v2(
  p_method int, p_txn text, p_amount numeric, p_currency text,
  p_image text, p_idem text
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=auth.uid(); pf public.profiles; m public.topup_methods;
  tid bigint; credit_usd numeric(14,3); gross_usd numeric(14,3); rate numeric(18,6):=1;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  if p_currency not in ('USD','SYP') then raise exception 'BAD_CURRENCY'; end if;
  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then
    raise exception 'MAINT';
  end if;
  select id into tid from public.topups where user_id=uid and idempotency_key=p_idem;
  if found then return tid; end if;

  select * into m from public.topup_methods where id=p_method and active;
  if not found then raise exception 'NO_METHOD'; end if;
  if coalesce(m.payment_mode,'manual')<>'manual' then raise exception 'AUTOMATIC_PROVIDER_NOT_CONFIGURED'; end if;
  if m.currency<>p_currency then raise exception 'CURRENCY_MISMATCH'; end if;
  if p_txn is null or p_txn !~ '^[A-Za-z0-9-]{6,64}$' then raise exception 'BAD_TXN'; end if;
  if p_amount is null or p_amount<m.min_amount or (m.max_amount is not null and p_amount>m.max_amount) then
    raise exception 'BAD_AMOUNT';
  end if;
  if p_image is null or p_image !~ ('^'||uid::text||'/[A-Za-z0-9._-]{10,120}$') then raise exception 'PROOF_REQUIRED'; end if;
  if (select count(*) from public.topups where user_id=uid and status='pending')>=5 then raise exception 'TOO_MANY_PENDING'; end if;

  if p_currency='SYP' then
    select er.rate into rate from public.exchange_rates er
     where er.base_currency='USD' and er.quote_currency='SYP'
     order by er.effective_at desc,er.id desc limit 1;
    if rate is null or rate<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
    gross_usd:=round(p_amount/rate,3);
  else
    gross_usd:=round(p_amount,3);
  end if;
  credit_usd:=round(gross_usd*(1-coalesce(m.fee_percent,0)/100),3);
  if credit_usd<=0 then raise exception 'BAD_AMOUNT'; end if;

  begin
    insert into public.topups(user_id,method_id,method_name,txn,amount,credit,image_path,
      currency_code,exchange_rate_snapshot,idempotency_key,status)
    values(uid,m.id,m.name,p_txn,p_amount,credit_usd,p_image,p_currency,rate,p_idem,'pending')
    returning id into tid;
  exception when unique_violation then
    raise exception 'DUP_TXN_OR_IDEMPOTENCY';
  end;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  values(uid,'deposit','تم استلام طلب الإيداع','Deposit request received',
    'طلب الإيداع #'||tid||' قيد المراجعة.','Deposit #'||tid||' is awaiting review.','/account/wallet');
  return tid;
end $$;
revoke all on function public.submit_topup_v2(int,text,numeric,text,text,text) from public,anon;
grant execute on function public.submit_topup_v2(int,text,numeric,text,text,text) to authenticated;

create or replace function public.submit_automatic_topup(
  p_user_id uuid, p_method int, p_amount numeric, p_idem text, p_provider_ref text, p_payment_url text
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=p_user_id; pf public.profiles; m public.topup_methods;
  tid bigint; gross_usd numeric(14,3); credit_usd numeric(14,3);
  rate numeric(18,6):=1; txn_value text;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  if p_provider_ref is null or char_length(p_provider_ref) not between 3 and 200 then raise exception 'BAD_PROVIDER_REFERENCE'; end if;
  if p_payment_url is null or p_payment_url !~ '^https://' or char_length(p_payment_url)>2000 then raise exception 'BAD_PAYMENT_URL'; end if;

  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then raise exception 'MAINT'; end if;
  select id into tid from public.topups where user_id=uid and idempotency_key=p_idem;
  if found then return tid; end if;

  select * into m from public.topup_methods where id=p_method and active for share;
  if not found or m.payment_mode<>'automatic' or m.provider_id is null then raise exception 'AUTOMATIC_METHOD_NOT_CONFIGURED'; end if;
  if not exists(select 1 from public.providers where id=m.provider_id and active) then raise exception 'PROVIDER_DISABLED'; end if;
  if p_amount is null or p_amount<m.min_amount or (m.max_amount is not null and p_amount>m.max_amount) then raise exception 'BAD_AMOUNT'; end if;
  if (select count(*) from public.topups where user_id=uid and status='pending')>=5 then raise exception 'TOO_MANY_PENDING'; end if;

  if m.currency='SYP' then
    select er.rate into rate from public.exchange_rates er
      where er.base_currency='USD' and er.quote_currency='SYP'
      order by er.effective_at desc,er.id desc limit 1;
    if rate is null or rate<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
    gross_usd:=round(p_amount/rate,3);
  else
    gross_usd:=round(p_amount,3);
  end if;
  credit_usd:=round(gross_usd*(1-coalesce(m.fee_percent,0)/100),3);
  if credit_usd<=0 then raise exception 'BAD_AMOUNT'; end if;
  txn_value:='API'||upper(substr(md5(uid::text||':'||p_idem),1,32));
  insert into public.topups(user_id,method_id,method_name,txn,amount,credit,currency_code,exchange_rate_snapshot,
    idempotency_key,status,provider_id,provider_ref,payment_url,note)
  values(uid,m.id,m.name,txn_value,p_amount,credit_usd,m.currency,rate,p_idem,'pending',m.provider_id,p_provider_ref,p_payment_url,
    'تم إنشاء رابط الدفع عبر مزود API؛ بانتظار تأكيد الدفع من Webhook موثّق')
  returning id into tid;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  values(uid,'deposit','تم إنشاء طلب الدفع','Payment request created',
    'تم إنشاء طلب الإيداع #'||tid||'. أكمل الدفع من الرابط، وسيتم تحديث الرصيد بعد تأكيد المزود.','Deposit #'||tid||' was created. Complete payment using the link; wallet credit follows provider confirmation.','/account/wallet');
  return tid;
end $$;
revoke all on function public.submit_automatic_topup(uuid,int,numeric,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_automatic_topup(uuid,int,numeric,text,text,text) to service_role;

-- A withdrawal can only be marked paid when the reviewer records a transfer reference.
create or replace function public.admin_review_withdrawal(
  p_id bigint, p_status text, p_note text default null
) returns void
language plpgsql security definer set search_path=public as $$
declare
  w public.withdrawals;
  new_balance numeric(14,3);
  reversal_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('payments.review') then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('paid','rejected') then raise exception 'BAD_STATUS'; end if;
  if p_status='paid' and char_length(trim(coalesce(p_note,''))) < 6 then
    raise exception 'TRANSFER_REFERENCE_REQUIRED';
  end if;

  select * into w from public.withdrawals where id=p_id and status='pending' for update;
  if not found then raise exception 'NOT_PENDING'; end if;

  if p_status='rejected' then
    reversal_key := 'withdrawal-reversal:' || w.id::text;
    if exists(select 1 from public.ledger where idempotency_key=reversal_key) then
      raise exception 'REVERSAL_LEDGER_EXISTS';
    end if;
    update public.profiles set balance=balance+w.amount
      where id=w.user_id returning balance into new_balance;
    if not found then raise exception 'USER_NOT_FOUND'; end if;
    insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
      values(w.user_id,'refund',w.amount,new_balance,'withdrawal',w.id::text,
        'إرجاع سحب مرفوض #'||w.id,reversal_key);
  end if;

  update public.withdrawals set status=p_status,note=left(coalesce(p_note,''),500),
    reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
  insert into public.admin_log(admin_id,action,details)
    values(auth.uid(),'review_withdrawal',jsonb_build_object('id',p_id,'status',p_status));
end $$;
revoke all on function public.admin_review_withdrawal(bigint,text,text) from public,anon;
grant execute on function public.admin_review_withdrawal(bigint,text,text) to authenticated;

commit;


-- ===== SOURCE: 020_stock_code_fulfillment_and_refund_guard.sql =====
-- Additive safeguards for provider refunds and atomic stock-code fulfillment.
-- Review and apply only after checking the live migration history on staging.
begin;

-- Active, retryable, or ambiguous provider jobs must not be refunded until the
-- provider result is resolved. Definitively failed jobs remain refundable.
create or replace function public.refund_order(p_order bigint,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare
  o public.orders;
  new_balance numeric(14,3);
  refund_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('orders.refund') then raise exception 'FORBIDDEN'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status in ('refunded','cancelled') then raise exception 'ALREADY_REFUNDED'; end if;
  if o.status in ('completed','done') then raise exception 'ALREADY_COMPLETED'; end if;
  if o.status not in ('failed','rejected') then raise exception 'ORDER_NOT_REFUNDABLE'; end if;
  if o.price is null or o.price<=0 then raise exception 'INVALID_REFUND_AMOUNT'; end if;

  if o.delivery_type='api' or o.provider_id is not null then
    if not exists (
      select 1 from public.provider_queue q
      where q.order_id=o.id and q.status='failed'
    ) then
      raise exception 'PROVIDER_RESULT_UNCONFIRMED';
    end if;
  end if;

  if exists (
    select 1 from public.ledger l
    where l.user_id=o.user_id and l.kind='refund'
      and (
        (l.reference_type='order' and l.reference_id=o.id::text)
        or l.idempotency_key='refund:'||o.id::text
        or (l.reference_type is null and l.note='استرجاع طلب #'||o.id and l.amount=o.price)
      )
  ) then raise exception 'ALREADY_REFUNDED'; end if;

  refund_key := 'refund:'||o.id::text;
  if exists(select 1 from public.ledger where idempotency_key=refund_key) then
    raise exception 'REFUND_LEDGER_EXISTS';
  end if;
  update public.profiles set balance=balance+o.price
    where id=o.user_id returning balance into new_balance;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(o.user_id,'refund',o.price,new_balance,'order',o.id::text,
      coalesce(p_note,'استرجاع طلب #'||o.id),refund_key);
  update public.orders set status='refunded',note=coalesce(p_note,note),updated_at=now() where id=o.id;
  perform public.log_admin('refund_order',jsonb_build_object('id',o.id,'amount',o.price,'note',left(coalesce(p_note,''),500)));
end $$;
revoke all on function public.refund_order(bigint,text) from public,anon;
grant execute on function public.refund_order(bigint,text) to authenticated;

-- Lock the order before the queue row so refunds and manual requeues serialize
-- in the same order and a requeue cannot race a completed refund.
create or replace function public.admin_requeue_provider_job(p_queue_id bigint,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare q public.provider_queue; o public.orders; target_order bigint; target_status text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if char_length(trim(coalesce(p_note,''))) < 8 then raise exception 'REVIEW_NOTE_REQUIRED'; end if;

  select order_id,status into target_order,target_status from public.provider_queue where id=p_queue_id;
  if not found then raise exception 'NO_JOB'; end if;
  if target_status not in ('manual_review','failed') then raise exception 'NOT_REQUEUEABLE'; end if;
  select * into o from public.orders where id=target_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  select * into q from public.provider_queue where id=p_queue_id for update;
  if not found or q.order_id<>o.id then raise exception 'NO_JOB'; end if;
  if q.status not in ('manual_review','failed') then raise exception 'NOT_REQUEUEABLE'; end if;
  if o.status not in ('processing','failed') then raise exception 'ORDER_NOT_REQUEUEABLE'; end if;

  update public.provider_queue set status='pending',attempts=0,available_at=now(),
    locked_at=null,lock_token=null,
    last_error='Manually requeued after verification: '||left(trim(p_note),1000),updated_at=now()
  where id=q.id;
  update public.orders set status='queued',last_error=null,updated_at=now() where id=o.id;
  perform public.log_admin('provider_job_requeued',
    jsonb_build_object('queue_id',q.id,'order_id',q.order_id,'note',left(trim(p_note),1000)));
end $$;
revoke all on function public.admin_requeue_provider_job(bigint,text) from public,anon;
grant execute on function public.admin_requeue_provider_job(bigint,text) to authenticated;

-- Normalize legacy/API fulfillment before the enqueue trigger observes the order.
create or replace function public.normalize_order_delivery_type()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  configured_type text;
  legacy_type text;
  configured_provider int;
begin
  if new.product_id is null then return new; end if;
  select p.delivery_type,p.fulfillment,p.provider_id
    into configured_type,legacy_type,configured_provider
    from public.products p where p.id=new.product_id for share;
  if not found then return new; end if;

  if configured_type in ('stock_codes','staff') then
    new.delivery_type:=configured_type;
  elsif configured_type='api' or legacy_type='api' then
    new.delivery_type:='api';
  else
    new.delivery_type:='manual';
  end if;

  if new.delivery_type='api' then
    new.provider_id:=coalesce(new.provider_id,configured_provider);
    if new.provider_id is null or not exists(
      select 1 from public.providers where id=new.provider_id and active
    ) then
      raise exception 'PROVIDER_UNAVAILABLE';
    end if;
    new.status:='queued';
  elsif new.delivery_type='stock_codes' then
    new.status:='processing';
  end if;
  return new;
end $$;
revoke all on function public.normalize_order_delivery_type() from public,anon,authenticated;
drop trigger if exists orders_normalize_delivery_type on public.orders;
create trigger orders_normalize_delivery_type before insert on public.orders
for each row execute function public.normalize_order_delivery_type();

-- Reserve exactly one available code per purchased unit. The order and wallet
-- debit are in the same transaction, so an inventory shortage rolls checkout back.
create or replace function public.fulfill_stock_code_order()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  code_ids bigint[];
  selected_count bigint;
  updated_count bigint;
begin
  if new.delivery_type is distinct from 'stock_codes' then return new; end if;
  if new.product_id is null or new.qty<1 then raise exception 'INVALID_STOCK_ORDER'; end if;
  if new.qty>100 then raise exception 'MAX_STOCK_ORDER_QTY'; end if;

  select array_agg(selected.id order by selected.id),count(*)
    into code_ids,selected_count
  from (
    select c.id from public.digital_codes c
    where c.product_id=new.product_id
      and c.variant_id is not distinct from new.variant_id
      and c.status='available'
    order by c.id
    limit new.qty
    for update skip locked
  ) selected;

  if coalesce(selected_count,0)<>new.qty then raise exception 'OUT_OF_STOCK'; end if;
  update public.digital_codes
    set status='sold',order_id=new.id,sold_at=now()
    where id=any(code_ids) and status='available';
  get diagnostics updated_count=row_count;
  if updated_count<>new.qty then raise exception 'OUT_OF_STOCK'; end if;

  update public.orders
    set status='completed',fulfilled_at=now(),updated_at=now()
    where id=new.id;
  return new;
end $$;
revoke all on function public.fulfill_stock_code_order() from public,anon,authenticated;
drop trigger if exists orders_fulfill_stock_code on public.orders;
create trigger orders_fulfill_stock_code after insert on public.orders
for each row execute function public.fulfill_stock_code_order();

-- Customers can read only sold codes attached to their own orders.
drop policy if exists digital_codes_customer_delivered_read on public.digital_codes;
create policy digital_codes_customer_delivered_read on public.digital_codes
  for select to authenticated
  using (
    status='sold'
    and exists (
      select 1 from public.orders o
      where o.id=digital_codes.order_id and o.user_id=auth.uid()
    )
  );
grant select on public.digital_codes to authenticated;

create or replace function public.admin_stock_code_inventory()
returns table (
  product_id int,
  product_name text,
  variant_id bigint,
  variant_name text,
  available_count bigint,
  sold_count bigint
)
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('products.manage') then raise exception 'FORBIDDEN'; end if;

  return query
  with inventory as (
    select c.product_id,c.variant_id,
      count(*) filter (where c.status='available') as available_count,
      count(*) filter (where c.status='sold') as sold_count
    from public.digital_codes c
    group by c.product_id,c.variant_id
  ), stock_options as (
    select p.id as product_id,p.name as product_name,v.id as variant_id,v.name_ar as variant_name
    from public.products p
    join public.product_variants v on v.product_id=p.id
    where p.delivery_type='stock_codes'
    union all
    select p.id,p.name,null::bigint,'المنتج'::text
    from public.products p
    where p.delivery_type='stock_codes'
      and not exists(select 1 from public.product_variants v where v.product_id=p.id)
    union all
    select p.id,p.name,null::bigint,'المنتج الأساسي'::text
    from public.products p
    join inventory i on i.product_id=p.id and i.variant_id is null
    where p.delivery_type='stock_codes'
      and exists(select 1 from public.product_variants v where v.product_id=p.id)
  )
  select s.product_id,s.product_name,s.variant_id,s.variant_name,
    coalesce(i.available_count,0),coalesce(i.sold_count,0)
  from stock_options s
  left join inventory i
    on i.product_id=s.product_id and i.variant_id is not distinct from s.variant_id
  order by s.product_name,s.variant_name;
end $$;
revoke all on function public.admin_stock_code_inventory() from public,anon;
grant execute on function public.admin_stock_code_inventory() to authenticated;

commit;


-- ===== SOURCE: 021_legacy_rpc_security_hardening.sql =====
-- Retire obsolete financial/order RPCs and normalize SECURITY DEFINER paths.
-- Apply only after reviewing the target database migration history.
begin;

-- These RPCs have no call sites in the current application. New flows use the
-- versioned, permission-checked RPCs documented in the release audit.
revoke all on function public.place_order(int,text,int)
  from public, anon, authenticated, service_role;
revoke all on function public.place_order_v2(int,bigint,text,int,text)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_topup(int,text,numeric,text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_review_topup(bigint,boolean,text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_set_order(bigint,text,text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_adjust_balance(uuid,numeric,text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_set_user(uuid,boolean,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_stats()
  from public, anon, authenticated, service_role;

-- Stock-code fulfillment now happens atomically in the order trigger from
-- migration 020; no application call site uses this older reservation RPC.
revoke all on function public.reserve_digital_code(int,bigint,bigint)
  from public, anon, authenticated, service_role;

-- The generic logger must not be callable directly: otherwise callers could
-- forge arbitrary admin_log rows. Provider actions use a narrowly scoped RPC.
revoke all on function public.log_admin(text,jsonb)
  from public, anon, authenticated, service_role;

-- These helpers are invoked by triggers or other database functions only.
revoke all on function public.refresh_customer_vip(uuid)
  from public, anon, authenticated, service_role;

do $$
declare
  trigger_function record;
  definer_function record;
begin
  for trigger_function in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
  loop
    execute format(
      'revoke all on function %I.%I(%s) from public, anon, authenticated, service_role',
      trigger_function.nspname, trigger_function.proname, trigger_function.arguments
    );
  end loop;

  -- Keep untrusted schemas and temporary objects out of every definer's name
  -- resolution path. Existing function bodies use schema-qualified objects.
  for definer_function in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prosecdef
  loop
    execute format(
      'alter function %I.%I(%s) set search_path = pg_catalog, pg_temp',
      definer_function.nspname, definer_function.proname, definer_function.arguments
    );
  end loop;
end
$$;

-- Provider audit events are constrained by action, provider existence and the
-- caller's database permission; the caller identity is always auth.uid().
create or replace function public.admin_log_provider_action(
  p_action text,
  p_details jsonb
) returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if p_action is null or p_action not in (
    'provider_created',
    'provider_updated',
    'provider_enabled',
    'provider_disabled',
    'provider_connection_tested'
  ) then
    raise exception 'BAD_ACTION';
  end if;
  if p_details is null or octet_length(p_details::text) > 8192 then
    raise exception 'BAD_DETAILS';
  end if;
  p_details := p_details - 'actor';
  if jsonb_typeof(p_details) is distinct from 'object'
     or coalesce(p_details->>'provider_id', '') !~ '^[1-9][0-9]{0,9}$'
     or not exists (
       select 1 from public.providers p
       where p.id::text = p_details->>'provider_id'
     ) then
    raise exception 'BAD_DETAILS';
  end if;
  if p_action in ('provider_created', 'provider_updated') then
    if jsonb_typeof(p_details->'code') is distinct from 'string'
       or char_length(p_details->>'code') not between 2 and 30
       or p_details->>'code' !~ '^[a-z0-9_]+$'
       or not exists (
         select 1 from public.providers p
         where p.id::text = p_details->>'provider_id'
           and p.code = p_details->>'code'
       )
       or exists (
         select 1 from jsonb_object_keys(p_details) as item(key)
         where key not in ('provider_id', 'code')
       ) then
      raise exception 'BAD_DETAILS';
    end if;
  elsif p_action in ('provider_enabled', 'provider_disabled') then
    if p_details - 'provider_id' <> '{}'::jsonb then raise exception 'BAD_DETAILS'; end if;
  else
    if jsonb_typeof(p_details->'ok') is distinct from 'boolean'
       or (p_details ? 'http_status'
           and jsonb_typeof(p_details->'http_status') not in ('number', 'null'))
       or p_details - array['provider_id', 'ok', 'http_status'] <> '{}'::jsonb then
      raise exception 'BAD_DETAILS';
    end if;
  end if;

  insert into public.admin_log(admin_id, action, details)
  values (auth.uid(), p_action, p_details);
end
$$;
revoke all on function public.admin_log_provider_action(text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_log_provider_action(text,jsonb)
  to authenticated;

commit;


-- ===== SOURCE: 022_dynamic_checkout_recipient.sql =====
-- TAIM STORE · Dynamic checkout recipient snapshot
-- Additive staging migration: adds place_order_v4 with server snapshots for dynamic fields.
-- It does not replace place_order_v3 and does not alter existing order history.
begin;

create or replace function public.place_order_v4(
  p_product int,
  p_variant bigint,
  p_target text,
  p_qty int,
  p_idem text,
  p_currency text default 'USD',
  p_recipient jsonb default '{}'::jsonb
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=auth.uid();
  pf public.profiles;
  pr public.products;
  v public.product_variants;
  oid bigint;
  q int;
  unit_base numeric(18,6);
  base_total numeric(18,6);
  discount_pct numeric(5,2):=0;
  discount_total numeric(18,6):=0;
  final_usd numeric(18,6);
  exchange numeric(18,6):=1;
  final_local numeric(18,6);
  current_vip smallint:=1;
  current_wholesale boolean:=false;
  order_status text;
  idem_ledger text;
  recipient jsonb:=coalesce(p_recipient,'{}'::jsonb);
  key text;
  value text;
  cfg jsonb;
  cfg_key text;
  cfg_pattern text;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  if p_currency not in ('USD','SYP') then raise exception 'UNSUPPORTED_CURRENCY'; end if;
  if jsonb_typeof(recipient) <> 'object' then raise exception 'BAD_RECIPIENT'; end if;

  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then
    raise exception 'MAINT';
  end if;

  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;

  select * into pr from public.products
   where id=p_product and active and not coalesce(is_archived,false);
  if not found then raise exception 'NO_PRODUCT'; end if;
  if p_target is null or char_length(p_target)<1 or char_length(p_target)>64 then raise exception 'BAD_TARGET'; end if;
  if char_length(coalesce(pr.target_regex,''))>0 and p_target !~ pr.target_regex then
    raise exception 'BAD_TARGET';
  end if;

  for key in select jsonb_object_keys(recipient) loop
    value:=recipient->>key;
    if char_length(key)>64 or char_length(value)>64 then raise exception 'BAD_RECIPIENT'; end if;
  end loop;

  for cfg in select jsonb_array_elements(coalesce(pr.required_fields,'[]'::jsonb)) loop
    cfg_key:=cfg->>'key';
    if cfg_key is null or char_length(cfg_key)>64 then raise exception 'BAD_FIELD_CONFIG'; end if;
    value:=recipient->>cfg_key;
    if value is null or char_length(trim(value))=0 then raise exception 'MISSING_REQUIRED_FIELD'; end if;
    cfg_pattern:=cfg->>'pattern';
    if cfg_pattern is not null and char_length(cfg_pattern)<=250 and value !~ cfg_pattern then
      raise exception 'BAD_FIELD_VALUE';
    end if;
  end loop;

  if p_variant is not null then
    select * into v from public.product_variants
     where id=p_variant and product_id=pr.id and active;
    if not found then raise exception 'NO_VARIANT'; end if;
    q:=coalesce(p_qty,1);
    if q<1 or q>100 then raise exception 'BAD_QTY'; end if;
    unit_base:=v.price;
  else
    q:=p_qty;
    if q is null or q<pr.min_qty or q>pr.max_qty then raise exception 'BAD_QTY'; end if;
    unit_base:=pr.unit_price;
  end if;

  select coalesce(p.vip_level,1),coalesce(p.is_wholesale,false)
    into current_vip,current_wholesale
    from public.profiles p where p.id=uid;
  current_vip:=greatest(1,least(6,coalesce(current_vip,1)));
  if current_vip=6 and not current_wholesale then current_vip:=5; end if;
  select coalesce(vl.discount_percent,0) into discount_pct
    from public.vip_levels vl
   where vl.level=current_vip and vl.enabled
     and (not vl.wholesale_only or current_wholesale);
  discount_pct:=coalesce(discount_pct,0);
  if exists(select 1 from public.vip_product_exclusions x
             where x.level=current_vip and x.product_id=pr.id) then discount_pct:=0; end if;

  base_total:=round(unit_base*q,6);
  discount_total:=round(base_total*discount_pct/100,6);
  final_usd:=round(base_total-discount_total,3);
  if not exists(select 1 from public.supported_currencies c where c.code=p_currency and c.enabled) then
    raise exception 'CURRENCY_DISABLED';
  end if;
  if p_currency='SYP' then
    select er.rate into exchange from public.exchange_rates er
     where er.base_currency='USD' and er.quote_currency='SYP'
     order by er.effective_at desc,er.id desc limit 1;
    if exchange is null or exchange<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
  end if;
  final_local:=case when p_currency='SYP' then round(final_usd*exchange,0) else final_usd end;
  if pf.balance<final_usd then raise exception 'LOW_BALANCE'; end if;
  if (select count(*) from public.orders where user_id=uid and created_at>now()-interval '1 minute')>=10 then
    raise exception 'RATE';
  end if;

  update public.profiles set balance=balance-final_usd where id=uid;
  order_status:=case when pr.fulfillment='api'
    and exists(select 1 from public.providers where id=pr.provider_id and active)
    then 'queued' else 'processing' end;

  insert into public.orders(
    user_id,product_id,product_name,target,recipient,qty,price,cost,profit,status,
    idempotency_key,delivery_type,variant_id,provider_id,
    currency_code,exchange_rate_snapshot,vip_level_snapshot,vip_discount_amount,
    vip_discount_percent,base_amount_usd,final_amount_usd,currency_amount
  ) values (
    uid,pr.id,pr.name||case when p_variant is not null then ' · '||v.name_ar else '' end,
    p_target,recipient,q,round(final_usd,3),
    round(q*case when p_variant is not null then coalesce(v.cost_price,0) else coalesce(pr.cost_price,0) end,3),
    round(final_usd-(q*case when p_variant is not null then coalesce(v.cost_price,0) else coalesce(pr.cost_price,0) end),3),
    order_status,p_idem,coalesce(pr.delivery_type,pr.fulfillment),p_variant,pr.provider_id,
    p_currency,exchange,current_vip,round(discount_total,6),discount_pct,
    base_total,final_usd,final_local
  ) returning id into oid;

  insert into public.order_items(
    order_id,product_id,variant_id,product_name,qty,unit_price,total,
    currency_code,exchange_rate_snapshot,vip_discount_percent
  ) values (
    oid,pr.id,p_variant,pr.name||case when p_variant is not null then ' · '||v.name_ar else '' end,
    q,round(final_usd/nullif(q,0),6),round(final_usd,3),p_currency,exchange,discount_pct
  );

  idem_ledger:='order:'||oid;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
  values(uid,'order',-round(final_usd,3),round(pf.balance-final_usd,3),'order',oid::text,
         'طلب #'||oid||' · '||pr.name,idem_ledger);
  return oid;
end $$;

revoke all on function public.place_order_v4(int,bigint,text,int,text,text,jsonb) from public,anon;
grant execute on function public.place_order_v4(int,bigint,text,int,text,text,jsonb) to authenticated;

commit;


-- ===== SOURCE: 023_explicit_purchase_models.sql =====
-- TAIM STORE · Explicit purchase model per product
-- Additive migration; existing products are classified conservatively.
begin;

alter table public.products
  add column if not exists purchase_model text not null default 'manual_quantity_with_id';

update public.products p
set purchase_model = case
  when p.delivery_type = 'stock_codes' then 'instant_purchase'
  when exists (select 1 from public.product_variants v where v.product_id = p.id) then 'fixed_packages_with_id'
  else 'manual_quantity_with_id'
end;

alter table public.products
  drop constraint if exists products_purchase_model_check;

alter table public.products
  add constraint products_purchase_model_check
  check (purchase_model in ('fixed_packages_with_id','instant_purchase','manual_quantity_with_id'));

commit;


-- ===== SOURCE: 024_provider_status_polling.sql =====
-- TAIM STORE · Provider asynchronous status polling
-- Adds bounded polling for providers that acknowledge an order before fulfillment.
begin;

alter table public.provider_queue
  add column if not exists poll_attempts int not null default 0 check (poll_attempts >= 0),
  add column if not exists max_poll_attempts int not null default 20 check (max_poll_attempts between 1 and 100);

create or replace function public.defer_provider_job(
  p_queue_id bigint,
  p_lock_token uuid,
  p_external_ref text,
  p_delay_seconds int default 30
) returns text
language plpgsql security definer set search_path=public as $$
declare q public.provider_queue; next_state text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select * into q from public.provider_queue
   where id=p_queue_id and status='processing' and lock_token=p_lock_token
   for update;
  if not found then raise exception 'STALE_LOCK'; end if;
  if nullif(trim(coalesce(p_external_ref,'')),'') is null then raise exception 'PROVIDER_REFERENCE_REQUIRED'; end if;

  if q.poll_attempts >= q.max_poll_attempts then
    next_state := 'manual_review';
    update public.provider_queue
      set status=next_state, external_ref=left(p_external_ref,200),
          last_error='Provider polling limit reached; verify final status manually.',
          locked_at=null,lock_token=null,updated_at=now()
      where id=q.id;
    update public.orders set status='processing',
      last_error='Manual review required: provider polling limit reached.',updated_at=now()
      where id=q.order_id and status in ('queued','sending','processing');
  else
    next_state := 'retry';
    update public.provider_queue
      set status=next_state, external_ref=left(p_external_ref,200),
          poll_attempts=poll_attempts+1,
          available_at=now()+make_interval(secs=>greatest(5,least(coalesce(p_delay_seconds,30),3600))),
          locked_at=null,lock_token=null,last_error='Provider order accepted; awaiting final status.',
          updated_at=now()
      where id=q.id;
    update public.orders set status='queued',
      last_error='Provider accepted the order; fulfillment status is pending.',updated_at=now()
      where id=q.order_id and status in ('queued','sending','processing');
  end if;
  return next_state;
end $$;

revoke all on function public.defer_provider_job(bigint,uuid,text,int) from public,anon,authenticated;
grant execute on function public.defer_provider_job(bigint,uuid,text,int) to service_role;

commit;


-- ===== SOURCE: 025_banner_duration_control.sql =====
begin;

alter table public.banners
  add column if not exists duration_seconds int not null default 5
  check (duration_seconds between 2 and 30);

commit;


-- ===== SOURCE: 026_provider_catalog_audit.sql =====
-- Extend provider audit action allowlist for catalog synchronization.
begin;

create or replace function public.admin_log_provider_action(
  p_action text,
  p_details jsonb
) returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if p_action is null or p_action not in (
    'provider_created',
    'provider_updated',
    'provider_enabled',
    'provider_disabled',
    'provider_connection_tested',
    'provider_catalog_synced'
  ) then
    raise exception 'BAD_ACTION';
  end if;
  if p_details is null or octet_length(p_details::text) > 8192 then
    raise exception 'BAD_DETAILS';
  end if;
  p_details := p_details - 'actor';
  if jsonb_typeof(p_details) is distinct from 'object'
     or coalesce(p_details->>'provider_id', '') !~ '^[1-9][0-9]{0,9}$'
     or not exists (
       select 1 from public.providers p
       where p.id::text = p_details->>'provider_id'
     ) then
    raise exception 'BAD_DETAILS';
  end if;
  if p_action in ('provider_created', 'provider_updated') then
    if jsonb_typeof(p_details->'code') is distinct from 'string'
       or char_length(p_details->>'code') not between 2 and 30
       or p_details->>'code' !~ '^[a-z0-9_]+$'
       or not exists (
         select 1 from public.providers p
         where p.id::text = p_details->>'provider_id'
           and p.code = p_details->>'code'
       )
       or exists (
         select 1 from jsonb_object_keys(p_details) as item(key)
         where key not in ('provider_id', 'code')
       ) then
      raise exception 'BAD_DETAILS';
    end if;
  elsif p_action in ('provider_enabled', 'provider_disabled') then
    if p_details - 'provider_id' <> '{}'::jsonb then raise exception 'BAD_DETAILS'; end if;
  elsif p_action = 'provider_catalog_synced' then
    if jsonb_typeof(p_details->'products_count') is distinct from 'number'
       or (p_details->>'products_count')::numeric not between 1 and 5000
       or p_details - array['provider_id', 'products_count'] <> '{}'::jsonb then
      raise exception 'BAD_DETAILS';
    end if;
  else
    if jsonb_typeof(p_details->'ok') is distinct from 'boolean'
       or (p_details ? 'http_status'
           and jsonb_typeof(p_details->'http_status') not in ('number', 'null'))
       or p_details - array['provider_id', 'ok', 'http_status'] <> '{}'::jsonb then
      raise exception 'BAD_DETAILS';
    end if;
  end if;

  insert into public.admin_log(admin_id, action, details)
  values (auth.uid(), p_action, p_details);
end
$$;
revoke all on function public.admin_log_provider_action(text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_log_provider_action(text,jsonb)
  to authenticated;

commit;
