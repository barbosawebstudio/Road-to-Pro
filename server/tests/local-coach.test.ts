import { describe, it, expect } from 'vitest';
import { buildProgramPreview, positions, type ProgramInput, type ProgramWeek } from '../../shared/program';
import { equipment, prescribe } from '../../shared/prescription';
import { offlineBlueprint } from '../src/program-planner';
import { emptyAthletePlan, memoryRepository, PlanStore } from '../src/store';
import { addDays } from '../../shared/calendar';
import { duringUnavailableHours } from '../../shared/scheduler';

const profile: ProgramInput = {
  position:'CM',level:'advanced',trainingFocus:'physical',usualTrainingDays:6,durationWeeks:12,
  practiceDays:[],matchDay:null,matchTime:'15:00',practiceTime:'20:00',addTeamEvents:true,
  startWeek:'2026-12-14',goal:'pro-trials',equipment:'Full commercial gym, barbells, dumbbells, squat racks, cable machines, track',notes:''
};
function preview(p: Partial<ProgramInput> = {},plan = emptyAthletePlan()) {
  const input = {...profile,...p};
  return buildProgramPreview(plan,input,offlineBlueprint(input),'demo');
}
const sessions = (week:ProgramWeek) => week.suggestions.flatMap(s=>s.session?[s.session]:[]);
const lower = (week:ProgramWeek) => sessions(week).find(s=>s.details?.local?.lane === 'lower')!;
describe('Local coach',()=>{
  it('fits a CM around weekday shifts and saves all selected weeks',async()=>{
    const plan = emptyAthletePlan();
    Object.assign(plan.rules,{morning:'05:00',afternoon:'17:30',unavailable:{days:[0,1,2,3,4],start:'07:45',end:'16:45'}});
    const p = preview({},plan);
    expect(sessions(p.weeks[0])).toHaveLength(8);
    expect(sessions(p.weeks[0]).every(s=>s.day!==6)).toBe(true);
    const all = p.weeks.flatMap(sessions);
    expect(all.every(s=>!duringUnavailableHours(s,plan.rules))).toBe(true);
    expect(all.every(s=>s.time===(s.kind==='field'?'17:30':'05:00'))).toBe(true);
    expect(JSON.stringify(all)).not.toMatch(/dribbl|ball work|passing|technical touches/i);
    for (const week of p.weeks.filter(w=>w.number%4===0)) {
      const lighter = sessions(week);
      expect(new Set(lighter.map(s=>s.day)).size).toBe(lighter.length);
      expect(lighter.every(s=>s.intensity==='low')).toBe(true);
    }
    const store = new PlanStore(memoryRepository(plan));
    const saved = await store.saveProgramPreview(p,all.map(s=>s.id));
    expect(saved.programs?.[0].coachNotes).toHaveLength(12);
    expect(saved.coachingProfile?.equipment).toBe(profile.equipment);
    expect(preview({},saved).weeks[0].suggestions.filter(s=>s.session)).toHaveLength(0);
  });
  it('progresses real sets and distinguishes gym, bands, dumbbells and bodyweight',()=>{
    const p = preview().weeks;
    expect(p.slice(0,3).map(w=>lower(w).details!.exercises[2][0])).toEqual(['2','3','4']);
    expect(lower(p[0]).details!.exercises.join(' ')).toContain('barbell squat');
    expect(equipment('no gym, dumbbells only').press).toContain('floor press');
    expect(equipment('full gym, no squat rack').squat).toContain('goblet');
    expect(equipment('resistance bands').hinge).toContain('band');
    expect(equipment('no dumbbells').squat).toContain('bodyweight');
    expect(lower(preview({equipment:''}).weeks[0]).details!.exercises.join(' ')).not.toMatch(/barbell|dumbbell|bench/);
  });
  it('gives each role distinct field instructions',()=>{
    const drills = positions.map(position=>sessions(preview({position}).weeks[0]).find(s=>s.intensity==='high')!.details!.exercises.join(' '));
    expect(new Set(drills).size).toBe(positions.length);
  });
  it.each([0,1,2,3,4,5,6,7])('counts team commitments first with %i reported days',usualTrainingDays=>{
    const p = preview({usualTrainingDays,matchDay:5,practiceDays:[1,3]});
    for (const week of p.weeks) {
      const list = sessions(week);
      const days = new Set(list.map(s=>s.day));
      expect(days.size).toBeLessThanOrEqual(Math.max(3,Math.min(6,usualTrainingDays)));
      expect(list.filter(s=>s.day===5)).toHaveLength(1);
      expect(list.every(s=>s.fixed || s.intensity!=='high' || Math.abs(s.day-5)>1)).toBe(true);
      if (usualTrainingDays<5) expect(list.length).toBe(days.size);
    }
  });
  it('responds to earlier comparable effort and check-ins without editing a saved calendar',()=>{
    const plan = emptyAthletePlan();
    const [first,second] = preview().weeks;
    const next = lower(second);
    const saved = structuredClone(next);
    const log = {...lower(first),status:'completed' as const,result:{minutes:55,rpe:9}};
    plan.weeks = {[first.weekStart]:[log],[second.weekStart]:[next]};
    const guide = () => prescribe(next,plan,second.weekStart);
    expect(guide().exercises.join(' ')).toContain('2 × 6 barbell');
    log.result.rpe=5;
    expect(guide().exercises.join(' ')).toContain('3 × 7 barbell');
    log.result.minutes=20;
    expect(guide().rationale).toContain('Reduce');
    plan.readiness = {[second.weekStart]:{preference:'usual',sleepHours:5,soreness:2,fatigue:2}};
    expect(guide().exercises.join(' ')).not.toMatch(/barbell|dumbbell/);
    plan.readiness[second.weekStart].preference='rest';
    expect(guide().exercises[0]).toMatch(/Rest/);
    expect(next).toEqual(saved);
    plan.weeks = {[addDays(second.weekStart,7)]:[log]};
    plan.readiness = {};
    expect(guide().rationale).not.toContain('Last log');
  });
  it('holds doubles after high effort and honors rest and low sleep',()=>{
    const plan = emptyAthletePlan();
    plan.weeks = {[addDays(profile.startWeek,-7)]:[{...lower(preview().weeks[0]),day:6,status:'completed',result:{minutes:55,rpe:9}}]};
    plan.readiness = {[profile.startWeek]:{preference:'rest',sleepHours:7,soreness:1,fatigue:2},
      [addDays(profile.startWeek,1)]:{preference:'usual',sleepHours:4,soreness:1,fatigue:2}};
    const first = preview({},plan).weeks[0];
    const list = sessions(first);
    expect(list.every(s=>s.day>0 && (s.day!==1 || s.intensity==='low'))).toBe(true);
    expect(list.length).toBe(new Set(list.map(s=>s.day)).size);
    expect(first.coach?.rationale).toContain('No new doubles');
  });
});
