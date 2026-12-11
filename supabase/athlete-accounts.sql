-- Additive migration for a new or existing project. The legacy plans table is independent.
begin;

create table if not exists public.athlete_plans (
  athlete_id uuid primary key references auth.users(id) on delete cascade,
  version integer not null check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and
    payload ? 'version' and (payload->>'version')::integer = version)
);
alter table public.athlete_plans enable row level security;
revoke all on public.athlete_plans from public, anon, authenticated, service_role;
grant select on public.athlete_plans to authenticated;
grant select, insert, update on public.athlete_plans to service_role;

drop policy if exists read_own_plan on public.athlete_plans;
create policy read_own_plan on public.athlete_plans for select to authenticated
  using ((select auth.uid()) = athlete_id);

-- Express supplies owner_id from a verified token. Only the server role may call this.
create or replace function public.commit_athlete_plan(owner_id uuid, expected_version integer, new_payload jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if owner_id is null or expected_version is null or expected_version < 1 or
     (new_payload->>'version')::integer is distinct from expected_version + 1 then
    raise exception 'Invalid plan version';
  end if;
  update public.athlete_plans set version = expected_version + 1, payload = new_payload
    where athlete_id = owner_id and version = expected_version;
  if found then return; end if;
  -- A new athlete's version 1 is virtual. Concurrent first inserts are protected by the primary key.
  if expected_version = 1 then
    insert into public.athlete_plans(athlete_id, version, payload)
      values (owner_id, 2, new_payload) on conflict (athlete_id) do nothing;
    if found then return; end if;
  end if;
  raise exception 'STALE_VERSION';
end $$;
revoke all on function public.commit_athlete_plan(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.commit_athlete_plan(uuid, integer, jsonb) to service_role;
commit;
