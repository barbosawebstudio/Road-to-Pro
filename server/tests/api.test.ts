import { beforeEach, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { resetMemory } from '../src/store';

beforeEach(() => resetMemory());

it('previews, confirms, audits and rejects a stale preview', async () => {
  const preview = await request(app).post('/api/preview').send({ eventId: 's9', patch: { day: 3, time: '18:00' } });
  expect(preview.status).toBe(200);
  expect(preview.body.changes).toHaveLength(3);
  expect(preview.body.warnings).toEqual([]);

  const saved = await request(app).post('/api/confirm').send(preview.body);
  expect(saved.status).toBe(200);
  expect(saved.body.version).toBe(2);
  expect(saved.body.history).toHaveLength(1);
  expect(saved.body.history[0].changes).toHaveLength(3);

  const stale = await request(app).post('/api/confirm').send(preview.body);
  expect(stale.status).toBe(409);
});

it('creates, edits, completes and audits an individual workout', async () => {
  const created = await request(app).post('/api/sessions').send({ baseVersion: 1, session: {
    title: 'Progressive core strength', kind: 'strength', day: 4,
    time: '04:00', duration: 35, intensity: 'moderate',
  } });
  expect(created.status).toBe(201);
  const added = created.body.sessions.find((s: { title: string }) => s.title === 'Progressive core strength');
  expect(added).toBeDefined();
  expect(added.fixed).toBe(false);

  const edited = await request(app).patch(`/api/sessions/${added.id}`).send({
    baseVersion: 2, patch: { duration: 40, title: 'Core and hip stability' },
  });
  expect(edited.status).toBe(200);
  const completed = await request(app).patch(`/api/sessions/${added.id}`).send({
    baseVersion: 3, patch: { status: 'completed' },
  });
  expect(completed.status).toBe(200);
  expect(completed.body.sessions.find((s: { id: string }) => s.id === added.id).status).toBe('completed');
  expect(completed.body.history).toHaveLength(3);

  const forbidden = await request(app).patch(`/api/sessions/${added.id}`).send({
    baseVersion: 4, patch: { day: 1 },
  });
  expect(forbidden.status).toBe(400);
});

it('saves configurable match buffers and blocks conflicting event addition', async () => {
  const settings = await request(app).patch('/api/rules').send({
    baseVersion: 1,
    rules: { morning: '04:00', afternoon: '13:00', matchBufferDays: 2, maxDailyMinutes: 180, blockedDays: [] },
  });
  expect(settings.status).toBe(200);
  expect(settings.body.rules.matchBufferDays).toBe(2);
  const conflict = await request(app).post('/api/sessions').send({ baseVersion: 2, session: {
    title: 'Collision with practice', kind: 'practice', day: 1,
    time: '20:15', duration: 30, intensity: 'moderate',
  } });
  expect(conflict.status).toBe(400);
});

it('rejects a tampered preview', async () => {
  const preview = await request(app).post('/api/preview').send({ eventId: 's9', patch: { day: 3, time: '18:00' } });
  preview.body.proposed[0].duration = 999;
  const confirmed = await request(app).post('/api/confirm').send(preview.body);
  expect(confirmed.status).toBe(400);
});
