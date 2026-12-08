-- TAIM STORE · Phase 8: VIP lifecycle, support workflow and notifications
-- Additive migration. Preserve all existing rows and financial history.
begin;

alter table public.profiles
  add column if not exists vip_manual_override boolean not null default false,
  add column if not exists vip_manual_note text;
alter table public.support_tickets
  add column if not exists closed_at timestamptz,
  add column if not exists last_message_at timestamptz;
create index if not exists notifications_unread_idx on public.notifications(user_id,created_at desc) where read_at is null;
create index if not exists tickets_assigned_idx on public.support_tickets(assigned_to,status,updated_at desc);

insert into public.permissions(code,description) values
 ('support.view','عرض تذاكر الدعم'),('support.reply','الرد وإدارة تذاكر الدعم'),
 ('users.vip.manage','إدارة مستويات VIP للعملاء') on conflict (code) do nothing;
insert into public.role_permissions(role_code,permission_code)
select r.code,p.code from public.roles r cross join public.permissions p
where r.code in ('super_admin','admin') and p.code in ('support.view','support.reply','users.vip.manage')
on conflict do nothing;

-- Lifetime paid spend is based only on completed orders. Automatic progression never demotes.
create or replace function public.refresh_customer_vip(p_user uuid)
returns smallint language plpgsql security definer set search_path=public as $$
declare spend numeric(18,3); current_level smallint; target_level smallint;
begin
 if p_user is null then raise exception 'USER_REQUIRED'; end if;
 select vip_level into current_level from public.profiles where id=p_user for update;
 if not found then raise exception 'USER_NOT_FOUND'; end if;
 if exists(select 1 from public.profiles where id=p_user and vip_manual_override) then return current_level; end if;
 select coalesce(sum(coalesce(o.final_amount_usd,o.price)),0) into spend
 from public.orders o where o.user_id=p_user and o.status in ('done','completed') and coalesce(o.final_amount_usd,o.price)>0;
 select coalesce(max(v.level),1) into target_level from public.vip_levels v
 where v.enabled and not v.wholesale_only and v.level between 1 and 5 and spend>=v.lifetime_spend_usd;
 target_level:=greatest(coalesce(current_level,1),target_level);
 if target_level>coalesce(current_level,1) then
   update public.profiles set vip_level=target_level where id=p_user;
   insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
   values(p_user,'success','مبروك! تمت ترقية عضويتك','Congratulations! VIP upgraded',
    'تمت ترقيتك تلقائياً إلى VIP '||target_level||'.','Your membership was automatically upgraded to VIP '||target_level||'.','/account/wallet');
   insert into public.admin_log(admin_id,action,details)
   values(null,'vip_auto_upgrade',jsonb_build_object('user_id',p_user,'from',current_level,'to',target_level,'lifetime_spend_usd',spend));
 end if;
 return target_level;
end $$;

create or replace function public.trg_refresh_vip_after_order()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.status in ('done','completed') and (tg_op='INSERT' or old.status is distinct from new.status) then
   perform public.refresh_customer_vip(new.user_id);
 end if;
 return new;
end $$;
drop trigger if exists orders_refresh_customer_vip on public.orders;
create trigger orders_refresh_customer_vip after insert or update of status on public.orders
for each row execute function public.trg_refresh_vip_after_order();

create or replace function public.admin_set_customer_vip(p_user uuid,p_level smallint,p_wholesale boolean,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare old_level smallint; old_wholesale boolean;
begin
 if not public.has_permission('users.vip.manage') then raise exception 'FORBIDDEN'; end if;
 if p_level not between 1 and 6 then raise exception 'BAD_LEVEL'; end if;
 if p_level=6 and not coalesce(p_wholesale,false) then raise exception 'VIP6_WHOLESALE_ONLY'; end if;
 select vip_level,is_wholesale into old_level,old_wholesale from public.profiles where id=p_user for update;
 if not found then raise exception 'USER_NOT_FOUND'; end if;
 update public.profiles set vip_level=p_level,is_wholesale=coalesce(p_wholesale,false),
  vip_manual_override=true,vip_manual_note=left(coalesce(p_note,''),500) where id=p_user;
 insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
 values(p_user,'success','تم تحديث عضوية VIP','VIP membership updated','تم تحديث عضويتك إلى VIP '||p_level||'.',
 'Your membership has been updated to VIP '||p_level||'.','/account/wallet');
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'vip_manual_change',
 jsonb_build_object('user_id',p_user,'from_level',old_level,'to_level',p_level,'from_wholesale',old_wholesale,'to_wholesale',p_wholesale,'note',left(coalesce(p_note,''),500)));
end $$;
create or replace function public.admin_clear_customer_vip_override(p_user uuid)
returns smallint language plpgsql security definer set search_path=public as $$
declare result_level smallint;
begin
 if not public.has_permission('users.vip.manage') then raise exception 'FORBIDDEN'; end if;
 update public.profiles set vip_manual_override=false,vip_manual_note=null where id=p_user;
 if not found then raise exception 'USER_NOT_FOUND'; end if;
 result_level:=public.refresh_customer_vip(p_user);
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'vip_override_cleared',jsonb_build_object('user_id',p_user,'result_level',result_level));
 return result_level;
end $$;

-- Validated ticket creation and replies; internal staff notes are never customer-readable.
create or replace function public.create_support_ticket(p_subject text,p_category text,p_body text,p_order bigint default null)
returns bigint language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); tid bigint;
begin
 if uid is null then raise exception 'AUTH'; end if;
 if char_length(trim(coalesce(p_subject,''))) not between 3 and 200 then raise exception 'BAD_SUBJECT'; end if;
 if char_length(trim(coalesce(p_body,''))) not between 1 and 5000 then raise exception 'BAD_MESSAGE'; end if;
 if p_category not in ('general','order','payment','wallet','account','technical') then raise exception 'BAD_CATEGORY'; end if;
 if p_order is not null and not exists(select 1 from public.orders where id=p_order and user_id=uid) then raise exception 'ORDER_NOT_FOUND'; end if;
 if (select count(*) from public.support_tickets where user_id=uid and status in ('open','in_progress','waiting_user'))>=10 then raise exception 'TOO_MANY_OPEN_TICKETS'; end if;
 insert into public.support_tickets(user_id,subject,category,order_id,last_message_at)
 values(uid,trim(p_subject),p_category,p_order,now()) returning id into tid;
 insert into public.support_messages(ticket_id,sender_id,is_staff,is_internal,body) values(tid,uid,false,false,trim(p_body));
 return tid;
end $$;

create or replace function public.reply_support_ticket(p_ticket bigint,p_body text,p_internal boolean default false)
returns bigint language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); staff boolean; tid bigint; mid bigint;
begin
 if uid is null then raise exception 'AUTH'; end if;
 staff:=public.has_permission('support.reply');
 if p_internal and not staff then raise exception 'FORBIDDEN'; end if;
 if char_length(trim(coalesce(p_body,''))) not between 1 and 5000 then raise exception 'BAD_MESSAGE'; end if;
 select id into tid from public.support_tickets t where t.id=p_ticket
  and (t.user_id=uid or (staff and public.has_permission('support.view'))) for update;
 if not found then raise exception 'TICKET_NOT_FOUND'; end if;
 if not staff and exists(select 1 from public.support_tickets where id=tid and status in ('resolved','archived')) then
   raise exception 'TICKET_CLOSED';
 end if;
 insert into public.support_messages(ticket_id,sender_id,is_staff,is_internal,body)
 values(tid,uid,staff,coalesce(p_internal,false),trim(p_body)) returning id into mid;
 update public.support_tickets set last_message_at=now(),
  status=case when staff and not p_internal then 'waiting_user' when not staff then 'open' else status end where id=tid;
 if not p_internal then
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  select case when staff then t.user_id else null end,'info',
   case when staff then 'رد جديد من الدعم الفني' else 'رسالة جديدة في تذكرة دعم' end,
   case when staff then 'New support reply' else 'New support message' end,
   'التذكرة #'||t.id||' · '||left(trim(p_body),180),'Ticket #'||t.id||' · '||left(trim(p_body),180),
   case when staff then '/account/support/'||t.id else '/admin/support/'||t.id end
  from public.support_tickets t where t.id=tid;
 end if;
 return mid;
end $$;

create or replace function public.admin_update_ticket(p_ticket bigint,p_status text,p_priority text default null,p_assignee uuid default null)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_permission('support.reply') then raise exception 'FORBIDDEN'; end if;
 if p_status not in ('open','in_progress','waiting_user','resolved','archived') then raise exception 'BAD_STATUS'; end if;
 if p_priority is not null and p_priority not in ('low','normal','high','urgent') then raise exception 'BAD_PRIORITY'; end if;
 update public.support_tickets set status=p_status,priority=coalesce(p_priority,priority),assigned_to=p_assignee,
  closed_at=case when p_status in ('resolved','archived') then now() else null end where id=p_ticket;
 if not found then raise exception 'TICKET_NOT_FOUND'; end if;
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'support_ticket_updated',
 jsonb_build_object('ticket_id',p_ticket,'status',p_status,'priority',p_priority,'assignee',p_assignee));
end $$;

create or replace function public.mark_notification_read(p_id bigint)
returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'AUTH'; end if;
 update public.notifications set read_at=now() where id=p_id and user_id=auth.uid();
end $$;


-- The pricing screen from the previous phase calls this RPC; define it here to complete that path.
create or replace function public.admin_set_currency(p_code text,p_enabled boolean,p_default boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_permission('prices.manage') then raise exception 'FORBIDDEN'; end if;
 if p_code not in ('USD','SYP') then raise exception 'BAD_CURRENCY'; end if;
 if p_default and not p_enabled then raise exception 'DEFAULT_MUST_BE_ENABLED'; end if;
 if p_default then update public.supported_currencies set is_default=false where is_default=true; end if;
 update public.supported_currencies set enabled=p_enabled,is_default=p_default,updated_at=now() where code=p_code;
 if not found then raise exception 'CURRENCY_NOT_FOUND'; end if;
 if not exists(select 1 from public.supported_currencies where is_default=true and enabled=true) then
   update public.supported_currencies set is_default=true,enabled=true where code='USD';
 end if;
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'currency_updated',jsonb_build_object('code',p_code,'enabled',p_enabled,'is_default',p_default));
end $$;
revoke all on function public.admin_set_currency(text,boolean,boolean) from public,anon;
grant execute on function public.admin_set_currency(text,boolean,boolean) to authenticated;

-- Writes are exclusively through validated RPCs; retain existing read policies.
drop policy if exists tk_ins on public.support_tickets;
drop policy if exists msg_ins on public.support_messages;
drop policy if exists tk_upd on public.support_tickets;

revoke all on function public.refresh_customer_vip(uuid) from public,anon;
revoke all on function public.trg_refresh_vip_after_order() from public,anon;
revoke all on function public.admin_set_customer_vip(uuid,smallint,boolean,text) from public,anon;
revoke all on function public.admin_clear_customer_vip_override(uuid) from public,anon;
revoke all on function public.create_support_ticket(text,text,text,bigint) from public,anon;
revoke all on function public.reply_support_ticket(bigint,text,boolean) from public,anon;
revoke all on function public.admin_update_ticket(bigint,text,text,uuid) from public,anon;
revoke all on function public.mark_notification_read(bigint) from public,anon;
grant execute on function public.admin_set_customer_vip(uuid,smallint,boolean,text) to authenticated;
grant execute on function public.admin_clear_customer_vip_override(uuid) to authenticated;
grant execute on function public.create_support_ticket(text,text,text,bigint) to authenticated;
grant execute on function public.reply_support_ticket(bigint,text,boolean) to authenticated;
grant execute on function public.admin_update_ticket(bigint,text,text,uuid) to authenticated;
grant execute on function public.mark_notification_read(bigint) to authenticated;
commit;
