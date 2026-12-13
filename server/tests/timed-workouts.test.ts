import {expect,it} from 'vitest';
import {addDays} from '../../shared/calendar';
import {emptyAthletePlan} from '../src/store';
import {offlineBlueprint} from '../src/program-planner';
import {prescribe} from '../../shared/prescription';
import {buildProgramPreview,positions,type ProgramInput} from '../../shared/program';
import {isSessionResult,workoutMetric} from '../../shared/performance';

const input:ProgramInput = {
  position:'CM', level:'advanced', goal:'pro-trials', trainingFocus:'soccer', durationWeeks:12,
  usualTrainingDays:6, startWeek:'2026-12-14', practiceDays:[], matchDay:null,
  practiceTime:'20:00', matchTime:'15:00', equipment:'Full commercial gym, field and running track', addTeamEvents:true, notes:''
};
function generate(overrides:Partial<ProgramInput>={}) {
  const profile={...input,...overrides};
  return buildProgramPreview(emptyAthletePlan(),profile,offlineBlueprint(profile),'demo');
}

it.each(['physical','soccer'] as const)('accounts for every minute and fits stored instruction limits in %s mode',trainingFocus=>{
  for (const position of positions) for (const goal of ['pro-trials','match-fitness','recovery'] as const) {
    const p=generate({trainingFocus,position,goal,doubleDays:[0,1,3]});
    for (const week of p.weeks) for (const {session:s} of week.suggestions) {
      if (!s || s.fixed) continue;
      let elapsed=0;
      expect(s.details!.exercises.length).toBeLessThanOrEqual(8);
      for (const line of s.details!.exercises) {
        expect(line.length).toBeLessThanOrEqual(200);
        const interval=line.match(/\[(\d+)–(\d+) min\]$/);
        expect(interval?.[1]).toBe(String(elapsed));
        expect(Number(interval![2])).toBeGreaterThan(elapsed);
        elapsed=Number(interval![2]);
      }
      expect(elapsed).toBe(s.duration);
      expect(s.details!.rationale.length).toBeLessThanOrEqual(300);
      if(trainingFocus==='physical')expect(s.details!.exercises.join(' ')).not.toMatch(/gate|pass through|dribbl|with the ball/i);
    }
  }
});

it('uses past accuracy to adapt practice while keeping the 20-pass benchmark identical',()=>{
  const p=generate();
  const first=p.weeks[0].suggestions.find(x=>x.session?.details?.local?.lane==='receive')!.session!;
  const next=p.weeks[1].suggestions.find(x=>x.session?.details?.local?.lane==='receive')!.session!;
  const plan=emptyAthletePlan();
  const result={minutes:55,rpe:5,skillScore:18};
  plan.weeks={[input.startWeek]:[{...first,status:'completed',result}]};
  const guide=()=>prescribe(next,plan,addDays(input.startWeek,7));
  const benchmark=(lines:string[])=>lines.find(x=>x.startsWith('Accuracy check'))!.split(' [')[0];
  expect(guide().exercises.join(' ')).toContain('two-touch limit');
  const original=benchmark(guide().exercises);
  result.skillScore=9;
  expect(guide().exercises.join(' ')).toContain('Allow extra touches');
  expect(benchmark(guide().exercises)).toBe(original);
  result.rpe=9; result.skillScore=20;
  expect(guide().exercises.join(' ')).toContain('Allow extra touches');
  plan.readiness={[p.weeks[1].weekStart]:{fatigue:5,soreness:2,sleepHours:7,preference:'usual'}};
  expect(guide().exercises.join(' ')).not.toContain('Accuracy check');
  expect(workoutMetric(next,plan,p.weeks[1].weekStart)).toBeUndefined();
});

it('keeps previous load and first-block distance visible with comparable equipment and role',()=>{
  const p=generate({trainingFocus:'physical'});
  const plan=emptyAthletePlan();
  for(const lane of ['lower','capacity']) {
    const s=p.weeks[0].suggestions.find(x=>x.session?.details?.local?.lane===lane)!.session!;
    const next=p.weeks[1].suggestions.find(x=>x.session?.details?.local?.lane===lane)!.session!;
    const result=lane==='lower'?{minutes:55,rpe:6,loadLb:95}:{minutes:55,rpe:6,intervalMeters:620};
    plan.weeks={[input.startWeek]:[{...s,status:'completed',result}]};
    expect(prescribe(next,plan,p.weeks[1].weekStart).rationale).toContain(lane==='lower'?'95 lb':'620 m');
  }
  expect(isSessionResult({minutes:55,rpe:5,skillScore:21})).toBe(false);
  expect(isSessionResult({minutes:55,rpe:5,loadLb:-1})).toBe(false);
});
