import { addDays } from './calendar';
import { lastEffort, recentHardEfforts, lightSignal } from './local-coach';
import { calendarWeeks, neighborSessions } from './dated-schedule';
import type { Recipe } from './prescription';
import type { Dose } from './elite-blocks';
import type { Plan, Session } from './types';

function comparable(r:Recipe, s:Session) {
  const other=s.details?.local;
  if (!other || other.lane!==r.lane || other.goal==='recovery') return false;
  if (r.lane==='lower') return r.kit?.squat===other.kit?.squat && s.intensity!=='low';
  if (r.lane==='upper') return r.kit?.press===other.kit?.press && s.intensity!=='low';
  if (other.position!==r.position || other.withBall!==r.withBall) return false;
  if (r.lane==='capacity' && r.withBall && !other.revision) return false;
  return true;
}

// The guide, form and server must agree on which tests today's session contains.
export function trainingResponse(s:Session, r:Recipe, plan:Plan, week:string) {
  const date=addDays(week,s.day);
  const last=lastEffort(plan,date,s.kind,r.lane,14,r.revision ? other=>comparable(r,other) : undefined);
  const accumulated=r.engine===8 && recentHardEfforts(plan,date)>=2;
  const yesterday=!!r.revision && recentHardEfforts(plan,date,1)>0;
  const easy=lightSignal(plan,date) || r.goal==='recovery' || r.lane==='deload' ||
    (r.engine===8 && s.intensity==='low' && ['speed','capacity','lower','upper'].includes(r.lane));
  let nearMatch=false;
  if (r.revision && ['speed','lower','capacity'].includes(r.lane)) {
    const weeks=calendarWeeks(plan);
    const buffer=Math.max(1,plan.rules.matchBufferDays);
    const current=weeks[week]??[];
    nearMatch=[...current,...neighborSessions(weeks,week)].some(other =>
      other.kind==='match' && other.status!=='canceled' && Math.abs(other.day-s.day)<=buffer);
    if (r.assumedMatchDay!==undefined) {
      // Respect recurring matches left as placeholders. Dated fixtures, including
      // explicit cancellations, supersede the assumption for that week.
      for (const offset of [-7,0,7]) {
        const rows=weeks[addDays(week,offset)]??[];
        if (!rows.some(o=>o.kind==='match') && Math.abs(offset+r.assumedMatchDay-s.day)<=buffer) nearMatch=true;
      }
    }
  }
  const dose:Dose=accumulated || yesterday || nearMatch || (last && (last.rpe>=8 || last.minutes<last.duration*.8))
    ? 'reduce' : last && last.rpe<=6 && last.minutes>=last.duration ? 'progress' : 'usual';
  // Require two full, manageable sessions at the same weight. Never infer
  // working weight from a different exercise or prescribe a mandatory increase.
  let increase=false;
  if (r.revision && !easy && dose==='progress' && (r.lane==='lower'||r.lane==='upper') &&
      r.phaseIndex!==3 && r.cycle===2 && s.duration>=35 && last?.loadLb && last.duration>=35) {
    const prior=lastEffort(plan,last.date,s.kind,r.lane,10,other=>comparable(r,other));
    increase=!!prior && prior.loadLb===last.loadLb && prior.minutes>=prior.duration &&
      prior.duration>=35 && prior.rpe<=6 && prior.date>=addDays(date,-16);
  }
  return {last, accumulated, yesterday, nearMatch, easy, dose, increase};
}

export function includesJump(r:Recipe, duration:number, dose:Dose) {
  return !!r.revision && r.experienced && r.lane==='lower' && duration>=45 && dose!=='reduce';
}

export function includesBenchmark(r:Recipe, duration:number, dose:Dose) {
  return !!r.revision && r.position!=='GK' && duration>=30 && dose!=='reduce';
}
