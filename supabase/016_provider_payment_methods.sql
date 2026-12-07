-- TAIM STORE Phase 19: configurable provider-backed wallet payment methods.
-- Additive only. Existing manual payment methods and top-up records are preserved.
begin;

alter table public.topup_methods
  add column if not exists provider_id int references public.providers(id) on delete set null,
  add column if not exists payment_config jsonb not null default '{}'::jsonb;

alter table public.topups
  add column if not exists provider_id int references public.providers(id) on delete set null,
  add column if not exists provider_ref text,
  add column if not exists payment_url text;

create unique index if not exists topups_provider_reference_uq
  on public.topups(provider_id, provider_ref)
  where provider_id is not null and provider_ref is not null;

-- Staff permissions must be sufficient to configure the payment/provider records they manage.
drop policy if exists topup_methods_manage_permission on public.topup_methods;
create policy topup_methods_manage_permission on public.topup_methods for all to authenticated
  using (public.has_permission('payments.review')) with check (public.has_permission('payments.review'));
drop policy if exists providers_manage_permission on public.providers;
create policy providers_manage_permission on public.providers for all to authenticated
  using (public.has_permission('providers.manage')) with check (public.has_permission('providers.manage'));
drop policy if exists providers_select_for_products on public.providers;
create policy providers_select_for_products on public.providers for select to authenticated
  using (public.has_permission('products.manage'));
drop policy if exists providers_select_for_payments on public.providers;
create policy providers_select_for_payments on public.providers for select to authenticated
  using (public.has_permission('payments.review'));
drop policy if exists provider_products_select_for_products on public.provider_products;
create policy provider_products_select_for_products on public.provider_products for select to authenticated
  using (public.has_permission('products.manage'));

create table if not exists public.deposit_webhook_events (
  id bigserial primary key,
  provider_id int not null references public.providers(id) on delete restrict,
  event_id text not null,
  topup_id bigint references public.topups(id) on delete restrict,
  received_at timestamptz not null default now(),
  unique(provider_id,event_id)
);
alter table public.deposit_webhook_events enable row level security;
revoke all on public.deposit_webhook_events from anon, authenticated;
grant all on public.deposit_webhook_events to service_role;

-- Creates a pending top-up only after the external provider has returned a payment reference and URL.
create or replace function public.submit_automatic_topup(
  p_user_id uuid, p_method int, p_amount numeric, p_idem text, p_provider_ref text, p_payment_url text
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=p_user_id; pf public.profiles; m public.topup_methods;
  tid bigint; credit_usd numeric(14,3); rate numeric(18,6):=1; txn_value text;
begin
  -- This RPC is service-role only. The client cannot invent a provider reference or payment URL.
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
    credit_usd:=round(p_amount/rate,3);
  else
    credit_usd:=round(p_amount,3);
  end if;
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

-- Only the trusted webhook route (service role) can settle provider-backed deposits.
create or replace function public.complete_automatic_topup(
  p_provider_id int, p_provider_ref text, p_event_id text, p_amount numeric, p_currency text
) returns bigint
language plpgsql security definer set search_path=public as $$
declare t public.topups; new_balance numeric(14,3); event_row bigint; original_topup_id bigint;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
  if p_provider_id is null or p_provider_ref is null or p_event_id is null or char_length(p_event_id) not between 1 and 200 then raise exception 'BAD_EVENT'; end if;
  select * into t from public.topups where provider_id=p_provider_id and provider_ref=p_provider_ref for update;
  if not found then raise exception 'TOPUP_NOT_FOUND'; end if;
  insert into public.deposit_webhook_events(provider_id,event_id,topup_id)
    values(p_provider_id,p_event_id,t.id) on conflict(provider_id,event_id) do nothing returning id into event_row;
  if event_row is null then
    select topup_id into original_topup_id from public.deposit_webhook_events where provider_id=p_provider_id and event_id=p_event_id;
    return original_topup_id;
  end if;
  if t.status='approved' then return t.id; end if;
  if t.status<>'pending' then raise exception 'TOPUP_NOT_PENDING'; end if;
  if round(coalesce(p_amount,-1),3)<>round(t.amount,3) or upper(coalesce(p_currency,''))<>upper(t.currency_code) then raise exception 'PAYMENT_AMOUNT_MISMATCH'; end if;
  if exists(select 1 from public.ledger where idempotency_key='topup:'||t.id::text) then raise exception 'TOPUP_LEDGER_EXISTS'; end if;
  update public.profiles set balance=balance+t.credit where id=t.user_id returning balance into new_balance;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  update public.topups set status='approved',reviewed_at=now(),note='تم تأكيد الدفع تلقائياً من Webhook موثّق' where id=t.id;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(t.user_id,'topup',t.credit,new_balance,'topup',t.id::text,'إيداع API #'||t.id,'topup:'||t.id::text);
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
    values(t.user_id,'success','تم تأكيد الإيداع','Deposit confirmed','تمت إضافة '||t.credit||' USD إلى محفظتك.','Your wallet was credited with '||t.credit||' USD.','/account/wallet');
  return t.id;
end $$;
revoke all on function public.complete_automatic_topup(int,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public.complete_automatic_topup(int,text,text,numeric,text) to service_role;

commit;
