import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { buildRuntime, type Runtime } from '../src/workspace';
import { emptyAthletePlan, memoryRepository, PlanStore } from '../src/store';
import { previewIdeas } from '../src/ai-planner';
import { seedPlan } from '../../shared/seed';
import { DEMO_WEEK } from '../../shared/calendar';
import { positions } from '../../shared/positions';
import type { Plan } from '../../shared/types';

const week = '2026-11-23';
const newSession = { title: 'First-touch practice', kind: 'field', day: 0, time: '13:00', duration: 35, intensity: 'moderate' };
const program = { position: 'CB', goal: 'pro-trials', level: 'advanced', durationWeeks: 4,
  startWeek: week, practiceDays: [2], matchDay: 5, practiceTime: '20:00', matchTime: '15:00', addTeamEvents: true, equipment: 'DB and bench', notes: '' };

function privateApp(initial: Plan = emptyAthletePlan()) {
  const stores = new Map(['alpha', 'beta'].map(id => [id, new PlanStore(memoryRepository(initial))]));
  const runtime: Runtime = { config: { mode: 'accounts', url: 'https://test.invalid', publishableKey: 'sb_publishable_fixture' },
    async resolve(token) { const store = stores.get(token ?? ''); return store ? { owner: token!, store } : null; } };
  return request(createApp(runtime));
}
beforeEach(() => vi.stubEnv('OPENAI_API_KEY', ''));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('keeps local calendars off public hosts and refuses incomplete production settings', async () => {
  for (const env of [{}, { SUPABASE_URL: 'https://test.invalid', SUPABASE_SECRET_KEY: 'private' }]) {
    expect(() => buildRuntime({ ...env, NODE_ENV: 'production' })).toThrow('Production requires');
  }
  const local = request(createApp(buildRuntime({})));
  expect((await local.get('/api/plan').set('Host', 'external.example')).status).toBe(403);
  expect((await local.get('/api/plan').set('Origin', 'https://external.example')).status).toBe(403);
});

it('checks a bearer token with the configured auth service; only the public configuration reaches the browser', async () => {
  const user = 'a0000000-0000-4000-8000-000000000001';
  const observed: { path: string; auth: string | null }[] = [];
  vi.stubGlobal('fetch', async (url: URL | Request | string, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    const auth = new Headers(init?.headers).get('authorization');
    observed.push({ path, auth });
    if (path === '/auth/v1/user' && auth === 'Bearer fixture-token') return Response.json({ id: user, email: 'test@example.invalid' });
    if (path === '/rest/v1/athlete_plans') return Response.json([]);
    return Response.json({ message: 'Invalid session' }, { status: 401 });
  });
  const runtime = buildRuntime({ SUPABASE_URL: 'https://test.invalid', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture', SUPABASE_SECRET_KEY: 'sb_secret_fixture' });
  const http = request(createApp(runtime));
  expect(JSON.stringify((await http.get('/api/config')).body)).not.toContain('sb_secret_');
  expect((await http.get('/api/plan')).status).toBe(401);
  expect((await http.get('/api/plan').auth('bad', { type: 'bearer' })).status).toBe(401);
  expect((await http.get('/api/plan').auth('fixture-token', { type: 'bearer' })).status).toBe(200);
  expect(observed).toContainEqual({ path: '/rest/v1/athlete_plans', auth: 'Bearer fixture-token' });
});

it('isolates calendars, history and every preview type across two athletes', async () => {
  const http = privateApp();
  const a = { Authorization: 'Bearer alpha' }, b = { Authorization: 'Bearer beta' };
  const add = await http.post('/api/sessions').set(a).send({ baseVersion: 1, weekStart: week, session: newSession, athleteId: 'beta' });
  expect(add.status).toBe(201);
  const other = await http.get('/api/plan').set(b);
  expect(other.body.sessions).toEqual([]); expect(other.body.history).toEqual([]);
  // Both accounts may have the same calendar version and different data.
  await http.post('/api/sessions').set(b).send({ baseVersion: 1, weekStart: week, session: { ...newSession, title: 'Other athlete' } });
  const team = await http.post('/api/preview').set(a).send({ weekStart: week, session: { ...newSession, kind: 'match', day: 4 } });
  expect(team.status).toBe(200);
  const confirm = await http.post('/api/confirm').set(b).send({ previewId: team.body.previewId, weekStart: week, baseVersion: 2 });
  expect(confirm.status).toBe(400);
  for (const [path, input] of [['ai', { weekStart: week, position: 'GK', goal: 'strength', notes: '' }], ['program', program]] as const) {
    const proposal = await http.post(`/api/${path}/generate`).set(a).send(input);
    expect(proposal.status).toBe(200);
    const id = path === 'ai' ? proposal.body.suggestions[0].session.id : proposal.body.weeks[0].suggestions.find((s: any) => !s.flagged).id;
    const saved = await http.post(`/api/${path}/confirm`).set(b).send({ previewId: proposal.body.previewId, baseVersion: 2, selectedIds: [id] });
    expect(saved.status).toBe(400);
  }
});

it('keeps exercise details, validates selected IDs and rejects a replay of a single-week approval', async () => {
  const http = privateApp(), a = { Authorization: 'Bearer alpha' };
  for (const position of positions) {
    const generating = await http.post('/api/ai/generate').set(a).send({ weekStart: week, position, goal: 'match-fitness', notes: '' });
    expect(generating.status).toBe(200); expect(generating.body.suggestions[0].session.details.exercises.length).toBeGreaterThan(1);
  }
  const { body: preview } = await http.post('/api/ai/generate').set(a).send({ weekStart: week, position: 'GK', goal: 'speed', notes: '' });
  const suggestion = preview.suggestions[0], confirm = { previewId: preview.previewId, baseVersion: 1, selectedIds: [suggestion.session.id] };
  expect((await http.post('/api/ai/confirm').set(a).send({ ...confirm, selectedIds: ['unknown'] })).status).toBe(400);
  const result = await http.post('/api/ai/confirm').set(a).send(confirm);
  expect(result.status).toBe(200);
  expect(result.body.sessions[0].details.exercises).toEqual(suggestion.idea.exercises);
  expect((await http.post('/api/ai/confirm').set(a).send(confirm)).status).not.toBe(200);
});

it('commits exactly one of two writers at the same version and retains unknown legacy fields', async () => {
  const initial = { ...seedPlan(), customData: { retained: true } };
  const store = new PlanStore(memoryRepository(initial));
  const save = (note: string) => store.savePlan(1, initial.sessions, initial.rules, [], note, DEMO_WEEK);
  const results = await Promise.allSettled([save('A'), save('B')]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  const latest = await store.getPlan(); expect(latest.version).toBe(2); expect(latest.history).toHaveLength(1);
  expect(latest).toMatchObject({ customData: { retained: true } });
});

describe('dated readiness', () => {
  it('logs feedback without rewriting workouts and blocks a stale preview', async () => {
    const http = privateApp(), auth = { Authorization: 'Bearer alpha' };
    await http.post('/api/sessions').set(auth).send({ baseVersion: 1, weekStart: week, session: newSession });
    const { body: preview } = await http.post('/api/ai/generate').set(auth).send({ weekStart: week, position: 'CM', goal: 'strength', notes: '' });
    const entry = { sleepHours: 6.5, fatigue: 4, soreness: 2, preference: 'rest' };
    const checked = await http.put('/api/readiness/' + week).set(auth).send({ baseVersion: 2, entry });
    expect(checked.status).toBe(200); expect(checked.body.sessions[0].duration).toBe(35);
    expect(checked.body.readiness[week]).toEqual(entry);
    expect((await http.post('/api/ai/confirm').set(auth).send({ previewId: preview.previewId, baseVersion: 2, selectedIds: [preview.suggestions[0].session.id] })).status).toBe(409);
    expect((await http.put('/api/readiness/2026-02-30').set(auth).send({ baseVersion: 3, entry })).status).toBe(400);
    expect((await http.put('/api/readiness/' + week).set(auth).send({ baseVersion: 3, entry: { ...entry, fatigue: 9 } })).status).toBe(400);
    const newPreview = await http.post('/api/program/generate').set(auth).send(program);
    expect(newPreview.body.weeks[0].suggestions.filter((s: any) => s.type === 'workout' && s.session?.day === 0)).toHaveLength(0);
    const beta = await http.get('/api/plan').set('Authorization', 'Bearer beta');
    expect(beta.body.readiness).toBeUndefined();
  });
  it('limits only the selected date and preserves the intensity of a moved workout', () => {
    const plan = { ...emptyAthletePlan(), weekStart: week, readiness: { [week]: { sleepHours: 7, soreness: 2, fatigue: 3, preference: 'light' as const } } };
    const suggestion = { title: 'Passing and turning', objective: 'Receive and turn', exercises: ['Warm up for 8 min', '2 × 8 passes on each foot'],
      kind: 'field' as const, preferredDay: 0, duration: 30, intensity: 'moderate' as const, rationale: 'Technical practice' };
    expect(previewIdeas(plan, [suggestion], 'demo', '').suggestions[0].session).toMatchObject({ day: 1, intensity: 'moderate' });
    expect(previewIdeas(plan, [{ ...suggestion, intensity: 'low' }], 'demo', '').suggestions[0].session?.day).toBe(0);
  });
});

it('publishes a configured support mailbox and omits invalid or missing addresses', async () => {
  for (const address of ['', 'invalid', 'team@example.invalid?subject=untrusted', 'team@example.invalid']) {
    vi.stubEnv('SUPPORT_EMAIL', address);
    const config = (await privateApp().get('/api/config')).body;
    expect(config.supportEmail).toEqual(address === 'team@example.invalid' ? address : undefined);
  }
});
