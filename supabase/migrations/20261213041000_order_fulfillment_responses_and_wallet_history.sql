-- Per-product provider fulfillment and customer-facing order result workflow.
alter table public.orders add column if not exists customer_message text;
alter table public.products add column if not exists response_mode text not null default 'manual';
alter table public.products add column if not exists success_message_ar text not null default 'تم تنفيذ طلبك بنجاح. شكراً لثقتك بـ TAIM STORE.';
alter table public.products add column if not exists failure_message_ar text not null default 'نعتذر، تعذّر تنفيذ طلبك. تمت مراجعة النتيجة من فريق الدعم.';
alter table public.products drop constraint if exists products_response_mode_check;
alter table public.products add constraint products_response_mode_check check (response_mode in ('manual','automatic'));

-- Preserve API routing only when a live provider and mapped catalog item are configured.
do $$
declare v_def text;
begin
 v_def:=pg_get_functiondef('public.create_checkout_intent(bigint,bigint,bigint,text,integer,text,text,jsonb)'::regprocedure);
 v_def:=replace(v_def,
 'if v_fulfillment=''api'' or v_product.delivery_type=''api'' or v_product.provider_id is not null then
    raise exception ''API fulfillment is disabled; configure this product for manual or automatic stock delivery'';
  end if;',
 'if v_fulfillment=''api'' or v_product.delivery_type=''api'' then
    if v_product.provider_id is null or v_product.provider_product_id is null
       or not exists(select 1 from public.providers pr where pr.id=v_product.provider_id and pr.active)
       or not exists(select 1 from public.provider_products pp where pp.id=v_product.provider_product_id and pp.provider_id=v_product.provider_id and pp.active) then
      raise exception ''API_PROVIDER_MAPPING_REQUIRED'';
    end if;
  elsif v_product.provider_id is not null then
    raise exception ''REMOVE_PROVIDER_MAPPING_FOR_NON_API_PRODUCT'';
  end if;');
 if position('API_PROVIDER_MAPPING_REQUIRED' in v_def)=0 then
   -- The migration may be replayed after the replacement has already been applied.
   if position('API fulfillment is disabled' in v_def)>0 then raise exception 'API guard replacement did not match'; end if;
 end if;
 v_def:=replace(v_def,
 'v_usd_total,v_usd_total,v_currency_total,null,''pending_confirmation'',
    ''manual'',v_product.delivery_type,p_idempotency_key,now()+interval ''10 seconds''',
 'v_usd_total,v_usd_total,v_currency_total,v_product.provider_id,''pending_confirmation'',
    v_fulfillment,v_product.delivery_type,p_idempotency_key,now()+interval ''10 seconds''');
 if position('v_product.provider_id,''pending_confirmation''' in v_def)=0 then
   if position('v_product.provider_id' in v_def)=0 then raise exception 'Provider order insert patch did not match'; end if;
 end if;
 execute v_def;
end $$;

create or replace function public.admin_review_order(
 p_order bigint,p_status text,p_message text default null,p_note text default null
) returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare o public.orders%rowtype; p public.products%rowtype; v_message text:=nullif(left(trim(coalesce(p_message,'')),2000),'');
begin
 if auth.uid() is null then raise exception 'AUTH'; end if;
 if not private.has_permission('orders.manage') then raise exception 'FORBIDDEN'; end if;
 if p_status not in ('processing','completed','rejected') then raise exception 'INVALID_ORDER_STATUS'; end if;
 select * into o from public.orders where id=p_order for update;
 if not found then raise exception 'NO_ORDER'; end if;
 if o.status in ('refunded','cancelled') then raise exception 'ORDER_CLOSED'; end if;
 if o.fulfillment='api' and p_status='processing' then raise exception 'API_ORDER_STATUS_IS_WORKER_MANAGED'; end if;
 if p_status in ('completed','rejected') and o.status in ('pending_confirmation','pending') then raise exception 'ORDER_NOT_CONFIRMED'; end if;
 select * into p from public.products where id=o.product_id;
 if p.response_mode='manual' and p_status in ('completed','rejected') and v_message is null then raise exception 'CUSTOMER_MESSAGE_REQUIRED'; end if;
 if p_status='completed' and o.status not in ('completed','done') and coalesce(o.delivery_type,o.fulfillment,'manual')='api' and o.provider_id is not null then
   raise exception 'API_RESULT_MUST_COME_FROM_PROVIDER';
 end if;
 update public.orders set status=p_status,customer_message=coalesce(v_message,customer_message),
   note=coalesce(nullif(left(trim(coalesce(p_note,'')),1000),''),note),
   completed_at=case when p_status='completed' then now() else completed_at end,
   fulfilled_at=case when p_status='completed' then now() else fulfilled_at end,
   last_error=case when p_status='rejected' then coalesce(nullif(left(trim(coalesce(p_note,'')),1000),''),'Rejected by administrator') else null end,
   error=case when p_status='rejected' then coalesce(nullif(left(trim(coalesce(p_note,'')),1000),''),'Rejected by administrator') else null end,
   updated_at=now()
 where id=p_order;
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'review_order',jsonb_build_object('order_id',p_order,'status',p_status,'message_sent',v_message is not null,'note',p_note));
 return jsonb_build_object('order_id',p_order,'status',p_status,'message_sent',v_message is not null);
end
$function$;

create or replace function public.admin_send_order_message(p_order bigint,p_message text)
returns void
language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare o public.orders%rowtype;
begin
 if auth.uid() is null then raise exception 'AUTH'; end if;
 if not private.has_permission('orders.manage') then raise exception 'FORBIDDEN'; end if;
 if char_length(trim(coalesce(p_message,'')))<2 then raise exception 'MESSAGE_REQUIRED'; end if;
 select * into o from public.orders where id=p_order for update;
 if not found then raise exception 'NO_ORDER'; end if;
 if o.status not in ('completed','done','rejected','failed') then raise exception 'ORDER_NOT_FINAL'; end if;
 update public.orders set customer_message=left(trim(p_message),2000),updated_at=now() where id=p_order;
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'send_order_message',jsonb_build_object('order_id',p_order,'status',o.status));
end
$function$;

create or replace function private.notify_order_result()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare p public.products%rowtype; v_message text; v_title text;
begin
 if tg_op='UPDATE' and new.status is not distinct from old.status
    and new.customer_message is not distinct from old.customer_message then return new; end if;
 if new.status not in ('queued','processing','completed','done','rejected','failed','refunded') then return new; end if;
 select * into p from public.products where id=new.product_id;
 if new.status in ('completed','done') then
   v_title:='تم قبول طلبك';
   v_message:=coalesce(nullif(trim(new.customer_message),''),case when p.response_mode='automatic' then p.success_message_ar else null end);
   if v_message is null then return new; end if;
 elsif new.status in ('rejected','failed') then
   v_title:='تعذر تنفيذ طلبك';
   v_message:=coalesce(nullif(trim(new.customer_message),''),case when p.response_mode='automatic' then p.failure_message_ar else null end);
   if v_message is null then return new; end if;
 elsif new.status='refunded' then
   v_title:='تم استرداد قيمة الطلب';
   v_message:=coalesce(nullif(trim(new.customer_message),''),'تمت إعادة قيمة الطلب إلى رصيد محفظتك.');
 else
   v_title:='طلبك قيد التنفيذ';
   v_message:='تم استلام طلبك وهو الآن قيد التنفيذ. يمكنك متابعة حالته من صفحة طلباتي.';
 end if;
 insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
 values(new.user_id,'order_status',v_title,'Order update',v_message,v_message,'/account/orders/'||new.id::text);
 return new;
end
$function$;

drop trigger if exists orders_notify_customer_result on public.orders;
create trigger orders_notify_customer_result
after insert or update of status,customer_message on public.orders
for each row execute function private.notify_order_result();

revoke all on function public.admin_review_order(bigint,text,text,text) from public,anon;
grant execute on function public.admin_review_order(bigint,text,text,text) to authenticated;
revoke all on function public.admin_send_order_message(bigint,text) from public,anon;
grant execute on function public.admin_send_order_message(bigint,text) to authenticated;


-- Mark definitive provider failures as failed for the customer, while ambiguous outcomes stay in manual review.
create or replace function public.fail_provider_job(
 p_queue_id bigint,p_lock_token uuid,p_error text,p_retryable boolean,
 p_retry_delay_seconds integer default 60,p_final_failure boolean default false
) returns void
language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare v_order bigint; v_attempts integer; v_max integer;
begin
 if current_user not in ('postgres','service_role','supabase_admin') then raise exception 'service role required'; end if;
 update public.provider_queue set last_error=left(coalesce(p_error,'provider failure'),1000),
   status=case when p_retryable and attempts<max_attempts then 'failed' else 'manual_review' end,
   next_attempt_at=now()+make_interval(secs=>greatest(10,least(coalesce(p_retry_delay_seconds,60),86400))),
   locked_at=null,lock_token=null
 where id=p_queue_id and status='processing' and lock_token=p_lock_token
 returning order_id,attempts,max_attempts into v_order,v_attempts,v_max;
 if v_order is null then raise exception 'job lock mismatch'; end if;
 update public.orders set status=case when p_retryable and v_attempts<v_max then 'queued'
   when p_final_failure then 'failed' else 'manual_review' end,
   error=left(coalesce(p_error,'provider failure'),1000),
   last_error=left(coalesce(p_error,'provider failure'),1000),updated_at=now()
 where id=v_order;
end
$function$;
revoke all on function public.fail_provider_job(bigint,uuid,text,boolean,integer,boolean) from public,anon,authenticated;
grant execute on function public.fail_provider_job(bigint,uuid,text,boolean,integer,boolean) to service_role;


-- Persist the automatic response on the order itself; nested trigger updates must not duplicate notifications.
create or replace function private.notify_order_result()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare p public.products%rowtype; v_message text; v_title text;
begin
 if pg_trigger_depth()>1 then return new; end if;
 if tg_op='UPDATE' and new.status is not distinct from old.status
    and new.customer_message is not distinct from old.customer_message then return new; end if;
 if new.status not in ('queued','processing','completed','done','rejected','failed','refunded') then return new; end if;
 select * into p from public.products where id=new.product_id;
 if new.status in ('completed','done') then
   v_title:='تم قبول طلبك';
   v_message:=coalesce(nullif(trim(new.customer_message),''),case when p.response_mode='automatic' then p.success_message_ar else null end);
   if v_message is null then return new; end if;
 elsif new.status in ('rejected','failed') then
   v_title:='تعذر تنفيذ طلبك';
   v_message:=coalesce(nullif(trim(new.customer_message),''),case when p.response_mode='automatic' then p.failure_message_ar else null end);
   if v_message is null then return new; end if;
 elsif new.status='refunded' then
   v_title:='تم استرداد قيمة الطلب';
   v_message:=coalesce(nullif(trim(new.customer_message),''),'تمت إعادة قيمة الطلب إلى رصيد محفظتك.');
 else
   v_title:='طلبك قيد التنفيذ';
   v_message:='تم استلام طلبك وهو الآن قيد التنفيذ. يمكنك متابعة حالته من صفحة طلباتي.';
 end if;
 if new.customer_message is null and new.status in ('completed','done','rejected','failed') and v_message is not null then
   update public.orders set customer_message=v_message where id=new.id and customer_message is null;
 end if;
 insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
 values(new.user_id,'order_status',v_title,'Order update',v_message,v_message,'/account/orders/'||new.id::text);
 return new;
end
$function$;
