import { expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { emptyAthletePlan, memoryRepository, PlanStore, resetMemory } from '../src/store';
import { offlineBlueprint } from '../src/program-planner';
import { addDays } from '../../shared/calendar';
import { previewFixture } from '../../shared/dated-schedule';
import { prescribe, type Recipe } from '../../shared/prescription';
import { buildProgramPreview, positions, validateProgramInput, type ProgramInput, type ProgramWeek } from '../../shared/program';
import { progressSeries, workoutMetrics } from '../../shared/performance';
import type { Session } from '../../shared/types';

const input:ProgramInput={
  position:'CM',goal:'pro-trials',trainingFocus:'soccer',level:'advanced',durationWeeks:12,
  morningOnly:true,usualTrainingDays:6,fastExposure:true,equipment:'Full commercial gym, field and track',notes:'',
  startWeek:'2026-12-28',practiceDays:[],practiceTime:'20:00',matchDay:null,matchTime:'15:00',addTeamEvents:false
};
function athlete() {
  const plan=emptyAthletePlan();
  plan.rules.morning='05:00';
  plan.rules.unavailable={days:[0,1,2,3,4],start:'07:45',end:'16:45'};
  return plan;
}
function generate(opts:Partial<ProgramInput>={},plan=athlete()) {
  const p=validateProgramInput({...input,...opts});
  return buildProgramPreview(plan,p,offlineBlueprint(p),'demo');
}
const booked=(w:ProgramWeek)=>w.suggestions.flatMap(i=>i.session?[i.session]:[]).sort((a,b)=>a.day-b.day);
const find=(w:ProgramWeek,lane:Recipe['lane'])=>booked(w).find(s=>s.details?.local?.lane===lane)!;
const lines=(s:Session)=>s.details!.exercises.join(' ');

it('fills six mornings without phantom cover and persists all twelve weeks',async()=>{
  const p=generate();
  for (const w of p.weeks) {
    const rows=booked(w);
    expect(w.suggestions).toHaveLength(6);
    expect(rows.map(s=>s.day)).toEqual([0,1,2,3,4,5]);
    expect(rows.every(s=>s.time==='05:00')).toBe(true);
    expect(JSON.stringify(w)).not.toContain('No available afternoon');
    if (w.number%4===0) expect(rows.every(s=>s.intensity==='low')).toBe(true);
    else expect(rows.map(s=>s.details!.local!.lane)).toEqual(['lower','receive','speed','upper','capacity','control']);
  }
  const ids=p.weeks.flatMap(booked).map(s=>s.id);
  const saved=await new PlanStore(memoryRepository(athlete())).saveProgramPreview(p,ids);
  expect(saved.programs?.[0].approved).toBe(72);
  expect(generate({},saved).weeks.flatMap(booked)).toHaveLength(0);
});

it('distinguishes interval phases, sprint exposures, soccer decisions and easy weeks',()=>{
  const w=generate().weeks;
  const capacity=(n:number)=>find(w[n-1],'capacity');
  expect(lines(capacity(1))).toContain('2 × 4 min conversational');
  expect(lines(capacity(3))).toContain('4 × 4 min conversational');
  expect(lines(capacity(5))).toContain('7–8/10');
  expect(lines(capacity(7))).toContain('15 s fast controlled');
  expect(lines(capacity(11))).toContain('relaxed running');
  expect(lines(find(w[6],'speed'))).toContain('3 brisk runs');
  expect(lines(find(w[8],'speed'))).toContain('15 m fast relaxed stride');
  expect(lines(find(w[0],'receive'))).toContain('free half-turn');
  expect(lines(find(w[4],'upper'))).toContain('Rotate the chest');
  expect(lines(find(w[4],'lower'))).toContain('resist leaning');
  for (const n of [1,2,3,5,6,7,9,10,11]) {
    expect(workoutMetrics(capacity(n))).toEqual(['distance']);
    expect(capacity(n).intensity).toBe([5,6,7,9].includes(n)?'high':'moderate');
    expect(capacity(n).details!.exercises[1]).toEqual(capacity(1).details!.exercises[1]);
  }
});

it('keeps missing exposure, low frequency, fixtures and blocked mornings distinct',()=>{
  for (const opts of [{fastExposure:false},{level:'intermediate' as const},{usualTrainingDays:4},{position:'GK' as const},{practiceDays:[1]}]) {
    const w=generate(opts).weeks[4];
    expect(find(w,'capacity').intensity).toBe('moderate');
    expect(lines(find(w,'capacity'))).not.toMatch(/7–8\/10/);
  }
  const gk=generate({position:'GK'}).weeks[4];
  expect(workoutMetrics(find(gk,'capacity'))).toEqual([]);
  expect(lines(find(gk,'capacity'))).toContain('shuffle');
  const team=generate({matchDay:5}).weeks[4];
  expect(booked(team).some(s=>s.details?.local?.lane==='capacity')).toBe(false);
  const blocked=athlete();
  blocked.rules.blockedDays=[0,1,2,3,4,5,6];
  const held=generate({},blocked).weeks[0];
  expect(held.suggestions.some(i=>i.flagged)).toBe(true);
  expect(JSON.stringify(held)).not.toMatch(/No available afternoon/);
});

it('replaces individual endurance when a new match lands without silently saving the preview',async()=>{
  const p=generate(),w=p.weeks[4],store=new PlanStore(memoryRepository(athlete()));
  await store.saveProgramPreview(p,p.weeks.flatMap(booked).map(s=>s.id));
  const plan=await store.getPlan(w.weekStart);
  const match:Session={id:'new',title:'Cup',kind:'match',status:'planned',day:5,time:'15:00',duration:90,fixed:true,intensity:'high'};
  const preview=previewFixture(plan,null,match);
  expect(preview.warnings).toEqual([]);
  expect(preview.proposed.find(s=>s.id===find(w,'capacity').id)?.status).toBe('canceled');
  const active=preview.proposed.filter(s=>s.status!=='canceled');
  expect(new Set(active.map(s=>s.day)).size).toBe(6);
  expect(active.every(s=>s.fixed||s.time==='05:00')).toBe(true);
  expect((await store.getPlan(w.weekStart)).sessions).toEqual(plan.sessions);
});

it('prompts a small load increase only for repeated success on the same lift',()=>{
  const plan=athlete(), [first,second,third]=generate().weeks;
  const log=(w:ProgramWeek):Session=>{
    const s=find(w,'lower');
    return {...s,status:'completed',result:{minutes:s.duration,rpe:6,loadLb:105,jumpCm:190}};
  };
  const a=log(first), b=log(second), next=find(third,'lower');
  plan.weeks={[first.weekStart]:[a],[second.weekStart]:[b]};
  const guide=()=>prescribe(next,plan,third.weekStart);
  expect(guide().rationale).toContain('smallest available increase');
  expect(guide().exercises.join(' ')).toContain('3 × 6 barbell');
  a.result!.loadLb=95;
  expect(guide().rationale).not.toContain('smallest available increase');
  b.result!.rpe=9;
  expect(workoutMetrics(next,plan,third.weekStart)).toEqual(['weight']);
  expect(guide().exercises.join(' ')).not.toContain('standing broad jump');
  plan.readiness={[third.weekStart]:{preference:'light',sleepHours:7,soreness:1,fatigue:1}};
  expect(workoutMetrics(next,plan,third.weekStart)).toEqual([]);
  expect(guide().exercises.join(' ')).not.toContain('barbell');
});

it('keeps the guide and the form in sync after hard efforts and ignores future logs',()=>{
  const plan=athlete(), w=generate().weeks[4], run=find(w,'capacity'), upper=find(w,'upper');
  const hard={...upper,status:'completed' as const,result:{minutes:40,rpe:9}};
  plan.weeks={[w.weekStart]:[hard]};
  expect(workoutMetrics(run,plan,w.weekStart)).toEqual([]);
  expect(prescribe(run,plan,w.weekStart).exercises.join(' ')).not.toMatch(/7–8|4 min benchmark/);
  hard.day=run.day+1;
  expect(workoutMetrics(run,plan,w.weekStart)).toEqual(['distance']);
  expect(prescribe(run,plan,w.weekStart).exercises.join(' ')).toContain('7–8/10');
  const old=structuredClone(run);
  delete old.details!.local!.revision;
  expect(workoutMetrics(old)).toEqual([]);
  expect(prescribe(old,plan,w.weekStart).exercises.join(' ')).toContain('carry for 30 s');
});

it('supports all roles within stored instruction and timing limits',()=>{
  for (const position of positions) for (const w of generate({position}).weeks) {
    for (const s of booked(w)) {
      let minute=0;
      const steps=s.details!.exercises;
      expect(steps.length).toBeLessThanOrEqual(8);
      for(const line of steps) {
        const clock=line.match(/\[(\d+)–(\d+) min\]$/)!;
        expect(Number(clock[1])).toBe(minute);
        expect(Number(clock[2])).toBeGreaterThan(minute);
        minute=Number(clock[2]);
        expect(line.length).toBeLessThanOrEqual(200);
      }
      expect(minute).toBe(s.duration);
    }
  }
});

it('saves optional jump and load together, rejects unrelated metrics and preserves prior views',async()=>{
  resetMemory();
  const {body:p}=await request(app).post('/api/program/generate').send(input).expect(200);
  const [first,second]=p.weeks as ProgramWeek[];
  const {body:saved}=await request(app).post('/api/program/confirm').send({
    previewId:p.previewId,baseVersion:p.baseVersion,selectedIds:[first,second].flatMap(booked).map(s=>s.id)
  }).expect(200);
  const complete=(w:ProgramWeek,lane:Recipe['lane'],baseVersion:number,measure:object)=>
    request(app).patch('/api/sessions/'+find(w,lane).id).send({weekStart:w.weekStart,baseVersion,
      patch:{status:'completed',result:{minutes:55,rpe:5,...measure}}});
  await complete(first,'upper',saved.version,{jumpCm:210}).expect(400);
  await complete(first,'lower',saved.version,{jumpCm:-10}).expect(400);
  const {body:one}=await complete(first,'lower',saved.version,{loadLb:110,jumpCm:198}).expect(200);
  const {body:two}=await complete(second,'lower',one.version,{loadLb:110,jumpCm:202}).expect(200);
  const {body:three}=await complete(second,'capacity',two.version,{intervalMeters:615}).expect(200);
  const series=(week:string)=>progressSeries(three,week);
  expect(series(first.weekStart).find(s=>s.metric==='jump')?.latest.value).toBe(198);
  expect(series(second.weekStart).find(s=>s.metric==='jump')?.latest.value).toBe(202);
  expect(series(second.weekStart).find(s=>s.metric==='weight')?.count).toBe(2);
  expect(series(second.weekStart).find(s=>s.metric==='distance')?.latest.value).toBe(615);
  expect(series(addDays(first.weekStart,-7))).toEqual([]);
});
