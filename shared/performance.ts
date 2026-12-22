import { addDays } from './calendar';
import { calendarWeeks } from './dated-schedule';
import type { Plan, Session } from './types';

export type SessionResult = { minutes: number; rpe: number; skillScore?: number; loadLb?: number; intervalMeters?: number; sprintSeconds?: number };

export function isSessionResult(value: unknown): value is SessionResult {
  const v = value as SessionResult | undefined;
  return !!v && Number.isInteger(v.minutes) && v.minutes > 0 && v.minutes <= 480 &&
    Number.isInteger(v.rpe) && v.rpe >= 0 && v.rpe <= 10 &&
    (v.skillScore === undefined || (Number.isInteger(v.skillScore) && v.skillScore >= 0 && v.skillScore <= 20)) &&
    (v.intervalMeters === undefined || (Number.isInteger(v.intervalMeters) && v.intervalMeters > 0 && v.intervalMeters <= 1800)) &&
    (v.sprintSeconds === undefined || (Number.isFinite(v.sprintSeconds) && v.sprintSeconds >= 0.5 && v.sprintSeconds <= 20)) &&
    (v.loadLb === undefined || (Number.isFinite(v.loadLb) && v.loadLb >= 0 && v.loadLb <= 2000));
}

export function workoutMetric(s:Session, plan?:Plan, week?:string) {
  const r = s.details?.local;
  if (!r?.timed || r.goal === 'recovery' || s.duration < 20 ||
      (r.engine===8 && s.intensity==='low' && ['speed','capacity','lower','upper'].includes(r.lane))) return;
  if (plan && week) {
    const check = plan.readiness?.[addDays(week,s.day)];
    if (check && (check.preference !== 'usual' || check.sleepHours < 6 || check.fatigue >= 4 || check.soreness >= 4)) return;
  }
  if (r.engine === 8 && r.lane === 'speed' && r.position !== 'GK' && s.duration >= 30) return 'sprint';
  if (['receive','scan','technique'].includes(r.lane)) return 'score';
  if (r.lane === 'capacity' && !r.withBall) return 'distance';
  const lift = r.lane === 'lower' ? r.kit?.squat : r.lane === 'upper' ? r.kit?.press : undefined;
  if (lift && /dumbbell|barbell/.test(lift)) return 'weight';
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
