-- TAIM STORE — المرحلة 2 (قاعدة البيانات): إنشاء الطلب v2 + الاسترداد
-- شغّله بعد TAIM_STORE_full_migration.sql. آمن لإعادة التشغيل.
-- يبقي place_order القديمة كما هي للتوافق.
begin;

-- إنشاء طلب: السعر يُحسب هنا فقط (لا يُقبل من المتصفح) + idempotency_key يمنع الخصم المكرر
create or replace function public.place_order_v2(
  p_product int, p_variant bigint, p_target text, p_qty int, p_idem text)
returns bigint language plpgsql security definer set search_path=public as $$
declare
  uid uuid := auth.uid();
  pf  public.profiles; pr public.products; v public.product_variants;
  total numeric(14,3); cst numeric(14,3); oid bigint; st text; q int;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;

  -- طلب مكرر بنفس المفتاح => نعيد نفس الطلب دون أي خصم
  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;

  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin
    then raise exception 'MAINT'; end if;

  -- إعادة الفحص بعد القفل (سباق طلبين متزامنين بنفس المفتاح)
  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;

  select * into pr from public.products where id=p_product and active and not coalesce(is_archived,false);
  if not found then raise exception 'NO_PRODUCT'; end if;
  if p_target is null or char_length(p_target)>64 or p_target !~ pr.target_regex then raise exception 'BAD_TARGET'; end if;

  if p_variant is not null then
    select * into v from public.product_variants where id=p_variant and product_id=pr.id and active;
    if not found then raise exception 'NO_VARIANT'; end if;
    q := coalesce(p_qty,1);
    if q < 1 or q > 100 then raise exception 'BAD_QTY'; end if;
    total := round(q * v.price, 3);
    cst   := round(q * coalesce(v.cost_price, 0), 3);
  else
    q := p_qty;
    if q is null or q < pr.min_qty or q > pr.max_qty then raise exception 'BAD_QTY'; end if;
    total := round(q * pr.unit_price, 3);
    cst   := round(q * coalesce(pr.cost_price, 0), 3);   -- cost_price = تكلفة الوحدة
  end if;

  if (select count(*) from public.orders where user_id=uid and created_at>now()-interval '1 minute')>=10
    then raise exception 'RATE'; end if;
  if pf.balance < total then raise exception 'LOW_BALANCE'; end if;

  update public.profiles set balance = balance - total where id=uid;

  st := case when pr.fulfillment='api'
               and exists(select 1 from public.providers where id=pr.provider_id and active)
             then 'queued' else 'processing' end;

  insert into public.orders(user_id, product_id, product_name, target, qty, price, cost, profit, status,
                            idempotency_key, delivery_type, variant_id, provider_id)
  values (uid, pr.id, pr.name || coalesce(' · '||v.name_ar,''), p_target, q, total, cst, total-cst, st,
          p_idem, coalesce(pr.delivery_type, pr.fulfillment), v.id, pr.provider_id)
  returning id into oid;

  insert into public.ledger(user_id, kind, amount, reference_type, reference_id, note, idempotency_key)
  values (uid, 'order', -total, 'order', oid::text, 'طلب #'||oid||' · '||pr.name, 'order:'||oid);
  return oid;
end $$;

-- استرداد طلب (مرة واحدة فقط) — للموظف الذي يملك orders.refund
create or replace function public.refund_order(p_order bigint, p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare o public.orders;
begin
  if not public.has_permission('orders.refund') then raise exception 'FORBIDDEN'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status in ('refunded','rejected','cancelled') then raise exception 'ALREADY_REFUNDED'; end if;
  if o.status in ('completed','done') then raise exception 'ALREADY_COMPLETED'; end if;

  update public.profiles set balance = balance + o.price where id=o.user_id;
  insert into public.ledger(user_id, kind, amount, reference_type, reference_id, note, idempotency_key)
  values (o.user_id, 'refund', o.price, 'order', o.id::text,
          coalesce(p_note,'استرجاع طلب #'||o.id), 'refund:'||o.id);
  update public.orders set status='refunded', note=coalesce(p_note,note), updated_at=now() where id=o.id;
  perform public.log_admin('refund_order', jsonb_build_object('id',o.id,'amount',o.price));
end $$;

revoke execute on function public.place_order_v2(int,bigint,text,int,text) from public, anon;
grant  execute on function public.place_order_v2(int,bigint,text,int,text) to authenticated;
revoke execute on function public.refund_order(bigint,text) from public, anon;
grant  execute on function public.refund_order(bigint,text) to authenticated;
commit;
