import { addDays } from './calendar';
import { calendarWeeks } from './dated-schedule';
import type { Plan, Session } from './types';

import { isSessionResult } from './result';
export { isSessionResult, type SessionResult } from './result';

import { includesJump, includesBenchmark, trainingResponse } from './training-response';
import type { SessionResult } from './result';

export const metricFields = {
  sprint:'sprintSeconds', jump:'jumpCm', score:'skillScore', distance:'intervalMeters', weight:'loadLb'
} as const;
export type Metric = keyof typeof metricFields;
export const metricKeys = Object.keys(metricFields) as Metric[];

export function workoutMetrics(s:Session, plan?:Plan, week?:string):Metric[] {
  const r=s.details?.local;
  if (!r?.timed || r.goal==='recovery' || s.duration<20 ||
      (r.engine===8 && s.intensity==='low' && ['speed','capacity','lower','upper'].includes(r.lane))) return [];
  const response=plan && week ? trainingResponse(s,r,plan,week) : undefined;
  if (response?.easy) return [];
  const dose=response?.dose??'usual';
  if (r.engine===8 && r.lane==='speed' && r.position!=='GK' && s.duration>=30 &&
      (!r.revision || dose!=='reduce')) return ['sprint'];
  if (['receive','scan','technique'].includes(r.lane)) return ['score'];
  if (r.lane==='capacity' && (r.revision ? includesBenchmark(r,s.duration,dose) : !r.withBall)) return ['distance'];
  const lift=r.lane==='lower'?r.kit?.squat:r.lane==='upper'?r.kit?.press:undefined;
  const metrics:Metric[]=[];
  if (lift && /dumbbell|barbell/.test(lift)) metrics.push('weight');
  if (includesJump(r,s.duration,dose)) metrics.push('jump');
  return metrics;
}

export function workoutMetric(s:Session, plan?:Plan, week?:string) {
  return workoutMetrics(s,plan,week)[0];
}

export function checkedResult(result:SessionResult, s:Session, plan:Plan) {
  const allowed=workoutMetrics(s,plan,plan.weekStart);
  const clean:SessionResult={minutes:result.minutes,rpe:result.rpe};
  for (const key of metricKeys) {
    const field=metricFields[key];
    if (result[field]===undefined) continue;
    if (!allowed.includes(key)) throw new Error('Choose the measurement shown for this workout');
    clean[field]=result[field];
  }
  return clean;
}

type Mark = { date:string; value:number };
type Series = { key:string; metric:Metric; label:string; unit:string; first:Mark; latest:Mark; count:number };

export function progressSeries(plan:Plan,week:string) {
  const series=new Map<string,Series>();
  const weeks=calendarWeeks(plan);
  const titles={sprint:'10 m time',jump:'Standing broad jump',score:'Passing accuracy',distance:'4-minute distance',weight:'Main lift'};
  const units={sprint:' s',jump:' cm',score:'/20',distance:' m',weight:' lb'};
  for (const start of Object.keys(weeks).filter(date=>date<=week).sort()) {
    for (const session of [...weeks[start]].sort((a,b)=>a.day-b.day||a.time.localeCompare(b.time))) {
      const r=session.details?.local;
      if (session.status!=='completed' || !r?.revision || !isSessionResult(session.result)) continue;
      for (const metric of metricKeys) {
        const value=session.result[metricFields[metric]];
        if (value===undefined) continue;
        const label=metric==='weight' ? (r.lane==='lower'?r.kit?.squat:r.kit?.press) : titles[metric];
        if (!label) continue;
        const key=[metric,r.position,label].join('|');
        const mark={date:addDays(start,session.day),value};
        const current=series.get(key);
        if (current) { current.latest=mark; current.count++; }
        else series.set(key,{key,metric,label:r.position+' · '+label,unit:units[metric],first:mark,latest:mark,count:1});
      }
    }
  }
  return [...series.values()];
}

export function weeklyPerformance(sessions: Session[]) {
  const completed = sessions.filter(s => s.status === 'completed');
  const results = completed.map(s => s.result).filter(isSessionResult);
  return {
    completed: completed.length, recorded: results.length,
    minutes: results.length ? results.reduce((n, r) => n + r.minutes, 0) : null,
    load: results.length ? results.reduce((n, r) => n + r.minutes * r.rpe, 0) : null,
  };
}

// Share only the aggregate of observed training from preceding weeks with the optional model.
export function recentPerformance(plan: Plan, start: string, includeUnmeasured = false) {
  const weeks = calendarWeeks(plan);
  return [-14, -7].map(offset => {
    const week = addDays(start, offset);
    return { week, ...weeklyPerformance(weeks[week] ?? []) };
  }).filter(w => includeUnmeasured || w.recorded > 0);
}
