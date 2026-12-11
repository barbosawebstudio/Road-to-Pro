import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it } from 'vitest';

const db = new PGlite();
const athleteA = 'e0000000-0000-4000-8000-000000000001';
const athleteB = 'e0000000-0000-4000-8000-000000000002';
const sql = (file: string) => readFile(new URL(`../../supabase/${file}`, import.meta.url), 'utf8');
beforeAll(async () => {
  // Only these Supabase-specific pieces are fixtures. The grants, policies and functions are the shipped SQL.
  await db.exec(`create schema auth; create table auth.users (id uuid primary key);
    create role anon; create role authenticated; create role service_role bypassrls;
    create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    insert into auth.users values ('${athleteA}'), ('${athleteB}');`);
  await db.exec(await sql('schema.sql'));
  await db.exec(await sql('upgrade-calendar.sql'));
  await db.exec(await sql('demo-seed.sql'));
  await db.query("update public.plans set version=9, payload=$1 where id='demo'", [{ version: 9, weeks: { custom: [] }, note: 'retained legacy payload' }]);
  await db.exec(await sql('athlete-accounts.sql'));
  await db.exec(await sql('athlete-accounts.sql'));
}, 30000);
afterAll(() => db.close());

it('applies the migration twice and re-seeds without replacing an existing legacy plan', async () => {
  await db.exec(await sql('demo-seed.sql'));
  const result = await db.query("select version, payload->>'note' as note from public.plans where id='demo'");
  expect(result.rows).toEqual([{ version: 9, note: 'retained legacy payload' }]);
});

it('commits the first approved write once and checks the expected version for later commits', async () => {
  await db.exec('set role service_role');
  try {
    const commit = (v: number) => db.query('select public.commit_athlete_plan($1,$2,$3)', [athleteA, v, { version: v + 1 }]);
    await commit(1);
    await expect(commit(1)).rejects.toThrow('STALE_VERSION');
    // A separately provisioned version-1 row is also a valid starting state.
    await db.query('insert into public.athlete_plans values ($1,1,$2)', [athleteB, { version: 1 }]);
    await db.query('select public.commit_athlete_plan($1,1,$2)', [athleteB, { version: 2 }]);
    await commit(2);
    await expect(commit(2)).rejects.toThrow('STALE_VERSION');
    await expect(db.query('select public.commit_athlete_plan($1,3,$2)', [athleteA, { version: 9 }])).rejects.toThrow('Invalid plan version');
  } finally { await db.exec('reset role'); }
});

it('applies ownership to reads and limits writes to the server role', async () => {
  await db.query('insert into public.athlete_plans values ($1,2,$2) on conflict do nothing', [athleteA, { version: 2 }]);
  await db.query('insert into public.athlete_plans values ($1,2,$2) on conflict do nothing', [athleteB, { version: 2 }]);
  for (const owner of [athleteA, athleteB]) {
    await db.exec('set role authenticated');
    try {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
      expect((await db.query('select athlete_id from public.athlete_plans')).rows).toEqual([{ athlete_id: owner }]);
      await expect(db.exec('update public.athlete_plans set version=10')).rejects.toThrow(/permission denied/);
      await expect(db.query('select public.commit_athlete_plan($1,1,$2)', [owner, { version: 2 }])).rejects.toThrow(/permission denied/);
      await expect(db.exec('select * from public.plans')).rejects.toThrow(/permission denied/);
    } finally { await db.exec('reset role'); }
  }
  await db.exec('set role anon');
  try { await expect(db.exec('select * from public.athlete_plans')).rejects.toThrow(/permission denied/); }
  finally { await db.exec('reset role'); }
});
