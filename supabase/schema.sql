-- Road to Pro demonstration plan.
-- Run once in Supabase SQL Editor (this is NOT user-isolated production storage).
create table if not exists public.plans (
  id text primary key,
  version integer not null,
  payload jsonb not null
);

-- Only the trusted server, using the service role, may access this table.
alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
grant select, insert, update on public.plans to service_role;

create or replace function public.apply_plan(
  expected_version integer,
  new_sessions jsonb,
  new_rules jsonb,
  new_changes jsonb,
  change_note text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  old_payload jsonb;
  updated jsonb;
begin
  select payload into old_payload
  from public.plans
  where id = 'demo' and version = expected_version
  for update;

  if not found then
    raise exception 'STALE_VERSION';
  end if;

  updated := jsonb_build_object(
    'version', expected_version + 1,
    'rules', new_rules,
    'sessions', new_sessions,
    'history', coalesce(old_payload->'history', '[]'::jsonb) ||
      jsonb_build_array(jsonb_build_object(
        'at', now(), 'note', change_note, 'changes', new_changes
      ))
  );

  update public.plans
  set version = expected_version + 1, payload = updated
  where id = 'demo';
  return updated;
end $$;

revoke all on function public.apply_plan(integer,jsonb,jsonb,jsonb,text)
  from public, anon, authenticated;
grant execute on function public.apply_plan(integer,jsonb,jsonb,jsonb,text)
  to service_role;
