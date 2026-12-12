create table if not exists public.user_active_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  updated_at timestamptz not null default now()
);

alter table public.user_active_sessions enable row level security;
revoke all on public.user_active_sessions from anon;
grant select, insert, update on public.user_active_sessions to authenticated;

drop policy if exists "Users can view their active session" on public.user_active_sessions;
create policy "Users can view their active session"
  on public.user_active_sessions for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can register their current session" on public.user_active_sessions;
create policy "Users can register their current session"
  on public.user_active_sessions for insert to authenticated
  with check ((select auth.uid()) = user_id and session_id = ((select auth.jwt()) ->> 'session_id')::uuid);

drop policy if exists "Users can replace their current session" on public.user_active_sessions;
create policy "Users can replace their current session"
  on public.user_active_sessions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and session_id = ((select auth.jwt()) ->> 'session_id')::uuid);

insert into public.user_active_sessions (user_id, session_id, updated_at)
select distinct on (s.user_id) s.user_id, s.id, coalesce(s.updated_at, s.created_at, now())
from auth.sessions s
order by s.user_id, coalesce(s.updated_at, s.created_at) desc nulls last
on conflict (user_id) do nothing;
