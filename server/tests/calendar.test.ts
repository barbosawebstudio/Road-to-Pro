import { beforeEach, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { resetMemory } from '../src/store';
import { addDays, mondayOf } from '../../shared/calendar';

beforeEach(() => resetMemory());

it('calculates week dates correctly across month and year boundaries', () => {
  expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  expect(addDays('2026-12-28', 6)).toBe('2027-01-03');
  expect(() => mondayOf('2026-02-30')).toThrow();
});

it('migrates the previous demo to Nov 16 and leaves adjacent weeks untouched', async () => {
  const original = await request(app).get('/api/plan?week=2026-11-20');
  expect(original.status).toBe(200);
  expect(original.body.weekStart).toBe('2026-11-16');
  expect(original.body.sessions).toHaveLength(10);

  const otherWeek = await request(app).get('/api/plan?week=2026-11-23');
  expect(otherWeek.body.sessions).toEqual([]);

  const created = await request(app).post('/api/sessions').send({ baseVersion: 1, weekStart: '2026-11-23', session: {
    title: 'Core and mobility', kind: 'prehab', day: 0, time: '04:00', duration: 35, intensity: 'low',
  }});
  expect(created.status).toBe(201);
  expect(created.body.sessions).toHaveLength(1);
  expect(created.body.weeks['2026-11-16']).toHaveLength(10);

  const previousWeek = await request(app).get('/api/plan?week=2026-11-16');
  expect(previousWeek.body.sessions).toHaveLength(10);
  const nextWeek = await request(app).get('/api/plan?week=2026-11-26');
  expect(nextWeek.body.sessions[0].title).toBe('Core and mobility');
  expect(nextWeek.body.version).toBe(2);
  expect(nextWeek.body.history[0].weekStart).toBe('2026-11-23');
});

it('reschedules a match only in its selected week', async () => {
  const preview = await request(app).post('/api/preview').send({
    weekStart: '2026-11-16', eventId: 's9', patch: { day: 3, time: '18:00' },
  });
  expect(preview.status).toBe(200);
  expect(preview.body.weekStart).toBe('2026-11-16');
  const confirmed = await request(app).post('/api/confirm').send(preview.body);
  expect(confirmed.status).toBe(200);
  expect(confirmed.body.sessions.find((s: { id: string }) => s.id === 's9').day).toBe(3);
  expect(confirmed.body.weeks['2026-11-16']).toHaveLength(10);
  expect((await request(app).get('/api/plan?week=2026-11-23')).body.sessions).toEqual([]);
});
