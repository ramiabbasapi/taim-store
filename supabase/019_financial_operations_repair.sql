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
