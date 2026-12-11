import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../src/app';
import { emptyAthletePlan, memoryRepository, PlanStore } from '../src/store';
import { buildProgramPreview, type ProgramInput } from '../../shared/program';
import { previewIdeas } from '../src/ai-planner';
import { offlineBlueprint } from '../src/program-planner';
import { addDays } from '../../shared/calendar';
import { previewFixture } from '../../shared/dated-schedule';
import type { Plan, Session } from '../../shared/types';

const week = '2026-12-28', next = addDays(week, 7);
const sprint: Session = { id: 'sprint', kind: 'field', title: 'Transitions', day: 6, time: '13:00', duration: 45,
  intensity: 'high', status: 'planned', fixed: false };
const match: Session = { ...sprint, id: 'fixture', kind: 'match', title: 'Away game', fixed: true, day: 0, time: '19:00', duration: 100 };
const input: ProgramInput = { position: 'CM', goal: 'speed', level: 'advanced', startWeek: week, durationWeeks: 4, practiceDays: [],
  matchDay: 0, addTeamEvents: true, practiceTime: '20:00', matchTime: '15:00', equipment: 'DBs', notes: '' };

function calendar(weeks: Record<string, Session[]>): Plan { return { ...emptyAthletePlan(), weekStart: week, sessions: weeks[week] ?? [], weeks }; }
function api(raw: Plan) {
  const store = new PlanStore(memoryRepository(raw));
  return request(createApp({ config: { mode: 'demo' }, async resolve() { return { owner: 'test', store }; } }));
}

it('previews a Monday match with a Sunday workout, then commits both weeks in one change', async () => {
  const locked: Session = { ...sprint, id: 'done', day: 4, status: 'completed' };
  const http = api(calendar({ [week]: [sprint, locked], [next]: [] }));
  const body = { weekStart: next, session: match, baseVersion: 1 };
  expect((await http.post('/api/sessions').send(body)).status).toBe(400);
  const { body: proposal } = await http.post('/api/preview').send(body);
  expect(proposal.warnings).toEqual([]);
  expect(proposal.changes).toHaveLength(2);
  expect(proposal.relatedWeeks[week].find((s: Session) => s.id === sprint.id).day).toBe(5);
  expect((await http.get('/api/plan?week=' + week)).body.sessions[0]).toEqual(sprint);
  const saved = await http.post('/api/confirm').send({ weekStart: next, baseVersion: 1, previewId: proposal.previewId });
  expect(saved.status).toBe(200); expect(saved.body.version).toBe(2); expect(saved.body.history).toHaveLength(1);
  expect(saved.body.weeks[week]).toContainEqual(locked); expect(saved.body.weeks[next][0].kind).toBe('match');
});

it('blocks confirmation if an adjacent workout has no slot, with its original copy retained', async () => {
  const plan = calendar({ [week]: [sprint] }); plan.rules.blockedDays = [0, 1, 2, 3, 4, 5];
  const http = api(plan);
  const { body: p } = await http.post('/api/preview').send({ weekStart: next, session: match });
  expect(p.warnings.length).toBeGreaterThan(0); expect(p.relatedWeeks[week]).toContainEqual(sprint);
  expect((await http.post('/api/confirm').send({ previewId: p.previewId, weekStart: next, baseVersion: 1 })).status).toBe(422);
  expect((await http.get('/api/plan')).body.version).toBe(1);
});

it('reschedules a practice, preserves completed work and rejects a fixture that crosses midnight', async () => {
  const practice = { ...match, kind: 'practice' as const, id: 'practice', day: 2 };
  const http = api(calendar({ [week]: [sprint, practice] }));
  const response = await http.post('/api/preview').send({ weekStart: week, eventId: 'practice', patch: { day: 6, time: '13:00' } });
  expect(response.status).toBe(200); expect(response.body.changes).toHaveLength(2);
  expect((await http.post('/api/preview').send({ eventId: 'practice', patch: { time: '23:30' } })).status).toBe(400);
});

it('checks match buffers in both date directions on direct adds and single-workout generation', async () => {
  const idea = { title: 'Sprint work', kind: 'field' as const, preferredDay: 6, duration: 30, intensity: 'high' as const,
    objective: 'Recovery running', exercises: ['Easy warm-up', '4 × 10 m progressive efforts'], rationale: 'Build first-step speed' };
  const plan = calendar({ [next]: [match] });
  expect(previewIdeas(plan, [idea], 'demo', '').suggestions[0].session?.day).toBe(5);
  expect((await api(plan).post('/api/sessions').send({ weekStart: week, baseVersion: 1, session: sprint })).status).toBe(400);
  const prior = calendar({ [week]: [{ ...match, day: 6 }], [next]: [] });
  expect((await api(prior).post('/api/sessions').send({ weekStart: next, baseVersion: 1, session: { ...sprint, day: 0 } })).status).toBe(400);
  const canceled = calendar({ [next]: [{ ...match, status: 'canceled' }] });
  expect(previewIdeas(canceled, [idea], 'demo', '').suggestions[0].session?.day).toBe(6);
});

it.each([true, false])('plans across recurring matches even when saving placeholders is %s', include => {
  const profile = { ...input, addTeamEvents: include };
  const blueprint = offlineBlueprint(profile);
  for (const phase of blueprint.phases) for (const w of phase.workouts) if (w.intensity === 'high') w.preferredDay = 6;
  const preview = buildProgramPreview(calendar({}), profile, blueprint, 'demo');
  const first = preview.weeks[0];
  expect(first.suggestions.some(s => s.type === 'team')).toBe(include);
  expect(first.suggestions.filter(s => s.type === 'workout' && s.session?.intensity === 'high').every(s => s.session!.day < 6)).toBe(true);
  expect(first.suggestions.some(s => s.session?.intensity === 'high' && s.type === 'workout')).toBe(true);
});

it('flags an assumed next-week match that would change saved training and rejects overnight preferred slots', () => {
  const plan = calendar({ [week]: [sprint] });
  const proposal = buildProgramPreview(plan, input, offlineBlueprint(input), 'demo');
  expect(proposal.weeks[1].suggestions.find(s => s.type === 'team')).toMatchObject({ flagged: true, session: null });
  plan.rules.morning = '23:59'; plan.rules.afternoon = '23:59';
  const late = buildProgramPreview(plan, input, offlineBlueprint(input), 'demo');
  expect(late.weeks.flatMap(w => w.suggestions.filter(s => s.type === 'workout')).every(s => s.flagged)).toBe(true);
});

it.each([4, 8, 12] as const)('gives every fourth week real easy prescriptions over %i weeks', length => {
  const profile = { ...input, durationWeeks: length };
  const proposal = buildProgramPreview(calendar({}), profile, offlineBlueprint(profile), 'demo');
  for (const week of proposal.weeks.filter(w => w.number % 4 === 0)) {
    const sessions = week.suggestions.filter(s => s.type === 'workout' && s.session).map(s => s.session!);
    expect(sessions.length).toBeGreaterThan(1);
    expect(sessions.every(s => s.intensity === 'low' && s.details?.exercises.some(e => e.includes(String(s.duration - 10) + ' minutes')))).toBe(true);
  }
});

it('keeps fixed and completed sessions unchanged across year-end', () => {
  const done = { ...sprint, status: 'completed' as const };
  const current = { ...calendar({ [week]: [done] }), weekStart: next, sessions: [] };
  const p = previewFixture(current, null, match);
  expect(p.relatedWeeks).toBeUndefined(); expect(p.changes).toHaveLength(1);
});

it('records a completed team practice while retaining its original date and exercise history', async () => {
  const practice = { ...match, kind: 'practice' as const };
  const http = api(calendar({ [week]: [practice] }));
  const done = await http.patch('/api/sessions/' + practice.id).send({ weekStart: week, baseVersion: 1, patch: { status: 'completed' } });
  expect(done.status).toBe(200);
  expect(done.body.sessions[0]).toEqual({ ...practice, status: 'completed' });
  expect(done.body.history[0].changes[0].before).toEqual(practice);
  expect((await http.post('/api/preview').send({ eventId: practice.id, weekStart: week, patch: { day: 2 } })).status).toBe(400);
});

it('flags an adjacent high session even if its original weekday was already blocked', async () => {
  const plan = calendar({ [week]: [sprint] }); plan.rules.blockedDays = [6];
  const http = api(plan);
  const p = await http.post('/api/preview').send({ weekStart: next, session: match });
  expect(p.body.relatedWeeks[week][0].day).toBe(5);
});
