create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  selected_currency text;
begin
  selected_currency := case
    when new.raw_user_meta_data->>'preferred_currency' in ('USD','SYP')
      then new.raw_user_meta_data->>'preferred_currency'
    else 'USD'
  end;

  insert into public.profiles(id,name,email,preferred_currency)
  values(
    new.id,
    coalesce(new.raw_user_meta_data->>'name',new.raw_user_meta_data->>'full_name',''),
    new.email,
    selected_currency
  )
  on conflict(id) do nothing;
  return new;
end
$function$;