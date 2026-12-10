-- TAIM STORE clean schema / 4 of 4
-- Administrative RPCs, wallet operations, deposits, withdrawals and controlled bootstrap.
alter table public.topups add column exchange_rate_snapshot numeric(24,10) not null default 1 check(exchange_rate_snapshot>0);
create unique index topups_method_txn_unique on public.topups(method_id,txn) where txn<>'';

create or replace function public.is_admin()
returns boolean language sql stable security invoker
set search_path=pg_catalog,public,private
as $$ select private.is_admin() $$;
create or replace function public.has_permission(p_code text)
returns boolean language sql stable security invoker
set search_path=pg_catalog,public,private
as $$ select private.has_permission(p_code) $$;
revoke all on function public.is_admin() from public,anon;
revoke all on function public.has_permission(text) from public,anon;
grant execute on function public.is_admin() to authenticated,service_role;
grant execute on function public.has_permission(text) to authenticated,service_role;

create or replace function public.bootstrap_first_admin(p_user_id uuid)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if current_user not in ('postgres','service_role','supabase_admin') then raise exception 'service role required'; end if;
 if exists(select 1 from public.profiles where is_admin) then raise exception 'an administrator already exists'; end if;
 update public.profiles set is_admin=true where id=p_user_id;
 if not found then raise exception 'profile not found'; end if;
 insert into public.user_roles(user_id,role_id,granted_by)
 select p_user_id,id,p_user_id from public.roles where code='super_admin'
 on conflict do nothing;
end $$;
revoke all on function public.bootstrap_first_admin(uuid) from public,anon,authenticated;
grant execute on function public.bootstrap_first_admin(uuid) to service_role;

create or replace function public.admin_adjust_balance(p_user uuid,p_amount numeric,p_note text,p_idempotency_key text)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare v_profile public.profiles%rowtype; v_new numeric(18,2); v_kind text;
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 if p_amount=0 or p_idempotency_key is null or length(trim(p_idempotency_key))<12 then raise exception 'amount and idempotency key are required'; end if;
 select * into v_profile from public.profiles where id=p_user for update;
 if not found then raise exception 'user not found'; end if;
 if exists(select 1 from public.ledger where user_id=p_user and idempotency_key=p_idempotency_key) then
   return jsonb_build_object('status','already_applied','balance',v_profile.balance);
 end if;
 v_new:=v_profile.balance+p_amount;
 if v_new<0 then raise exception 'insufficient balance for debit'; end if;
 v_kind:=case when p_amount>0 then 'admin_credit' else 'admin_debit' end;
 update public.profiles set balance=v_new where id=p_user;
 insert into public.ledger(user_id,kind,amount,currency_code,balance_after,note,reference_type,reference_id,idempotency_key)
 values(p_user,v_kind,p_amount,'USD',v_new,p_note,'admin_adjustment',p_idempotency_key,p_idempotency_key);
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'balance_adjustment',jsonb_build_object('user_id',p_user,'amount',p_amount,'note',p_note,'idempotency_key',p_idempotency_key));
 return jsonb_build_object('status','applied','balance',v_new);
end $$;
revoke all on function public.admin_adjust_balance(uuid,numeric,text,text) from public,anon;
grant execute on function public.admin_adjust_balance(uuid,numeric,text,text) to authenticated,service_role;

create or replace function public.submit_topup(p_method integer,p_txn text,p_amount numeric,p_image text default null)
returns bigint language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare v_uid uuid:=auth.uid(); v_method public.topup_methods%rowtype; v_id bigint;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if p_amount is null or p_amount<=0 or coalesce(trim(p_txn),'')='' then raise exception 'valid transaction reference and amount required'; end if;
 select * into v_method from public.topup_methods where id=p_method and active;
 if not found then raise exception 'payment method unavailable'; end if;
 if p_amount<v_method.min_amount or (v_method.max_amount is not null and p_amount>v_method.max_amount) then raise exception 'amount outside method limits'; end if;
 insert into public.topups(user_id,method_id,method_name,txn,amount,credit,currency_code,image_path,proof_url,status,idempotency_key)
 values(v_uid,p_method,v_method.name,trim(p_txn),p_amount,p_amount,v_method.currency_code,p_image,p_image,'pending','topup:'||v_uid::text||':'||trim(p_txn))
 returning id into v_id;
 return v_id;
exception when unique_violation then
 raise exception 'this transaction reference has already been submitted';
end $$;
revoke all on function public.submit_topup(integer,text,numeric,text) from public,anon;
grant execute on function public.submit_topup(integer,text,numeric,text) to authenticated,service_role;

create or replace function public.admin_review_topup_v2(p_id bigint,p_approve boolean,p_note text default null)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare v_topup public.topups%rowtype; v_profile public.profiles%rowtype; v_rate numeric(24,10); v_credit numeric(18,2);
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 select * into v_topup from public.topups where id=p_id for update;
 if not found then raise exception 'topup not found'; end if;
 if v_topup.status='completed' then return jsonb_build_object('status','already_completed','topup_id',p_id); end if;
 if v_topup.status not in ('pending','under_review','processing') then raise exception 'topup is not reviewable'; end if;
 if not p_approve then
   update public.topups set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),note=coalesce(p_note,note) where id=p_id;
   return jsonb_build_object('status','rejected','topup_id',p_id);
 end if;
 if v_topup.currency_code='USD' then v_rate:=1;
 else
   select rate into v_rate from public.exchange_rates where base_currency='USD' and quote_currency=v_topup.currency_code and effective_at<=now() order by effective_at desc limit 1;
   if v_rate is null then raise exception 'exchange rate unavailable for %',v_topup.currency_code; end if;
 end if;
 v_credit:=round(v_topup.amount/v_rate,2);
 select * into v_profile from public.profiles where id=v_topup.user_id for update;
 update public.profiles set balance=balance+v_credit where id=v_topup.user_id;
 insert into public.ledger(user_id,kind,amount,currency_code,balance_after,note,reference_type,reference_id,idempotency_key)
 values(v_topup.user_id,'deposit',v_credit,'USD',v_profile.balance+v_credit,coalesce(p_note,'Deposit approved'),'topup',p_id::text,'topup-credit:'||p_id::text)
 on conflict(user_id,idempotency_key) do nothing;
 update public.topups set status='completed',credit=v_credit,exchange_rate_snapshot=v_rate,reviewed_by=auth.uid(),reviewed_at=now(),note=coalesce(p_note,note) where id=p_id;
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'topup_approved',jsonb_build_object('topup_id',p_id,'credited_usd',v_credit));
 return jsonb_build_object('status','completed','topup_id',p_id,'credited_usd',v_credit);
end $$;
revoke all on function public.admin_review_topup_v2(bigint,boolean,text) from public,anon;
grant execute on function public.admin_review_topup_v2(bigint,boolean,text) to authenticated,service_role;

create or replace function public.admin_review_topup(p_id bigint,p_ok boolean,p_note text default null)
returns jsonb language sql security invoker
set search_path=pg_catalog,public
as $$ select public.admin_review_topup_v2(p_id,p_ok,p_note) $$;
revoke all on function public.admin_review_topup(bigint,boolean,text) from public,anon;
grant execute on function public.admin_review_topup(bigint,boolean,text) to authenticated,service_role;

create or replace function public.request_withdrawal(p_amount numeric,p_method text,p_account text)
returns bigint language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare v_uid uuid:=auth.uid(); v_profile public.profiles%rowtype; v_id bigint; v_balance numeric(18,2);
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if p_amount is null or p_amount<=0 or coalesce(trim(p_method),'')='' or coalesce(trim(p_account),'')='' then raise exception 'valid withdrawal details required'; end if;
 select * into v_profile from public.profiles where id=v_uid for update;
 if not found or v_profile.banned or v_profile.frozen then raise exception 'account is unavailable'; end if;
 if v_profile.balance<p_amount then raise exception 'insufficient balance'; end if;
 v_balance:=v_profile.balance-p_amount;
 update public.profiles set balance=v_balance where id=v_uid;
 insert into public.withdrawals(user_id,amount,currency_code,method,account_info,status)
 values(v_uid,p_amount,'USD',trim(p_method),trim(p_account),'pending') returning id into v_id;
 insert into public.ledger(user_id,kind,amount,currency_code,balance_after,note,reference_type,reference_id,idempotency_key)
 values(v_uid,'withdrawal',-p_amount,'USD',v_balance,'Withdrawal request','withdrawal',v_id::text,'withdrawal-debit:'||v_id::text);
 return v_id;
end $$;
revoke all on function public.request_withdrawal(numeric,text,text) from public,anon;
grant execute on function public.request_withdrawal(numeric,text,text) to authenticated,service_role;

create or replace function public.admin_review_withdrawal(p_id bigint,p_status text,p_note text default null)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare v_withdrawal public.withdrawals%rowtype; v_profile public.profiles%rowtype;
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 if p_status not in ('approved','processing','completed','rejected') then raise exception 'invalid withdrawal status'; end if;
 select * into v_withdrawal from public.withdrawals where id=p_id for update;
 if not found then raise exception 'withdrawal not found'; end if;
 if v_withdrawal.status='rejected' then return jsonb_build_object('status','already_rejected','withdrawal_id',p_id); end if;
 if v_withdrawal.status='completed' then raise exception 'completed withdrawal cannot be changed'; end if;
 if p_status='rejected' then
   select * into v_profile from public.profiles where id=v_withdrawal.user_id for update;
   update public.profiles set balance=balance+v_withdrawal.amount where id=v_withdrawal.user_id;
   insert into public.ledger(user_id,kind,amount,currency_code,balance_after,note,reference_type,reference_id,idempotency_key)
   values(v_withdrawal.user_id,'refund',v_withdrawal.amount,'USD',v_profile.balance+v_withdrawal.amount,coalesce(p_note,'Withdrawal rejected; funds returned'),'withdrawal_refund',p_id::text,'withdrawal-refund:'||p_id::text)
   on conflict(user_id,idempotency_key) do nothing;
 end if;
 update public.withdrawals set status=p_status,note=coalesce(p_note,note),reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'withdrawal_status_changed',jsonb_build_object('withdrawal_id',p_id,'status',p_status));
 return jsonb_build_object('status',p_status,'withdrawal_id',p_id);
end $$;
revoke all on function public.admin_review_withdrawal(bigint,text,text) from public,anon;
grant execute on function public.admin_review_withdrawal(bigint,text,text) to authenticated,service_role;

create or replace function public.cancel_checkout(p_order_id bigint)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public
as $$
declare v_uid uuid:=auth.uid(); v_order public.orders%rowtype;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 select * into v_order from public.orders where id=p_order_id and user_id=v_uid for update;
 if not found then raise exception 'order not found'; end if;
 if v_order.status<>'pending_confirmation' then raise exception 'only unconfirmed orders can be cancelled'; end if;
 update public.orders set status='cancelled' where id=p_order_id;
 return jsonb_build_object('order_id',p_order_id,'status','cancelled');
end $$;
revoke all on function public.cancel_checkout(bigint) from public,anon;
grant execute on function public.cancel_checkout(bigint) to authenticated,service_role;

create or replace function public.place_order_v3(p_product integer,p_variant bigint,p_target text,p_qty integer,p_idem text,p_currency text default 'USD')
returns jsonb language sql security invoker
set search_path=pg_catalog,public
as $$
 select public.create_checkout_intent(p_product::bigint,p_variant,null,p_target,p_qty,p_idem,p_currency,'{}'::jsonb)
$$;
revoke all on function public.place_order_v3(integer,bigint,text,integer,text,text) from public,anon;
grant execute on function public.place_order_v3(integer,bigint,text,integer,text,text) to authenticated,service_role;

create or replace function public.quote_product_price(p_product bigint,p_currency text default 'USD')
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,private
as $$
declare v_product public.products%rowtype; v_rate numeric(24,10); v_discount numeric(6,3):=0;
begin
 select * into v_product from public.products where id=p_product and active and not is_archived;
 if not found then raise exception 'product unavailable'; end if;
 if p_currency='USD' then v_rate:=1;
 else select rate into v_rate from public.exchange_rates where base_currency='USD' and quote_currency=p_currency and effective_at<=now() order by effective_at desc limit 1;
 end if;
 if v_rate is null then raise exception 'exchange rate unavailable'; end if;
 select coalesce(discount_percent,0) into v_discount from public.vip_levels where level=coalesce((select vip_level from public.profiles where id=auth.uid()),1) and enabled;
 return jsonb_build_object('product_id',v_product.id,'unit_price',v_product.unit_price,'currency',p_currency,'exchange_rate',v_rate,'vip_discount_percent',coalesce(v_discount,0),'display_unit_price',round(v_product.unit_price*(1-coalesce(v_discount,0)/100)*v_rate,4));
end $$;
revoke all on function public.quote_product_price(bigint,text) from public,anon;
grant execute on function public.quote_product_price(bigint,text) to authenticated;

create or replace function public.admin_assign_role(p_user uuid,p_role text,p_grant boolean)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare v_role bigint;
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 select id into v_role from public.roles where code=p_role;
 if v_role is null then raise exception 'role not found'; end if;
 if p_role='super_admin' and not exists(
   select 1 from public.user_roles ur join public.roles r on r.id=ur.role_id
   where ur.user_id=auth.uid() and r.code='super_admin'
 ) then raise exception 'super admin permission required'; end if;
 if p_grant then insert into public.user_roles(user_id,role_id,granted_by) values(p_user,v_role,auth.uid()) on conflict do nothing;
 else delete from public.user_roles where user_id=p_user and role_id=v_role; end if;
end $$;
revoke all on function public.admin_assign_role(uuid,text,boolean) from public,anon;
grant execute on function public.admin_assign_role(uuid,text,boolean) to authenticated,service_role;

create or replace function public.admin_set_customer_vip(p_user uuid,p_level smallint,p_wholesale boolean default false,p_note text default null)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 if p_level not between 1 and 6 or not exists(select 1 from public.vip_levels where level=p_level and enabled) then raise exception 'VIP level unavailable'; end if;
 update public.profiles set vip_level=p_level,is_wholesale=coalesce(p_wholesale,false),vip_manual_override=true,vip_manual_note=p_note where id=p_user;
 if not found then raise exception 'user not found'; end if;
end $$;
revoke all on function public.admin_set_customer_vip(uuid,smallint,boolean,text) from public,anon;
grant execute on function public.admin_set_customer_vip(uuid,smallint,boolean,text) to authenticated,service_role;

create or replace function public.admin_set_exchange_rate(p_rate numeric,p_note text default null)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 if p_rate<=0 then raise exception 'rate must be positive'; end if;
 insert into public.exchange_rates(base_currency,quote_currency,rate,changed_by,note)
 values('USD','EUR',p_rate,auth.uid(),coalesce(p_note,''));
end $$;
revoke all on function public.admin_set_exchange_rate(numeric,text) from public,anon;
grant execute on function public.admin_set_exchange_rate(numeric,text) to authenticated,service_role;

create or replace function public.admin_save_vip_level(p_level smallint,p_discount numeric,p_spend numeric,p_enabled boolean)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 update public.vip_levels set discount_percent=p_discount,lifetime_spend_usd=p_spend,enabled=p_enabled,updated_at=now() where level=p_level;
 if not found then raise exception 'VIP level not found'; end if;
end $$;
revoke all on function public.admin_save_vip_level(smallint,numeric,numeric,boolean) from public,anon;
grant execute on function public.admin_save_vip_level(smallint,numeric,numeric,boolean) to authenticated,service_role;

create or replace function public.admin_set_order(p_id bigint,p_status text,p_note text default null)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 if p_status not in ('queued','processing','awaiting_response','completed','failed','cancelled','manual_review') then raise exception 'invalid order status'; end if;
 update public.orders set status=p_status,note=coalesce(p_note,note),completed_at=case when p_status='completed' then now() else completed_at end where id=p_id;
 if not found then raise exception 'order not found'; end if;
end $$;
revoke all on function public.admin_set_order(bigint,text,text) from public,anon;
grant execute on function public.admin_set_order(bigint,text,text) to authenticated,service_role;

create or replace function public.admin_update_ticket(p_ticket bigint,p_status text,p_priority text,p_assignee uuid)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 update public.support_tickets set status=p_status,priority=p_priority,assigned_to=p_assignee,closed_at=case when p_status in ('resolved','closed') then now() else null end where id=p_ticket;
 if not found then raise exception 'ticket not found'; end if;
end $$;
revoke all on function public.admin_update_ticket(bigint,text,text,uuid) from public,anon;
grant execute on function public.admin_update_ticket(bigint,text,text,uuid) to authenticated,service_role;

create or replace function public.reply_support_ticket(p_ticket bigint,p_body text,p_internal boolean default false)
returns bigint language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
declare v_uid uuid:=auth.uid(); v_owner uuid; v_id bigint; v_admin boolean:=private.is_admin();
begin
 if v_uid is null or length(trim(coalesce(p_body,'')))=0 then raise exception 'authentication and message required'; end if;
 select user_id into v_owner from public.support_tickets where id=p_ticket and status not in ('closed') for update;
 if not found then raise exception 'ticket unavailable'; end if;
 if not v_admin and (v_owner<>v_uid or p_internal) then raise exception 'not allowed'; end if;
 insert into public.support_messages(ticket_id,sender_id,body,is_internal,is_staff)
 values(p_ticket,v_uid,trim(p_body),coalesce(p_internal,false),v_admin) returning id into v_id;
 update public.support_tickets set last_message_at=now(),status=case when v_admin then 'pending' else 'open' end where id=p_ticket;
 return v_id;
end $$;
revoke all on function public.reply_support_ticket(bigint,text,boolean) from public,anon;
grant execute on function public.reply_support_ticket(bigint,text,boolean) to authenticated,service_role;

create or replace function public.admin_requeue_provider_job(p_queue_id bigint,p_note text default null)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 update public.provider_queue set status='queued',next_attempt_at=now(),locked_at=null,lock_token=null,last_error=null where id=p_queue_id and status in ('failed','manual_review','awaiting_response');
 if not found then raise exception 'job cannot be requeued'; end if;
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'provider_job_requeued',jsonb_build_object('queue_id',p_queue_id,'note',p_note));
end $$;
revoke all on function public.admin_requeue_provider_job(bigint,text) from public,anon;
grant execute on function public.admin_requeue_provider_job(bigint,text) to authenticated,service_role;

create or replace function public.admin_stock_code_inventory()
returns jsonb language sql stable security definer
set search_path=pg_catalog,public,private
as $$
 select coalesce(jsonb_agg(jsonb_build_object('product_id',product_id,'status',status,'count',count_rows)), '[]'::jsonb)
 from (select product_id,status,count(*) as count_rows from public.digital_codes group by product_id,status) s
 where private.is_admin()
$$;
revoke all on function public.admin_stock_code_inventory() from public,anon;
grant execute on function public.admin_stock_code_inventory() to authenticated,service_role;

create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 return jsonb_build_object(
  'users',(select count(*) from public.profiles),
  'products',(select count(*) from public.products where active and not is_archived),
  'orders_total',(select count(*) from public.orders),
  'orders_pending',(select count(*) from public.orders where status in ('pending_confirmation','queued','processing','awaiting_response','manual_review')),
  'revenue_usd',(select coalesce(sum(-amount),0) from public.ledger where kind='purchase'),
  'deposits_pending',(select count(*) from public.topups where status in ('pending','under_review','processing')),
  'withdrawals_pending',(select count(*) from public.withdrawals where status='pending')
 );
end $$;
revoke all on function public.admin_stats() from public,anon;
grant execute on function public.admin_stats() to authenticated,service_role;

create or replace function public.admin_set_user(p_user uuid,p_banned boolean,p_admin boolean)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 if p_admin is distinct from (select is_admin from public.profiles where id=p_user)
    and not exists(select 1 from public.user_roles ur join public.roles r on r.id=ur.role_id where ur.user_id=auth.uid() and r.code='super_admin') then
   raise exception 'super admin permission required to change administrator status';
 end if;
 if p_user=auth.uid() and p_admin=false then raise exception 'cannot remove your own administrator access'; end if;
 update public.profiles set banned=p_banned,is_admin=p_admin where id=p_user;
 if not found then raise exception 'user not found'; end if;
end $$;
revoke all on function public.admin_set_user(uuid,boolean,boolean) from public,anon;
grant execute on function public.admin_set_user(uuid,boolean,boolean) to authenticated,service_role;

grant all on public.topups,public.withdrawals,public.ledger,public.orders,public.order_items,public.order_status_history to service_role;
grant usage,select on all sequences in schema public to service_role;


-- Create the app buckets when absent; never replace settings or delete stored objects.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp','image/avif']),
 ('deposit-proofs','deposit-proofs',false,5242880,array['image/jpeg','image/png','image/webp']),
 ('receipts','receipts',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;

-- Storage policies are scoped to the three pre-provisioned empty buckets.
drop policy if exists deposit_proofs_delete_own on storage.objects;
drop policy if exists deposit_proofs_insert_own on storage.objects;
drop policy if exists deposit_proofs_read_own_or_review on storage.objects;
drop policy if exists product_images_admin_delete on storage.objects;
drop policy if exists product_images_admin_insert on storage.objects;
drop policy if exists product_images_public_read on storage.objects;
drop policy if exists product_images_admin_update on storage.objects;
drop policy if exists receipts_rd on storage.objects;
drop policy if exists receipts_up on storage.objects;
drop policy if exists receipts_delete_own on storage.objects;

create policy product_images_public_read on storage.objects
for select to anon,authenticated using (bucket_id='product-images');
create policy product_images_admin_insert on storage.objects
for insert to authenticated with check (bucket_id='product-images' and (select private.is_admin()));
create policy product_images_admin_update on storage.objects
for update to authenticated using (bucket_id='product-images' and (select private.is_admin()))
with check (bucket_id='product-images' and (select private.is_admin()));
create policy product_images_admin_delete on storage.objects
for delete to authenticated using (bucket_id='product-images' and (select private.is_admin()));

create policy deposit_proofs_insert_own on storage.objects
for insert to authenticated with check (bucket_id='deposit-proofs' and owner_id=(select auth.uid())::text);
create policy deposit_proofs_read_own_or_review on storage.objects
for select to authenticated using (bucket_id='deposit-proofs' and (owner_id=(select auth.uid())::text or (select private.is_admin())));
create policy deposit_proofs_delete_own on storage.objects
for delete to authenticated using (bucket_id='deposit-proofs' and (owner_id=(select auth.uid())::text or (select private.is_admin())));

create policy receipts_up on storage.objects
for insert to authenticated with check (bucket_id='receipts' and owner_id=(select auth.uid())::text);
create policy receipts_rd on storage.objects
for select to authenticated using (bucket_id='receipts' and (owner_id=(select auth.uid())::text or (select private.is_admin())));
create policy receipts_delete_own on storage.objects
for delete to authenticated using (bucket_id='receipts' and (owner_id=(select auth.uid())::text or (select private.is_admin())));
