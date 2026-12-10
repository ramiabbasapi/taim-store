-- Persist each customer's display currency without changing USD ledger balances.
alter table public.profiles
  add column if not exists preferred_currency text not null default 'USD';

alter table public.profiles
  drop constraint if exists profiles_preferred_currency_check;

alter table public.profiles
  add constraint profiles_preferred_currency_check
  check (preferred_currency in ('USD', 'SYP'));

grant update (preferred_currency) on public.profiles to authenticated;
