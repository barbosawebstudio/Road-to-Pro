import {expect,it} from 'vitest';
import {addDays} from '../../shared/calendar';
import {buildProgramPreview,validateProgramInput,type ProgramInput} from '../../shared/program';
import {prescribe} from '../../shared/prescription';
import {isSessionResult,workoutMetric} from '../../shared/performance';
import {placeAffected} from '../../shared/scheduler';
import {emptyAthletePlan} from '../src/store';
import {offlineBlueprint} from '../src/program-planner';
import {recentHardEfforts} from '../../shared/local-coach';
import type {Session} from '../../shared/types';

const profile:ProgramInput={position:'CM',level:'advanced',goal:'pro-trials',durationWeeks:12,startWeek:'2026-12-28',
 practiceDays:[],matchDay:null,practiceTime:'20:00',matchTime:'15:00',addTeamEvents:false,
 equipment:'Full commercial gym, track and ball',notes:'',usualTrainingDays:6,fastExposure:true};
const sessions=(p:ReturnType<typeof buildProgramPreview>,week:number)=>p.weeks[week-1].suggestions.flatMap(s=>s.session?[s.session]:[]);
function make(overrides:Partial<ProgramInput>={},plan=emptyAthletePlan()){
 const input=validateProgramInput({...profile,...overrides});
 return buildProgramPreview(plan,input,offlineBlueprint(input),'demo');
}
const speed=(p:ReturnType<typeof make>,week:number)=>sessions(p,week).find(s=>s.details?.local?.lane==='speed')!;
const lower=(p:ReturnType<typeof make>,week:number)=>sessions(p,week).find(s=>s.details?.local?.lane==='lower')!;
const instructions=(s:Session)=>s.details!.exercises.join(' ');

it('changes actual drills across phases, with recent fast exposure gating advanced work',()=>{
 const p=make();
 expect(instructions(lower(p,1))).toContain('low vertical jumps');
 expect(instructions(lower(p,5))).toContain('broad jumps');
 expect(instructions(lower(p,7))).toContain('lateral hops');
 expect(instructions(speed(p,5))).toContain('fast relaxed stride');
 expect(instructions(speed(p,7))).toContain('brisk runs');
 const introductory=make({fastExposure:false});
 expect(instructions(speed(introductory,5))).not.toContain('fast relaxed stride');
 expect(instructions(lower(introductory,7))).not.toContain('lateral hops');
 expect(sessions(p,12).every(s=>s.intensity==='low')).toBe(true);
 expect(instructions(lower(p,10))).toContain('2 × 5');
});

it('uses targeted control work and a consistent four-minute physical benchmark',()=>{
 const p=make({trainingFocus:'physical',goal:'match-fitness'});
 const control=sessions(p,1).find(s=>s.details?.local?.lane==='control')!;
 for(const phrase of ['bridge walkouts','hip adduction','bent-knee calf raises','single-leg reaches','bird dogs'])
   expect(instructions(control)).toContain(phrase);
 const aerobic=(week:number)=>sessions(p,week).find(s=>s.details?.local?.lane==='capacity')!;
 const benchmark=(s:Session)=>s.details!.exercises.find(e=>e.startsWith('4 min benchmark'))?.split(' [')[0];
 expect(benchmark(aerobic(1))).toBeTruthy();
 expect(benchmark(aerobic(5))).toBe(benchmark(aerobic(1)));
 const hard=sessions(p,5).find(s=>s.details?.local?.lane==='capacity'&&s.intensity==='high')!;
 expect(instructions(hard)).toContain('7–8/10');
});

it('supports morning-only scheduling without doubles and keeps the slot when replanning',()=>{
 const plan=emptyAthletePlan();
 Object.assign(plan.rules,{morning:'05:00',afternoon:'17:00',unavailable:{days:[0,1,2,3,4],start:'07:45',end:'23:59'}});
 const p=make({morningOnly:true,doubleDays:[1,3],usualTrainingDays:5},plan);
 expect(p.input.doubleDays).toEqual([]);
 for(const week of p.weeks){
   const list=sessions(p,week.number);
   expect(list.length).toBeLessThanOrEqual(5);
   expect(new Set(list.map(s=>s.day)).size).toBe(list.length);
   expect(list.every(s=>s.time==='05:00'&&s.details?.morningOnly)).toBe(true);
 }
 expect(sessions(p,1).some(s=>s.details?.local?.lane==='capacity')).toBe(true);
 expect(sessions(p,1).some(s=>s.details?.local?.lane==='lower')).toBe(true);
 expect(sessions(p,1).some(s=>s.details?.local?.lane==='upper')).toBe(true);
 const field=sessions(p,1).find(s=>s.kind==='field')!;
 expect(field).toBeDefined();
 expect(placeAffected([{...field,time:'17:00'}],[{...field,time:'17:00'}],plan.rules,[]).proposed[0].time).toBe('05:00');
});

it('logs a comparable sprint benchmark, rejects invalid times, and suppresses speed on light check-ins',()=>{
 const p=make(), first=speed(p,1), next=speed(p,2), plan=emptyAthletePlan();
 const result={minutes:first.duration,rpe:6,sprintSeconds:2.31};
 expect(isSessionResult(result)).toBe(true);
 expect(isSessionResult({...result,sprintSeconds:-1})).toBe(false);
 expect(isSessionResult({...result,sprintSeconds:Infinity})).toBe(false);
 expect(workoutMetric(first)).toBe('sprint');
 plan.weeks={[p.weeks[0].weekStart]:[{...first,status:'completed',result}]};
 expect(prescribe(next,plan,p.weeks[1].weekStart).rationale).toContain('2.31 s');
 const date=addDays(p.weeks[1].weekStart,next.day);
 plan.readiness={[date]:{sleepHours:5,fatigue:4,soreness:2,preference:'usual'}};
 expect(workoutMetric(next,plan,p.weeks[1].weekStart)).toBeUndefined();
 expect(prescribe(next,plan,p.weeks[1].weekStart).exercises.join(' ')).not.toContain('accelerations');
});

it('reduces work after multiple logged hard efforts and ignores future and unlogged work',()=>{
 const p=make(), target=speed(p,5), week=p.weeks[4].weekStart, date=addDays(week,target.day), plan=emptyAthletePlan();
 const logged=(day:number,id:string):Session=>({...target,id,day,status:'completed',result:{minutes:50,rpe:8}});
 plan.weeks={[week]:[logged(target.day-1,'one'),logged(target.day-2,'two'),logged(target.day+1,'future')]};
 // Speed is normally placed Wednesday; only the two prior sessions count.
 expect(recentHardEfforts(plan,date)).toBe(2);
 expect(prescribe(target,plan,week).rationale).toContain('Two hard efforts');
 expect(prescribe(target,plan,week).exercises.join(' ')).not.toContain('fast relaxed stride');
});
