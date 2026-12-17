create or replace function private.notify_order_result()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare p public.products%rowtype; v_message text; v_title text;
begin
  if pg_trigger_depth()>1 then return new; end if;
  if tg_op='UPDATE' and new.status is not distinct from old.status then return new; end if;
  if new.status not in ('queued','processing','completed','done','rejected','failed','refunded') then return new; end if;
  select * into p from public.products where id=new.product_id;
  if new.status in ('completed','done') then
    v_title:='تم إكمال طلبك';
    v_message:=coalesce(nullif(trim(new.customer_message),''),case when p.response_mode='automatic' then p.success_message_ar end,'تم تنفيذ طلبك بنجاح. يمكنك مراجعة تفاصيل الطلب من حسابك.');
  elsif new.status in ('rejected','failed') then
    v_title:='تعذر تنفيذ طلبك';
    v_message:=coalesce(nullif(trim(new.customer_message),''),case when p.response_mode='automatic' then p.failure_message_ar end,'تعذر تنفيذ الطلب. يرجى مراجعة تفاصيل الطلب أو التواصل مع الدعم.');
  elsif new.status='refunded' then
    v_title:='تم استرداد قيمة الطلب';
    v_message:=coalesce(nullif(trim(new.customer_message),''),'تمت إعادة قيمة الطلب إلى رصيد محفظتك.');
  elsif new.status='queued' then
    v_title:='تم استلام طلبك';
    v_message:='تم استلام طلبك بنجاح وهو بانتظار بدء التنفيذ.';
  else
    v_title:='طلبك قيد التنفيذ';
    v_message:='تم استلام طلبك وهو الآن قيد التنفيذ. يمكنك متابعة حالته من صفحة طلباتي.';
  end if;
  if new.customer_message is null and new.status in ('completed','done','rejected','failed') and v_message is not null then
    update public.orders set customer_message=v_message where id=new.id and customer_message is null;
  end if;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link,event_key)
  values(new.user_id,'order_status',v_title,'Order update',v_message,v_message,
    '/account/orders/'||new.id::text,'order:'||new.id||':status:'||new.status)
  on conflict(event_key) where event_key is not null do nothing;
  return new;
end $$;
