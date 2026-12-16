begin;

create or replace function private.notify_topup_created()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,private
as $$
begin
  if new.provider_id is null then
    insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link,event_key)
    values(new.user_id,'deposit','تم استلام طلب الإيداع','Deposit request received',
      'تم استلام طلب الإيداع #'||new.id||' بنجاح، وسيتم إشعارك بعد مراجعته.',
      'Your deposit request #'||new.id||' was received and you will be notified after review.',
      '/account/wallet','topup:'||new.id||':created:user')
    on conflict(event_key) where event_key is not null do nothing;
  end if;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link,event_key)
  select staff_id,'deposit','طلب إيداع جديد','New deposit request',
    'وصل طلب إيداع جديد رقم #'||new.id||' عبر '||new.method_name||'.',
    'A new deposit request #'||new.id||' was submitted using '||new.method_name||'.',
    '/admin/deposits','topup:'||new.id||':created:staff:'||staff_id
  from private.notification_staff_ids('finance.manage') staff_id
  on conflict(event_key) where event_key is not null do nothing;
  return new;
end $$;
drop trigger if exists topups_notify_created on public.topups;
create trigger topups_notify_created after insert on public.topups for each row execute function private.notify_topup_created();
revoke all on function private.notify_topup_created() from public,anon,authenticated;

create or replace function private.notify_withdrawal_created()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,private
as $$
begin
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link,event_key)
  values(new.user_id,'withdrawal','تم استلام طلب السحب','Withdrawal request received',
    'تم استلام طلب السحب #'||new.id||' بقيمة '||to_char(new.amount,'FM999999999990.00')||' '||new.currency_code||'، وهو بانتظار المراجعة.',
    'Your withdrawal request #'||new.id||' for '||to_char(new.amount,'FM999999999990.00')||' '||new.currency_code||' was received and is awaiting review.',
    '/account/wallet','withdrawal:'||new.id||':created:user')
  on conflict(event_key) where event_key is not null do nothing;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link,event_key)
  select staff_id,'withdrawal','طلب سحب جديد','New withdrawal request',
    'وصل طلب سحب جديد رقم #'||new.id||' بقيمة '||to_char(new.amount,'FM999999999990.00')||' '||new.currency_code||'.',
    'A new withdrawal request #'||new.id||' for '||to_char(new.amount,'FM999999999990.00')||' '||new.currency_code||' was submitted.',
    '/admin/withdrawals','withdrawal:'||new.id||':created:staff:'||staff_id
  from private.notification_staff_ids('finance.manage') staff_id
  on conflict(event_key) where event_key is not null do nothing;
  return new;
end $$;
drop trigger if exists withdrawals_notify_created on public.withdrawals;
create trigger withdrawals_notify_created after insert on public.withdrawals for each row execute function private.notify_withdrawal_created();
revoke all on function private.notify_withdrawal_created() from public,anon,authenticated;

create or replace function private.notify_new_order_staff()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,private
as $$
begin
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link,event_key)
  select staff_id,'order','طلب جديد من المتجر','New store order',
    'تم إنشاء طلب جديد رقم '||coalesce(new.order_no,new.id::text)||' ويحتاج إلى المتابعة.',
    'A new order '||coalesce(new.order_no,new.id::text)||' was created and needs attention.',
    '/admin/orders','order:'||new.id||':created:staff:'||staff_id
  from private.notification_staff_ids('orders.manage') staff_id
  on conflict(event_key) where event_key is not null do nothing;
  return new;
end $$;
drop trigger if exists orders_notify_staff_created on public.orders;
create trigger orders_notify_staff_created after insert on public.orders for each row execute function private.notify_new_order_staff();
revoke all on function private.notify_new_order_staff() from public,anon,authenticated;

commit;
