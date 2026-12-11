import { addDays, DEMO_WEEK } from './calendar';
import { readinessAllows } from './readiness';
import { breaksRecoverySpacing, isMovable, placeAffected, previewTeam } from './scheduler';
import type { Plan, Session, Preview } from './types';

export type Weeks = Record<string, Session[]>;
export function calendarWeeks(plan: Plan): Weeks {
  const anchor = plan.weekStart ?? DEMO_WEEK;
  return { [anchor]: plan.sessions, ...plan.weeks };
}
export function neighborSessions(weeks: Weeks, week: string): Session[] {
  return [-7, 7].flatMap(offset => (weeks[addDays(week, offset)] ?? []).map(s => ({ ...s, day: s.day + offset })));
}

// Moves stay within each workout's own week. Only newly affected adjacent workouts enter the preview.
export function previewFixture(plan: Plan, source: Session | null, updated: Session): Preview {
  const week = plan.weekStart ?? DEMO_WEEK;
  const original = calendarWeeks(plan);
  const preview = previewTeam(plan.sessions, source, updated, plan.rules, plan.version, neighborSessions(original, week), s => readinessAllows(plan, week, s));
  preview.weekStart = week;
  const revised = { ...original, [week]: preview.proposed };
  if (updated.status === 'canceled' || (updated.kind !== 'match' && updated.intensity !== 'high')) return preview;
  for (const offset of [-7, 7]) {
    const adjacent = addDays(week, offset);
    const sessions = original[adjacent] ?? [];
    const after = neighborSessions(revised, adjacent);
    const affected = sessions.filter(s => {
      const relative = { ...s, day: offset + s.day };
      return isMovable(s) && breaksRecoverySpacing(relative, updated, plan.rules) &&
        !(source && breaksRecoverySpacing(relative, source, plan.rules));
    });
    if (!affected.length) continue;
    const result = placeAffected(sessions, affected, plan.rules, after, s => readinessAllows(plan, adjacent, s));
    (preview.relatedWeeks ??= {})[adjacent] = result.proposed;
    preview.changes.push(...result.changes.map(change => ({ ...change, weekStart: adjacent })));
    preview.warnings.push(...result.warnings.map(warning => `Week of ${adjacent}: ${warning}`));
  }
  return preview;
}
