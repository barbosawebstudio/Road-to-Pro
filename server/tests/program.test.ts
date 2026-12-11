import { describe, expect, it, beforeEach } from 'vitest';
import request from 'supertest';
import { buildProgramPreview, validateProgramInput, positions, type ProgramInput } from '../../shared/program';
import { offlineBlueprint } from '../src/program-planner';
import { seedPlan } from '../../shared/seed';
import { DEMO_WEEK } from '../../shared/calendar';
import { app } from '../src/app';
import { resetMemory } from '../src/store';

const input:ProgramInput = {position:'CM',goal:'pro-trials',level:'advanced',durationWeeks:12,
  startWeek:DEMO_WEEK,practiceDays:[1,3],matchDay:5,practiceTime:'20:00',matchTime:'15:00',
  addTeamEvents:true,equipment:'30 lb dumbbells and bench',notes:''};

beforeEach(()=>{resetMemory();delete process.env.OPENAI_API_KEY});

describe('multi-week scheduler',()=>{
  it('creates 12 dated weeks, four progressive phases, and preserves original matches and completed sessions',()=>{
    const plan=seedPlan();
    const p=buildProgramPreview(plan,input,offlineBlueprint(input),'demo','test-id',(() => {let n=0; return ()=>`proposal-${++n}`})());
    expect(p.weeks).toHaveLength(12);
    expect(new Set(p.weeks.map(w=>w.phase)).size).toBe(4);
    expect(p.weeks[1].weekStart).toBe('2026-11-23');
    expect(p.weeks[11].weekStart).toBe('2027-02-01');
    expect(p.weeks[0].suggestions.every(s=>s.type==='workout')).toBe(true); // current week already has team fixtures
    expect(p.weeks[1].suggestions.filter(s=>s.type==='team')).toHaveLength(3);
    const planned=p.weeks.flatMap(w=>w.suggestions).filter(s=>s.type==='workout'&&s.session).map(s=>s.session!);
    expect(planned.length).toBeGreaterThan(12);
    expect(planned.every(s=>s.time===(s.kind==='field'?'13:00':'04:00'))).toBe(true);
    expect(planned.every(s=>s.details?.exercises.length)).toBe(true);
    expect(p.weeks[3].progression).toMatch(/deload/i);
    expect(plan.sessions.find(s=>s.id==='s4')?.status).toBe('completed');
    expect(plan.sessions.find(s=>s.id==='s9')?.day).toBe(5);
  });
  it('flags all workouts for review when every weekday is blocked',()=>{
    const plan=seedPlan();plan.rules.blockedDays=[0,1,2,3,4,5,6];
    const proposal=buildProgramPreview(plan,{...input, durationWeeks:4,addTeamEvents:false},offlineBlueprint({...input,durationWeeks:4}),'demo');
    const workouts=proposal.weeks.flatMap(w=>w.suggestions.filter(s=>s.type==='workout'));
    expect(workouts.length).toBeGreaterThan(0);
    expect(workouts.every(s=>s.flagged&&s.session===null)).toBe(true);
  });
  it('generates position-distinct instructions for all supported roles',()=>{
    const titles=new Set<string>();
    for(const position of positions){
      const program=offlineBlueprint({...input,position});
      expect(program.phases).toHaveLength(4);
      titles.add(program.phases[0].workouts[1].objective);
    }
    expect(titles.size).toBe(positions.length);
  });
  it('rejects match/practice collisions in input',()=>{
    expect(()=>validateProgramInput({...input,practiceDays:[1,5]})).toThrow();
  });
});

describe('program API workflow',()=>{
  it('previews, approves in one transaction, keeps existing sessions, and rejects stale confirmation',async()=>{
    const response=await request(app).post('/api/program/generate').send({...input,durationWeeks:4});
    expect(response.status).toBe(200);
    expect(response.body.source).toBe('demo');
    expect(response.body.weeks).toHaveLength(4);
    const valid=response.body.weeks.flatMap((w:any)=>w.suggestions.filter((s:any)=>!s.flagged).map((s:any)=>s.id));
    expect(valid.length).toBeGreaterThan(0);
    const saved=await request(app).post('/api/program/confirm').send({
      previewId:response.body.previewId,baseVersion:1,selectedIds:valid,
    });
    expect(saved.status).toBe(200);
    expect(saved.body.version).toBe(2);
    expect(saved.body.programs).toHaveLength(1);
    expect(saved.body.programs[0].approved).toBe(valid.length);
    expect(saved.body.history).toHaveLength(1);
    expect(saved.body.sessions.some((s:any)=>s.id==='s4'&&s.status==='completed')).toBe(true);
    const next=await request(app).get('/api/plan?week=2026-11-23');
    expect(next.status).toBe(200);
    expect(next.body.sessions.length).toBeGreaterThan(0);
    const retry=await request(app).post('/api/program/confirm').send({
      previewId:response.body.previewId,baseVersion:1,selectedIds:valid,
    });
    expect(retry.status).not.toBe(200);
  });
  it('rejects forged workout IDs and never saves a flagged workout',async()=>{
    const preview=await request(app).post('/api/program/generate').send({...input,durationWeeks:4});
    const result=await request(app).post('/api/program/confirm').send({previewId:preview.body.previewId,baseVersion:1,selectedIds:['forged-id']});
    expect(result.status).toBe(400);
    const plan=await request(app).get('/api/plan');
    expect(plan.body.version).toBe(1);
  });
  it('rejects stale previews after a calendar change',async()=>{
    const preview=await request(app).post('/api/program/generate').send({...input,durationWeeks:4});
    const versionChange=await request(app).patch('/api/rules').send({baseVersion:1,rules:{morning:'04:00',afternoon:'13:00',matchBufferDays:2,maxDailyMinutes:180,blockedDays:[]}});
    expect(versionChange.status).toBe(200);
    const id=preview.body.weeks.flatMap((w:any)=>w.suggestions).find((s:any)=>!s.flagged)?.id;
    const saved=await request(app).post('/api/program/confirm').send({previewId:preview.body.previewId,baseVersion:1,selectedIds:[id]});
    expect(saved.status).toBe(409);
  });
});

it('satisfies the placement invariants for all 36 position and program-length combinations', () => {
  for (const position of positions) for (const durationWeeks of [4, 8, 12] as const) {
    const profile: ProgramInput = { ...input, position, durationWeeks, startWeek: '2027-01-04', matchDay: 0 };
    const plan = seedPlan();
    plan.rules = { ...plan.rules, morning: '05:15', afternoon: '14:30', blockedDays: [4], maxDailyMinutes: 150 };
    const snapshot = structuredClone(plan);
    const preview = buildProgramPreview(plan, profile, offlineBlueprint(profile), 'demo');
    const placed = preview.weeks.flatMap((week, index) => week.suggestions.flatMap(s =>
      s.session ? [{ session: s.session, date: index * 7 + s.session.day }] : []));
    const matches = placed.filter(p => p.session.kind === 'match');
    const uniqueIds = new Set(placed.map(p => p.session.id));
    expect(uniqueIds.size).toBe(placed.length);
    for (const { session, date } of placed.filter(p => !p.session.fixed)) {
      expect(session.time).toBe(session.kind === 'field' ? '14:30' : '05:15');
      expect(session.day).not.toBe(4);
      if (session.intensity === 'high') expect(matches.every(m => Math.abs(m.date - date) > 1)).toBe(true);
      const sameDay = placed.filter(p => p.date === date);
      expect(sameDay.reduce((total, p) => total + p.session.duration, 0)).toBeLessThanOrEqual(150);
      const start = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
      expect(sameDay.every(({ session: other }) => other.id === session.id || start(other.time) + other.duration <= start(session.time) ||
        start(session.time) + session.duration <= start(other.time))).toBe(true);
    }
    expect(plan).toEqual(snapshot);
  }
});
