import { coachingResponse } from './fixtures/coach-response';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { resetMemory } from '../src/store';
import { offlineBlueprint } from '../src/program-planner';
import { DEMO_WEEK } from '../../shared/calendar';
import type { ProgramInput, ProgramPreview } from '../../shared/program';

const input: ProgramInput = { position: 'CB', goal: 'speed', level: 'advanced', durationWeeks: 4, startWeek: DEMO_WEEK,
  practiceDays: [], matchDay: null, practiceTime: '20:00', matchTime: '15:00', addTeamEvents: false, equipment: 'Dumbbells', notes: '' };
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); resetMemory(); });

it('uses the model response through both normal routes and makes each output a reviewable proposal', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'fixture-key');
  const blueprint = offlineBlueprint(input);
  const provider = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const name = body.response_format.json_schema.name;
    expect(body.response_format.json_schema.strict).toBe(true);
    const response = name === 'soccer_workouts' ? { summary: 'Fixture response', workouts: [blueprint.phases[0].workouts[1]] } : coachingResponse(input, i => i === 1 ? [
      {day:1, templateIndex:1, purpose:'missing-practice'}, {day:5, templateIndex:5, purpose:'missing-match'},
    ] : []);
    return Response.json({ choices: [{ message: { content: JSON.stringify(response) } }] });
  });
  vi.stubGlobal('fetch', provider);
  for (const [route, body] of [['ai', { position: 'CB', goal: 'speed', notes: '' }], ['program', input]] as const) {
    const response = await request(app).post(`/api/${route}/generate`).send(body);
    expect(response.status).toBe(200); expect(response.body.source).toBe('ai'); expect(response.body.previewId).toBeTruthy();
    if (route === 'program') {
      const weeks = (response.body as ProgramPreview).weeks;
      expect(weeks[0].suggestions.some(s => s.soloFor)).toBe(false); // Saved team events in the demo week.
      expect(weeks[1].suggestions.filter(s => s.session && s.soloFor).map(s => s.soloFor)).toEqual(['practice', 'match']);
    }
  }
  expect(provider).toHaveBeenCalledTimes(2);
  expect((await request(app).get('/api/plan')).body.version).toBe(1);
});

it('rejects a malformed provider response before anything is saved', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'fixture-key');
  vi.stubGlobal('fetch', async () => Response.json({ choices: [{ message: { content: '{"workouts":[]}' } }] }));
  expect((await request(app).post('/api/program/generate').send(input)).status).toBe(502);
  expect((await request(app).get('/api/plan')).body.history).toEqual([]);
});
