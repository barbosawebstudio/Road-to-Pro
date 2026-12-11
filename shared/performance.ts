import { addDays } from './calendar';
import { calendarWeeks } from './dated-schedule';
import type { Plan, Session } from './types';

export type SessionResult = { minutes: number; rpe: number };

export function isSessionResult(value: unknown): value is SessionResult {
  const v = value as SessionResult | undefined;
  return !!v && Number.isInteger(v.minutes) && v.minutes > 0 && v.minutes <= 480 &&
    Number.isInteger(v.rpe) && v.rpe >= 0 && v.rpe <= 10;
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
