import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { addDays } from '../../shared/calendar';
import type { CoachSlot } from '../../shared/coach-week';
import { buildProgramPreview, validateProgramInput, type ProgramInput, type ProgramPreview } from '../../shared/program';
import { duringUnavailableHours } from '../../shared/scheduler';
import type { Plan, Session } from '../../shared/types';
import { createApp } from '../src/app';
import { emptyAthletePlan, memoryRepository, PlanStore } from '../src/store';
import { offlineBlueprint } from '../src/program-planner';
import { coachingResponse, individual } from './fixtures/coach-response';

const input: ProgramInput = { position:'CM', level:'advanced', goal:'pro-trials', startWeek:'2027-01-04', durationWeeks:4,
  matchDay:null, practiceDays:[], matchTime:'15:00', practiceTime:'19:00', equipment:'Gym, track', notes:'', addTeamEvents:false };
const next = addDays(input.startWeek, 7);
const initials = (a = emptyAthletePlan(), b = emptyAthletePlan()) => {
  const stores = new Map([['alpha',new PlanStore(memoryRepository(a))], ['beta',new PlanStore(memoryRepository(b))]]);
  const http = request(createApp({config:{mode:'accounts', url:'https://fixture.invalid',publishableKey:'fixture'},
    async resolve(token) { const store = stores.get(token ?? ''); return store ? {store, owner:token!} : null; }}));
  return { http, stores };
};
const auth = (athlete: string) => ({Authorization:'Bearer '+athlete});
const event = (kind: Session['kind'], day: number, overrides: Partial<Session> = {}): Session => ({
  id: 'local-' + kind, kind, title:'Private event title', day, time:'18:00', duration:45, fixed:kind === 'match' || kind === 'practice',
  intensity:'moderate', status:'planned', ...overrides,
});
const dated = (plan: Plan, slots: CoachSlot[], settings = input) =>
  buildProgramPreview(plan, settings, coachingResponse(settings, i => i === 0 ? slots : []), 'ai');
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('dated AI coaching', () => {
  it.each([4,8,12] as const)('uses the actual choices over %i weeks, including weeks with zero or one workout', durationWeeks => {
    const settings = {...input,durationWeeks};
    const plan = emptyAthletePlan();
    const original = structuredClone(plan);
    const p = buildProgramPreview(plan, settings, coachingResponse(settings), 'ai');
    expect(p.weeks).toHaveLength(durationWeeks);
    for (const [i,w] of p.weeks.entries()) {
      const placed = w.suggestions.flatMap(s => s.session ? [s.session] : []);
      expect(w.coach?.rationale).toMatch('Week '+(i+1));
      expect(w.coach?.committedPerDay).toEqual([0,0,0,0,0,0,0]);
      expect(placed.map(s => [s.day,s.time])).toEqual(i % 4 === 0 ? [[0,'04:00'],[0,'13:00']] : i % 4 === 2 ? [] : [[4,'04:00']]);
      expect(placed.every(s => s.details?.exercises.length)).toBe(true);
    }
    expect(plan).toEqual(original);
  });

  it('holds conflicts on the proposed date instead of moving work onto rest days', () => {
    const plan = emptyAthletePlan();
    plan.rules.blockedDays = [0];
    plan.rules.unavailable = {days:[1], start:'07:45',end:'16:45'};
    plan.readiness = { [addDays(input.startWeek, 2)]: {preference:'rest',sleepHours:6,fatigue:4,soreness:3} };
    plan.weeks = { [input.startWeek]: [event('match',4),event('prehab',6,{time:'04:00',status:'completed'})] };
    const p = dated(plan, [individual(0,0),individual(1,1),individual(2,2),individual(4,1),individual(6,0)]);
    const week = p.weeks[0];
    expect(week.suggestions).toHaveLength(4);
    expect(week.suggestions.every(s => s.flagged && s.session === null)).toBe(true);
    for (const reason of ['blocked','unavailable','check-in','match']) expect(week.suggestions.some(s => s.explanation.includes(reason))).toBe(true);
    expect(week.soloNotes?.join(' ')).toMatch(/Sunday already has a booked physical session/);
    expect(week.coach?.committedPerDay).toEqual([0,0,0,0,1,0,1]);
  });

  it('counts recurring practices without saving their placeholders and respects cancellation and the next week’s match', () => {
    const plan = emptyAthletePlan();
    plan.weeks = { [next]:[event('match',0,{intensity:'high'})] };
    const settings = {...input,practiceDays:[1],addTeamEvents:false};
    const p = dated(plan,[individual(1,0),{day:3,templateIndex:1,purpose:'missing-practice'},individual(6,3)],settings);
    expect(p.weeks[0].coach?.committedPerDay[1]).toBe(1);
    expect(p.weeks[0].suggestions.map(s=>s.flagged)).toEqual([false,true,true]);
    expect(p.weeks[0].suggestions.every(s=>s.type==='workout')).toBe(true);
    plan.weeks[input.startWeek] = [event('practice',1,{status:'canceled'})];
    const cover = dated(plan,[{day:3,templateIndex:1,purpose:'missing-practice'}],settings).weeks[0];
    expect(cover.coach?.committedPerDay[1]).toBe(0);
    expect(cover.suggestions[0].session?.details?.soloFor).toBe('practice');
  });

  it('preserves explicit light days, deloads, daily minutes and already declined training', () => {
    const plan = emptyAthletePlan();
    plan.rules.maxDailyMinutes = 70;
    plan.weeks = { [input.startWeek]:[event('field',3,{time:'13:00',status:'canceled'})] };
    plan.readiness = { [addDays(input.startWeek,1)]:{preference:'light',sleepHours:6,fatigue:3,soreness:2} };
    const response = coachingResponse(input, i => i === 0 ? [individual(0,0),individual(0,1),individual(1,2),individual(1,5),individual(3,1)]
      : i === 3 ? [individual(2,0),individual(2,1)] : []);
    const p = buildProgramPreview(plan,input,response,'ai');
    expect(p.weeks[0].suggestions.map(s=>s.flagged)).toEqual([false,true,false,true,true]);
    expect(p.weeks[3].suggestions[0].session?.intensity).toBe('low');
    expect(p.weeks[3].suggestions[1].explanation).toMatch(/lighter week/);
  });

  it('applies unavailable hours at the edges and preserves them when older callers save other rules', async () => {
    const {http} = initials();
    const rules = { ...emptyAthletePlan().rules, unavailable:{days:[0,1,2,3,4],start:'07:45',end:'16:45'} };
    const put = (version: number, values: object) => http.patch('/api/rules').set(auth('alpha')).send({baseVersion:version,rules:values});
    expect((await put(1,rules)).status).toBe(200);
    for(const [time,expected] of [['07:00',false],['07:01',true],['16:44',true],['16:45',false]] as const) {
      expect(duringUnavailableHours(event('field',0,{time,duration:45}), rules)).toBe(expected);
    }
    const older = {...emptyAthletePlan().rules, morning:'05:00'};
    expect((await put(2,older)).body.rules.unavailable).toEqual(rules.unavailable);
    expect((await put(3,{...older,unavailable:{...rules.unavailable,end:'01:00'}})).status).toBe(400);
    expect((await put(3,{...older,unavailable:null})).body.rules.unavailable).toBeUndefined();
  });

  it('requires explicit dates, valid phase references, and one workout per physical or field slot', () => {
    const plan = emptyAthletePlan();
    for (const invalid of [
      (b: ReturnType<typeof coachingResponse>) => b.coachWeeks.pop(),
      (b: ReturnType<typeof coachingResponse>) => { b.coachWeeks[1].weekStart = input.startWeek; },
      (b: ReturnType<typeof coachingResponse>) => { b.coachWeeks[0].slots = [individual(7,0)]; },
      (b: ReturnType<typeof coachingResponse>) => { b.coachWeeks[0].slots = [individual(0,7)]; },
      (b: ReturnType<typeof coachingResponse>) => { b.coachWeeks[0].slots = [individual(1,0),individual(1,2)]; },
      (b: ReturnType<typeof coachingResponse>) => { b.coachWeeks[0].slots = [{day:0,templateIndex:0,purpose:'missing-match'}]; },
    ]) {
      const b = coachingResponse(input); invalid(b);
      expect(() => buildProgramPreview(plan,input,b,'ai')).toThrow();
    }
    expect(() => validateProgramInput({...input,usualTrainingDays:8})).toThrow();
    expect(() => validateProgramInput({...input,trainingFocus:'made-up'})).toThrow();
  });

  it('sends only each athlete’s context and saves recommendations and profile only after their own approval', async () => {
    vi.stubEnv('OPENAI_API_KEY','fixture-server-key');
    const alpha = emptyAthletePlan(), beta = emptyAthletePlan();
    const earlier = addDays(input.startWeek,-7);
    alpha.weeks = {[earlier]: [event('field',3,{status:'completed',result:{minutes:42,rpe:5}})]};
    alpha.readiness = {[addDays(input.startWeek,-2)]:{sleepHours:7.5,soreness:2,fatigue:2,preference:'usual'}};
    beta.rules.blockedDays = [0,1];
    const {http} = initials(alpha,beta);
    const requests: any[] = [];
    vi.stubGlobal('fetch',async (_url:string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body.response_format.json_schema.schema.required).toContain('coachWeeks');
      const context = JSON.parse(body.messages[1].content);
      requests.push(context);
      const available = !context.schedulingRules.blockedDays.includes(0);
      const response = coachingResponse(context.athlete, i => i === 0 ? (available ? [individual(0,0),individual(0,1)] : [individual(3,2)]) : []);
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(response)}}]});
    });
    const generate = (person:string,profile:ProgramInput) => http.post('/api/program/generate').set(auth(person)).send({...profile,athleteId:'other',coachWeeks:[]});
    const a = await generate('alpha',{...input,trainingFocus:'physical',usualTrainingDays:5,notes:'Prefer physical preparation'});
    const b = await generate('beta',{...input,position:'GK',level:'intermediate',notes:'Weekend league'});
    expect([a.status,b.status]).toEqual([200,200]);
    const pa = a.body as ProgramPreview;
    expect(pa.weeks[0].suggestions.map(s=>s.session?.day)).toEqual([0,0]);
    expect(b.body.weeks[0].suggestions.map((s:any)=>s.session?.day)).toEqual([3]);
    expect(requests[0].recentPerformance[1]).toMatchObject({minutes:42,load:210});
    expect(requests[0].checkIns).toHaveLength(1);
    expect(requests[1].recentPerformance[1]).toMatchObject({recorded:0,minutes:null});
    expect(requests[1].checkIns).toEqual([]);
    expect(JSON.stringify(requests[1])).not.toContain('Prefer physical preparation');
    for (const c of requests) {
      expect(JSON.stringify(c)).not.toMatch(/Private event title|local-field|fixture-server-key|athleteId|coachingProfile|Bearer/);
    }
    const before = await http.get('/api/plan').set(auth('alpha'));
    expect(before.body.coachingProfile).toBeUndefined(); expect(before.body.version).toBe(1);
    const approval = {previewId:pa.previewId,baseVersion:pa.baseVersion,selectedIds:pa.weeks[0].suggestions.map(s=>s.id)};
    expect((await http.post('/api/program/confirm').set(auth('beta')).send(approval)).status).toBe(400);
    const saved = await http.post('/api/program/confirm').set(auth('alpha')).send(approval);
    expect(saved.status).toBe(200);
    const read = await http.get('/api/plan?week='+input.startWeek).set(auth('alpha'));
    expect(read.body.coachingProfile).toMatchObject({position:'CM',usualTrainingDays:5,trainingFocus:'physical'});
    expect(read.body.programs[0].coachNotes).toEqual([{weekStart:input.startWeek,rationale:pa.weeks[0].coach!.rationale}]);
    expect(read.body.sessions).toHaveLength(2);
    expect((await http.get('/api/plan').set(auth('beta'))).body.coachingProfile).toBeUndefined();
    expect((await generate('alpha',input)).body.weeks[0].suggestions).toEqual([]);
    expect((await http.get('/api/plan').set(auth('alpha'))).body.history).toHaveLength(1);
  });

  it('preserves manual days with a provider, and never sends data or labels a template as AI without a key', async () => {
    const {http} = initials();
    const fake = vi.fn(async (_url:string, init:RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body.response_format.json_schema.schema.properties.coachWeeks).toBeUndefined();
      return Response.json({choices:[{message:{content:JSON.stringify(offlineBlueprint(input))}}]});
    });
    vi.stubGlobal('fetch',fake);
    vi.stubEnv('OPENAI_API_KEY','');
    const settings = {...input,trainingFocus:'physical',doubleDays:[0,1,3]};
    const demo = await http.post('/api/program/generate').set(auth('alpha')).send(settings);
    expect(demo.status).toBe(200); expect(demo.body.source).toBe('demo'); expect(fake).not.toHaveBeenCalled();
    const sessions = (demo.body as ProgramPreview).weeks.flatMap(w=>w.suggestions.flatMap(s=>s.session ? [s.session] : []));
    expect(sessions.length).toBeGreaterThan(6);
    expect(JSON.stringify(sessions)).not.toMatch(/dribbl|ball work|passing|receive and pass|technical touches/i);
    vi.stubEnv('OPENAI_API_KEY','fixture-server-key');
    const manual = await http.post('/api/program/generate').set(auth('alpha')).send({...input,doubleDays:[0,1,3]});
    expect(manual.status).toBe(200); expect(manual.body.source).toBe('ai'); expect(manual.body.weeks[0].coach).toBeUndefined();
    expect(fake).toHaveBeenCalledTimes(1);
  });

  it.each(['missing-week','refusal','truncated','invalid-key','quota'] as const)('handles a provider %s without an unsafe fallback or a calendar write',async kind => {
    const {http} = initials();
    vi.stubEnv('OPENAI_API_KEY','fixture');
    vi.stubGlobal('fetch',async () => {
      if (kind === 'invalid-key' || kind === 'quota') return new Response(null, {status:kind === 'quota' ? 429 : 401});
      const message = kind === 'refusal' ? {refusal:'Declined.'} : {content:JSON.stringify(kind === 'truncated' ? coachingResponse(input) : offlineBlueprint(input))};
      return Response.json({choices:[{finish_reason:kind === 'truncated' ? 'length' : 'stop',message}]});
    });
    const resp = await http.post('/api/program/generate').set(auth('alpha')).send(input);
    expect(resp.status).toBe(kind === 'quota' ? 503 : 502); expect(resp.body.previewId).toBeUndefined();
    expect((await http.get('/api/plan').set(auth('alpha'))).body).toMatchObject({version:1,history:[],sessions:[]});
  });
});
