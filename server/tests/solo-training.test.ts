import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { addDays } from '../../shared/calendar';
import { previewFixture } from '../../shared/dated-schedule';
import { buildProgramPreview, type ProgramInput, type ProgramWeek } from '../../shared/program';
import { validProgramSlot } from '../../shared/scheduler';
import type { Session } from '../../shared/types';
import { createApp } from '../src/app';
import { offlineBlueprint } from '../src/program-planner';
import { emptyAthletePlan, memoryRepository, PlanStore } from '../src/store';

const profile: ProgramInput = {
  position: 'CM', goal: 'pro-trials', level: 'advanced', durationWeeks: 4, startWeek: '2027-01-04',
  practiceDays: [], matchDay: null, practiceTime: '20:00', matchTime: '15:00',
  addTeamEvents: true, equipment: 'Ball and cones', notes: '',
};

function preview(input = profile, plan = emptyAthletePlan()) {
  return buildProgramPreview(plan, input, offlineBlueprint(input), 'demo');
}
const solo = (week: ProgramWeek) => week.suggestions.filter(s => s.soloFor);

function fixture(kind: 'match' | 'practice', day: number, status: Session['status'] = 'planned'): Session {
  return { id: kind + day, title: kind, kind, day, status, fixed: true, time: '18:00', duration: 90,
    intensity: kind === 'match' ? 'high' : 'moderate' };
}

describe('solo training in the full program', () => {
  it.each([
    { matchDay: 5, practiceDays: [1, 3], expected: [], count: 6 },
    { matchDay: 5, practiceDays: [], expected: ['practice'], count: 7 },
    { matchDay: null, practiceDays: [1, 3], expected: ['match'], count: 7 },
    { matchDay: null, practiceDays: [], expected: ['match', 'practice'], count: 8 },
  ])('adapts to match day $matchDay and practice days $practiceDays', ({ matchDay, practiceDays, expected, count }) => {
    const week = preview({ ...profile, matchDay, practiceDays }).weeks[0];
    expect(solo(week).filter(s => s.session).map(s => s.soloFor)).toEqual(expected);
    expect(week.suggestions.filter(s => s.type === 'workout' && s.session)).toHaveLength(count);
  });

  it('uses the preferred afternoons and keeps Sunday open on an empty advanced CM calendar', () => {
    const plan = emptyAthletePlan();
    plan.rules.afternoon = '14:15';
    const initial = structuredClone(plan);
    const week = preview(profile, plan).weeks[0];
    const sessions = solo(week).map(s => s.session);
    expect(sessions).toMatchObject([
      { day: 5, time: '14:15', kind: 'field', intensity: 'moderate', duration: 40, details: { soloFor: 'match' } },
      { day: 1, time: '14:15', kind: 'field', intensity: 'low', duration: 30, details: { soloFor: 'practice' } },
    ]);
    expect(week.suggestions.some(s => s.session?.day === 6)).toBe(false);
    expect(plan).toEqual(initial);
  });

  it('uses saved, completed and canceled fixtures week by week, including with recurring assumptions hidden from the preview', () => {
    const plan = emptyAthletePlan();
    const next = addDays(profile.startWeek, 7);
    plan.weeks = {
      [profile.startWeek]: [fixture('match', 5), fixture('practice', 1, 'completed')],
      [next]: [fixture('match', 5, 'canceled'), fixture('practice', 1, 'canceled')],
    };
    const initial = structuredClone(plan);
    const cleared = preview(profile, plan);
    expect(solo(cleared.weeks[0])).toHaveLength(0);
    expect(cleared.weeks[0].soloNotes?.join(' ')).toMatch(/saved match.*saved team practice/i);
    const assumed = preview({ ...profile, matchDay: 5, practiceDays: [1, 3], addTeamEvents: false }, plan);
    expect(assumed.weeks.flatMap(w => w.suggestions).some(s => s.type === 'team')).toBe(false);
    expect(solo(assumed.weeks[1]).filter(s => s.session)).toHaveLength(2);
    expect(solo(assumed.weeks[2])).toHaveLength(0);
    expect(plan).toEqual(initial);
  });

  it.each([4, 8, 12] as const)('leaves each fourth week lighter over %i weeks', durationWeeks => {
    for (const week of preview({ ...profile, durationWeeks }).weeks) {
      expect(solo(week).filter(s => s.session)).toHaveLength(week.number % 4 === 0 ? 0 : 2);
      if (week.number % 4 === 0) expect(week.soloNotes?.join(' ')).toMatch(/deload/i);
    }
  });

  it('keeps recovery-focused weeks light and respects explicit rest, blocked days and daily minute limits', () => {
    expect(preview({ ...profile, goal: 'recovery' }).weeks.every(w => solo(w).length === 0)).toBe(true);
    const plan = emptyAthletePlan();
    plan.rules.blockedDays = [0, 1, 2, 3, 4];
    plan.readiness = {
      [addDays(profile.startWeek, 5)]: { preference: 'rest', fatigue: 2, soreness: 1, sleepHours: 8 },
      [addDays(profile.startWeek, 6)]: { preference: 'light', fatigue: 2, soreness: 1, sleepHours: 8 },
    };
    const week = preview(profile, plan).weeks[0];
    expect(solo(week).find(s => s.soloFor === 'match')).toMatchObject({ flagged: true, session: null });
    expect(solo(week).every(s => !s.session || (s.session.day === 6 && s.session.intensity === 'low'))).toBe(true);
    const limited = emptyAthletePlan();
    limited.rules.maxDailyMinutes = 35;
    expect(solo(preview(profile, limited).weeks[0]).find(s => s.soloFor === 'match')).toMatchObject({ flagged: true, session: null });
  });

  it('preserves the last open day and keeps conditioning clear of a hard day or match in the adjacent week', () => {
    const plan = emptyAthletePlan();
    const conditioning = solo(preview(profile, plan).weeks[0]).find(s => s.soloFor === 'match')!.session!;
    const sunday = { ...conditioning, day: 6 };
    const busy = Array.from({ length: 6 }, (_, day): Session => ({
      id: 'lift-' + day, day, kind: 'strength', intensity: 'low', status: 'planned',
      title: 'Easy strength', fixed: false, duration: 20, time: '06:00',
    }));
    expect(validProgramSlot(sunday, busy.slice(1), plan.rules, [])).toBe(true);
    expect(validProgramSlot(sunday, busy, plan.rules, [])).toBe(false);
    const monday = { ...busy[0], day: 7, intensity: 'high' } as const;
    expect(validProgramSlot(sunday, [], plan.rules, [monday])).toBe(false);
    expect(validProgramSlot({ ...conditioning, day: 5 }, [], { ...plan.rules, matchBufferDays: 2 }, [fixture('match', 7)])).toBe(false);
  });

  it('uses the same booking policy for a model blueprint, counting field days already in the core and on the calendar', () => {
    const input: ProgramInput = { ...profile, position: 'GK', level: 'intermediate', doubleDays: [0,1,3] };
    const plan = emptyAthletePlan();
    const blueprint = offlineBlueprint(input);
    const generate = () => buildProgramPreview(plan, input, blueprint, 'ai').weeks[0];
    const block = solo(generate()).find(s => s.soloFor === 'match')!.session!;
    expect(block.duration).toBe(34);
    expect(block.details?.exercises.join(' ')).toMatch(/set, collect a self-rolled ball/i);
    const field = blueprint.phases[0].workouts.find(w => w.kind === 'field')!;
    blueprint.phases[0].workouts.push({ ...field, title: 'Extra field day', preferredDay: 3, intensity: 'low' });
    plan.weeks = { [input.startWeek]: [{ ...block, id: 'own-field', title: 'My Saturday field session', details: undefined }] };
    const week = generate();
    expect(solo(week)).toHaveLength(0);
    expect(week.soloNotes?.join(' ')).toMatch(/5 individual field days/i);
  });

  it('withholds conditioning when the calendar already includes two hard field days', () => {
    const plan = emptyAthletePlan();
    plan.weeks = { [profile.startWeek]: [{ ...fixture('practice', 5), intensity: 'high' }] };
    const week = preview(profile, plan).weeks[0];
    expect(solo(week)).toHaveLength(0);
    expect(week.soloNotes?.join(' ')).toMatch(/demanding field or practice days/i);
  });

  it('adds just the missing work to a previously approved V6 core and does not recreate booked or canceled additions', async () => {
    const store = new PlanStore(memoryRepository(emptyAthletePlan()));
    const first = preview(profile, await store.getPlan(profile.startWeek));
    const coreIds = first.weeks[0].suggestions.filter(s => s.session && !s.soloFor).map(s => s.id);
    const core = await store.saveProgramPreview(first, coreIds);
    expect(core.sessions).toHaveLength(6);

    const revised = preview(profile, core);
    const extraIds = solo(revised.weeks[0]).filter(s => s.session).map(s => s.id);
    expect(extraIds).toHaveLength(2);
    expect(revised.weeks[0].suggestions.map(s => s.id)).toEqual(extraIds);
    const approved = await store.saveProgramPreview(revised, extraIds);
    expect(approved.sessions.filter(s => !s.details?.soloFor)).toEqual(core.sessions);
    expect(approved.sessions).toHaveLength(8);
    expect(approved.version).toBe(core.version + 1);
    await expect(store.saveProgramPreview(revised, extraIds)).rejects.toThrow('STALE_VERSION');

    const reloaded = await store.getPlan(profile.startWeek);
    expect(solo(preview(profile, reloaded).weeks[0])).toHaveLength(0);
    const canceled = reloaded.sessions.map(s => s.details?.soloFor === 'match' ? { ...s, status: 'canceled' as const } : s);
    const afterCancellation = await store.savePlan(reloaded.version, canceled, reloaded.rules, [], 'Canceled field conditioning', profile.startWeek);
    expect(solo(preview(profile, afterCancellation).weeks[0])).toHaveLength(0);
  });

  it.each(['match', 'practice'] as const)('reviews a later %s before replacing planned solo work and can reoffer training if it falls through', async kind => {
    const store = new PlanStore(memoryRepository(emptyAthletePlan()));
    const previous = preview(profile);
    const extra = solo(previous.weeks[0]).find(s => s.soloFor === kind)!;
    const saved = await store.saveProgramPreview(previous, [extra.id]);
    const http = request(createApp({ config: { mode: 'demo' }, async resolve() { return { owner: 'athlete', store }; } }));
    const weekStart = profile.startWeek;
    const event = fixture(kind, 3);
    const add = { weekStart, baseVersion: saved.version, session: event };
    const provisional = preview({ ...profile, ...(kind === 'match' ? { matchDay: 3 } : { practiceDays: [3] }) }, saved);
    expect(provisional.weeks[0].suggestions.find(s => s.type === 'team')).toMatchObject({ flagged: true, session: null });
    expect((await http.post('/api/sessions').send(add)).status).toBe(400);
    const review = await http.post('/api/preview').send(add);
    expect(review.status).toBe(200);
    expect(review.body.changes.find((c: { id: string }) => c.id === extra.id)).toMatchObject({
      before: { status: 'planned' }, after: { status: 'canceled' },
    });
    expect((await store.getPlan(weekStart)).sessions).toEqual(saved.sessions);
    const confirmed = await http.post('/api/confirm').send({ weekStart, previewId: review.body.previewId, baseVersion: saved.version });
    expect(confirmed.status).toBe(200);
    const fixtureId = confirmed.body.sessions.find((s: Session) => s.kind === kind).id;
    expect(confirmed.body.sessions.find((s: Session) => s.id === extra.id).details.replacedByFixtureId).toBe(fixtureId);

    const cancel = await http.post('/api/preview').send({ weekStart, eventId: fixtureId, patch: { status: 'canceled' } });
    const canceled = await http.post('/api/confirm').send({ weekStart, previewId: cancel.body.previewId, baseVersion: confirmed.body.version });
    expect(canceled.status).toBe(200);
    const again = solo(preview(profile, canceled.body).weeks[0]).find(s => s.soloFor === kind)!;
    expect(again.session?.status).toBe('planned');
    expect(again.id).not.toBe(extra.id);
  });

  it('leaves completed solo work intact and moves a planned Sunday conditioning block away from a new Monday match', () => {
    const plan = emptyAthletePlan();
    const block = solo(preview(profile, plan).weeks[0]).find(s => s.soloFor === 'match')!.session!;
    const completed = { ...block, status: 'completed' as const };
    plan.weekStart = profile.startWeek;
    plan.sessions = [completed];
    expect(previewFixture(plan, null, fixture('match', 3)).proposed).toContainEqual(completed);

    const next = addDays(profile.startWeek, 7);
    const sunday = { ...block, day: 6 };
    plan.rules.matchBufferDays = 0;
    plan.weeks = { [profile.startWeek]: [sunday], [next]: [] };
    const changed = previewFixture({ ...plan, weekStart: next, sessions: [] }, null, fixture('match', 0));
    expect(changed.relatedWeeks?.[profile.startWeek]).toEqual([{ ...sunday, day: 5 }]);
    expect(plan.weeks[profile.startWeek]).toEqual([sunday]);
  });
});

it('honors selected double days, keeps single-day mode distinct and never doubles a match or deload day', () => {
  const counts = (w: ProgramWeek) => Array.from({length:7}, (_, d) => w.suggestions.filter(s => s.session?.day === d).length);
  const doubles = (w: ProgramWeek) => counts(w).flatMap((n,d) => n >= 2 ? [d] : []);
  const manual = preview({...profile, doubleDays:[0,1,3]});
  expect(doubles(manual.weeks[0])).toEqual([0,1,3]);
  expect(doubles(manual.weeks[3])).toEqual([]);
  expect(doubles(preview({...profile,doubleDays:[]}).weeks[0])).toEqual([]);
  const game = preview({...profile,matchDay:3,doubleDays:[0,1,3]});
  expect(counts(game.weeks[0])[3]).toBe(1);
  expect(game.weeks[0].soloNotes?.join(' ')).toMatch(/Thursday has a match/);
});

it('can preview a third double on an already approved week and preserves saved sessions', async () => {
  const store = new PlanStore(memoryRepository(emptyAthletePlan()));
  const original = preview(profile);
  const oldIds = original.weeks[0].suggestions.filter(s => s.session).map(s => s.id);
  const saved = await store.saveProgramPreview(original, oldIds);
  const snapshot = structuredClone(saved.sessions);
  const input = {...profile, doubleDays:[0,1,3]};
  const revised = preview(input, saved);
  const extra = revised.weeks[0].suggestions.filter(s => s.session?.details?.doubleDayAddition);
  expect(extra.map(s => [s.session?.day,s.session?.time])).toEqual([[3,'13:00']]);
  const accepted = await store.saveProgramPreview(revised, [extra[0].id]);
  expect(accepted.sessions.filter(s => oldIds.includes(s.id))).toEqual(snapshot);
  expect(preview(input, accepted).weeks[0].suggestions).toHaveLength(0);
});
