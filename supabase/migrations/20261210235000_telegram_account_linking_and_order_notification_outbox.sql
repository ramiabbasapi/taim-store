-- Telegram account linking and durable order notification outbox.
alter table public.profiles
  add column if not exists telegram_chat_id text,
  add column if not exists telegram_username text,
  add column if not exists telegram_linked_at timestamptz;

create unique index if not exists profiles_telegram_chat_id_uidx
  on public.profiles (telegram_chat_id)
  where telegram_chat_id is not null;

create table if not exists public.telegram_link_tokens (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.telegram_link_tokens enable row level security;
revoke all on public.telegram_link_tokens from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_link_tokens to service_role;
grant usage, select on sequence public.telegram_link_tokens_id_seq to service_role;

create table if not exists public.telegram_notification_outbox (
  id bigint generated always as identity primary key,
  event_key text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_id bigint not null references public.orders(id) on delete cascade,
  order_no text not null,
  product_name text not null,
  order_status text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  attempts integer not null default 0,
  last_error text
);
create index if not exists telegram_notification_outbox_pending_idx
  on public.telegram_notification_outbox (created_at)
  where sent_at is null;
alter table public.telegram_notification_outbox enable row level security;
revoke all on public.telegram_notification_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_notification_outbox to service_role;
grant usage, select on sequence public.telegram_notification_outbox_id_seq to service_role;

create or replace function private.enqueue_telegram_order_notification()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into public.telegram_notification_outbox
      (event_key, user_id, order_id, order_no, product_name, order_status)
    values
      ('order:' || NEW.id::text || ':status:' || NEW.status,
       NEW.user_id, NEW.id, NEW.order_no, NEW.product_name, NEW.status)
    on conflict (event_key) do nothing;
  elsif NEW.status is distinct from OLD.status then
    insert into public.telegram_notification_outbox
      (event_key, user_id, order_id, order_no, product_name, order_status)
    values
      ('order:' || NEW.id::text || ':status:' || NEW.status,
       NEW.user_id, NEW.id, NEW.order_no, NEW.product_name, NEW.status)
    on conflict (event_key) do nothing;
  end if;
  return NEW;
end;
$$;
revoke all on function private.enqueue_telegram_order_notification() from public, anon, authenticated;
drop trigger if exists orders_telegram_notification_outbox on public.orders;
create trigger orders_telegram_notification_outbox
after insert or update of status on public.orders
for each row execute function private.enqueue_telegram_order_notification();
