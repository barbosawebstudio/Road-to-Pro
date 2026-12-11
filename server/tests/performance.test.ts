import { beforeEach, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { resetMemory } from '../src/store';
import { recentPerformance, weeklyPerformance } from '../../shared/performance';
import { DEMO_WEEK, addDays } from '../../shared/calendar';
import { seedPlan } from '../../shared/seed';

beforeEach(resetMemory);
it('records actual minutes and whole-session effort on completion with versioned history', async () => {
  const completed = await request(app).patch('/api/sessions/s9').send({ baseVersion: 1, patch: { status: 'completed', result: { minutes: 83, rpe: 7 } } });
  expect(completed.status).toBe(200);
  const logged = completed.body.sessions.find((s: any) => s.id === 's9');
  expect(logged.duration).toBe(105);
  expect(logged.result).toEqual({ minutes: 83, rpe: 7 });
  expect(weeklyPerformance(completed.body.sessions)).toEqual({ completed: 2, recorded: 1, minutes: 83, load: 581 });
  expect(recentPerformance(completed.body, addDays(DEMO_WEEK, 7))).toEqual([{ week: DEMO_WEEK, completed: 2, recorded: 1, minutes: 83, load: 581 }]);
  expect(recentPerformance(completed.body, DEMO_WEEK)).toEqual([]);
});
it('handles historical completed sessions without inventing minutes or exertion', () => {
  expect(weeklyPerformance(seedPlan().sessions)).toEqual({ completed: 1, recorded: 0, minutes: null, load: null });
});
it('rejects partial or out-of-range measurements and changes to a completed result', async () => {
  for (const result of [{ minutes: 32 }, { minutes: 0, rpe: 3 }, { minutes: 18, rpe: 11 }]) {
    expect((await request(app).patch('/api/sessions/s8').send({ baseVersion: 1, patch: { status: 'completed', result } })).status).toBe(400);
  }
  expect((await request(app).patch('/api/sessions/s8').send({ baseVersion: 1, patch: { status: 'completed', result: { minutes: 20, rpe: 0 } } })).status).toBe(200);
  expect((await request(app).patch('/api/sessions/s8').send({ baseVersion: 2, patch: { result: { minutes: 22, rpe: 3 } } })).status).toBe(400);
});
