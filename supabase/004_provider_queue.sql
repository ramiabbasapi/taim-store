-- TAIM STORE — طابور تنفيذ API: ربط الطلبات الآلية دون تغيير دالة الشراء الحالية.
begin;

create or replace function public.enqueue_provider_order()
returns trigger language plpgsql security definer set search_path=public as $$
declare pp bigint;
begin
  if new.status not in ('queued','sending') or new.provider_id is null then return new; end if;
  select p.provider_product_id into pp from public.products p where p.id=new.product_id;
  if pp is null then
    insert into public.provider_jobs(order_id,provider_id,status,idempotency_key,last_error,request_snapshot)
    values(new.id,new.provider_id,'manual_review','order:'||new.id,'لم يتم ربط المنتج بخدمة مزود خارجية',jsonb_build_object('order_id',new.id))
    on conflict(idempotency_key) do nothing;
  else
    insert into public.provider_jobs(order_id,provider_id,status,idempotency_key,request_snapshot)
    values(new.id,new.provider_id,'queued','order:'||new.id,
      jsonb_build_object('order_id',new.id,'product_id',new.product_id,'provider_product_id',pp,'target',new.target,'quantity',new.qty))
    on conflict(idempotency_key) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists orders_enqueue_provider on public.orders;
create trigger orders_enqueue_provider after insert on public.orders
for each row execute function public.enqueue_provider_order();

-- قفل صفوف الطابور باستخدام SKIP LOCKED لمنع عاملين من إرسال الطلب نفسه.
create or replace function public.claim_provider_jobs(p_limit integer default 5)
returns setof public.provider_jobs
language plpgsql security definer set search_path=public as $$
begin
  -- العامل الذي فقد الاتصال أثناء الإرسال لا يُعاد إرساله تلقائياً؛ يُحوّل لمراجعة بشرية.
  update public.provider_jobs set status='unknown',last_error='انتهت مهلة قفل العامل؛ تحقق من حالة المزود قبل إعادة المحاولة',locked_at=null,updated_at=now()
  where status='processing' and locked_at is not null and locked_at<now()-interval '10 minutes';
  return query
  with picked as (
    select id from public.provider_jobs
    where status='queued' and next_attempt_at<=now() and (locked_at is null or locked_at<now()-interval '10 minutes')
    order by created_at
    limit greatest(1,least(coalesce(p_limit,5),20))
    for update skip locked
  )
  update public.provider_jobs j
  set status='processing',locked_at=now(),attempts=attempts+1,updated_at=now()
  from picked where j.id=picked.id
  returning j.*;
end $$;
revoke all on function public.claim_provider_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_provider_jobs(integer) to service_role;
commit;

begin;
-- تطبيق خصم مستوى VIP داخل المعاملة المالية نفسها (لا يثق بقيمة قادمة من المتصفح).
create or replace function public.place_order_v2(
  p_product int, p_variant bigint, p_target text, p_qty int, p_idem text)
returns bigint language plpgsql security definer set search_path=public as $$
declare
  uid uuid := auth.uid();
  pf public.profiles;
  pr public.products;
  v public.product_variants;
  gross numeric(14,3);
  total numeric(14,3);
  cst numeric(14,3);
  vip_pct numeric(5,2) := 0;
  oid bigint;
  st text;
  q int;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;
  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then raise exception 'MAINT'; end if;
  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;
  select * into pr from public.products where id=p_product and active and not coalesce(is_archived,false);
  if not found then raise exception 'NO_PRODUCT'; end if;
  if p_target is null or char_length(p_target)>64 or p_target !~ pr.target_regex then raise exception 'BAD_TARGET'; end if;
  if p_variant is not null then
    select * into v from public.product_variants where id=p_variant and product_id=pr.id and active;
    if not found then raise exception 'NO_VARIANT'; end if;
    q:=coalesce(p_qty,1);
    if q<1 or q>100 then raise exception 'BAD_QTY'; end if;
    gross:=round(q*v.price,3);
    cst:=round(q*coalesce(v.cost_price,0),3);
  else
    q:=p_qty;
    if q is null or q<pr.min_qty or q>pr.max_qty then raise exception 'BAD_QTY'; end if;
    gross:=round(q*pr.unit_price,3);
    cst:=round(q*coalesce(pr.cost_price,0),3);
  end if;
  select coalesce(discount_percent,0) into vip_pct from public.vip_levels where level=pf.vip_level and enabled;
  vip_pct:=least(100,greatest(0,coalesce(vip_pct,0)));
  total:=round(gross*(1-vip_pct/100),3);
  if (select count(*) from public.orders where user_id=uid and created_at>now()-interval '1 minute')>=10 then raise exception 'RATE'; end if;
  if pf.balance<total then raise exception 'LOW_BALANCE'; end if;
  update public.profiles set balance=balance-total where id=uid;
  st:=case when pr.fulfillment='api' and exists(select 1 from public.providers where id=pr.provider_id and active) then 'queued' else 'processing' end;
  insert into public.orders(user_id,product_id,product_name,target,qty,price,cost,profit,status,
    idempotency_key,delivery_type,variant_id,provider_id,subtotal_usd,vip_discount,total_display,currency,exchange_rate)
  values(uid,pr.id,pr.name||coalesce(' · '||v.name_ar,''),p_target,q,total,cst,total-cst,st,
    p_idem,coalesce(pr.delivery_type,pr.fulfillment),v.id,pr.provider_id,gross,vip_pct,total,'USD',1)
  returning id into oid;
  insert into public.ledger(user_id,kind,amount,reference_type,reference_id,note,idempotency_key)
  values(uid,'order',-total,'order',oid::text,'طلب #'||oid||' · '||pr.name,'order:'||oid);
  return oid;
end $$;
revoke execute on function public.place_order_v2(int,bigint,text,int,text) from public,anon;
grant execute on function public.place_order_v2(int,bigint,text,int,text) to authenticated;
commit;
