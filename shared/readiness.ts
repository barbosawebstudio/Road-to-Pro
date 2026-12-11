import { addDays, mondayOf } from './calendar';
import type { Plan, Session } from './types';

export type Readiness = { sleepHours: number; fatigue: number; soreness: number; preference: 'usual' | 'light' | 'rest' };
export const preferenceLabels = { usual: 'Usual training', light: 'Low intensity only', rest: 'Rest from individual training' };

export function validateReadiness(date: unknown, raw: unknown): Readiness {
  if (typeof date !== 'string') throw new Error('Choose a calendar date');
  mondayOf(date);
  const data = raw as Readiness | null;
  const rating = (n: number) => Number.isInteger(n) && n >= 1 && n <= 5;
  if (!data || !Number.isFinite(data.sleepHours) || data.sleepHours < 0 || data.sleepHours > 24 ||
    !rating(data.fatigue) || !rating(data.soreness) || !Object.hasOwn(preferenceLabels, data.preference)) {
    throw new Error('Enter sleep hours, two ratings from 1 to 5, and a training preference');
  }
  const { sleepHours, fatigue, soreness, preference } = data;
  return { sleepHours, fatigue, soreness, preference };
}

export function readinessAllows(plan: Plan, week: string, s: Session) {
  const preference = plan.readiness?.[addDays(week, s.day)]?.preference;
  return preference !== 'rest' && (preference !== 'light' || s.intensity === 'low');
}
