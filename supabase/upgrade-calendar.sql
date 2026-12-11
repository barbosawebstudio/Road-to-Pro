-- Road to Pro v3 upgrade: safe to run against an existing Supabase `plans` table.
-- No existing rows are deleted or reset. Old plans migrate on first edit.
-- The trusted Express backend alone calls this restricted function.
create or replace function public.apply_calendar_plan(
  expected_version integer,
  new_payload jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  saved jsonb;
begin
  if new_payload is null or (new_payload->>'version')::integer is distinct from expected_version + 1 then
    raise exception 'Invalid plan version';
  end if;
  update public.plans
  set version = expected_version + 1,
      payload = new_payload
  where id = 'demo' and version = expected_version
  returning payload into saved;

  if not found then
    raise exception 'STALE_VERSION';
  end if;
  return saved;
end $$;
revoke all on function public.apply_calendar_plan(integer,jsonb) from public, anon, authenticated;
grant execute on function public.apply_calendar_plan(integer,jsonb) to service_role;
