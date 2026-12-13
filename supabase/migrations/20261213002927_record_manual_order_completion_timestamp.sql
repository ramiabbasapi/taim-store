CREATE OR REPLACE FUNCTION public.admin_complete_manual_order(p_order bigint, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  o public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not private.has_permission('orders.manage') then raise exception 'FORBIDDEN'; end if;
  if char_length(trim(coalesce(p_note,''))) < 8 then raise exception 'REVIEW_NOTE_REQUIRED'; end if;

  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status not in ('queued','processing','manual_review') then raise exception 'ORDER_NOT_OPEN'; end if;
  if coalesce(o.delivery_type,o.fulfillment,'manual') not in ('manual','staff')
     or o.provider_id is not null then raise exception 'NOT_MANUAL_ORDER'; end if;
  if exists(select 1 from public.provider_queue where order_id = o.id) then raise exception 'PROVIDER_QUEUE_EXISTS'; end if;

  update public.orders
  set status='completed',
      completed_at=now(),
      fulfilled_at=now(),
      note=left(trim(p_note),1000),
      last_error=null,
      error=null,
      updated_at=now()
  where id=o.id;

  insert into public.admin_log(admin_id,action,details)
  values(auth.uid(),'complete_manual_order',jsonb_build_object('order_id',o.id,'note',left(trim(p_note),1000)));
end
$function$;
