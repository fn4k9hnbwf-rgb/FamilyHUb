begin;
create extension if not exists pg_net with schema extensions;

create table if not exists public.familyhub_push_subscriptions (
  endpoint text primary key check (char_length(endpoint) between 8 and 4096),
  user_id uuid not null references auth.users(id) on delete cascade,
  family_id uuid not null,
  p256dh text not null check (char_length(p256dh) between 80 and 100),
  auth text not null check (char_length(auth) between 20 and 40),
  created_at timestamptz not null default now()
);
create index if not exists familyhub_push_family_user_idx
  on public.familyhub_push_subscriptions (family_id, user_id);
alter table public.familyhub_push_subscriptions enable row level security;
revoke all on public.familyhub_push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.familyhub_push_subscriptions to authenticated, service_role;

drop policy if exists "fh_push_own_select" on public.familyhub_push_subscriptions;
create policy "fh_push_own_select" on public.familyhub_push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "fh_push_own_delete" on public.familyhub_push_subscriptions;
create policy "fh_push_own_delete" on public.familyhub_push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "fh_push_own_insert" on public.familyhub_push_subscriptions;
create policy "fh_push_own_insert" on public.familyhub_push_subscriptions for insert to authenticated
  with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.profiles p where p.id = (select auth.uid())
        and p.approved is true and p.family_id = familyhub_push_subscriptions.family_id
    )
  );
drop policy if exists "fh_push_own_update" on public.familyhub_push_subscriptions;
create policy "fh_push_own_update" on public.familyhub_push_subscriptions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.profiles p where p.id = (select auth.uid())
        and p.approved is true and p.family_id = familyhub_push_subscriptions.family_id
    )
  );

-- Trigger sends only a row identifier. The server independently checks current family access.
create or replace function public.familyhub_push_new_event()
returns trigger language plpgsql security definer
set search_path = ''
as $function$
declare
  hook_secret text;
  kind text;
begin
  if tg_table_name = 'calendar_events' then
    if new.important is not true then return new; end if;
    kind := 'important';
  elsif tg_table_name = 'outings' then
    kind := 'outing';
  else
    return new;
  end if;
  select decrypted_secret into hook_secret from vault.decrypted_secrets
    where name = 'familyhub_push_hook_v1' limit 1;
  if hook_secret is null then return new; end if;
  perform net.http_post(
    url := 'https://kytisojfaehxtwixdgme.supabase.co/functions/v1/familyhub-push',
    headers := pg_catalog.jsonb_build_object('Content-Type', 'application/json', 'x-familyhub-hook-secret', hook_secret),
    body := pg_catalog.jsonb_build_object('kind', kind, 'id', new.id, 'actor', auth.uid()),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  -- Push is best effort; a notification failure must not block adding an event.
  raise warning 'FamilyHub: Push konnte nicht ausgelöst werden.';
  return new;
end;
$function$;
revoke all on function public.familyhub_push_new_event() from public, anon, authenticated;

drop trigger if exists familyhub_push_calendar_insert on public.calendar_events;
create trigger familyhub_push_calendar_insert after insert on public.calendar_events
for each row execute function public.familyhub_push_new_event();
drop trigger if exists familyhub_push_outing_insert on public.outings;
create trigger familyhub_push_outing_insert after insert on public.outings
for each row execute function public.familyhub_push_new_event();
commit;
