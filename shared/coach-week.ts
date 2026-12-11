import { addDays } from './calendar';
import { doubleDayOrder } from './double-days';
import type { ProgramInput, ProgramPhase } from './program';
import { breaksRecoverySpacing, duringUnavailableHours, isTeam, validProgramSlot } from './scheduler';
import { readinessAllows } from './readiness';
import type { Plan, Session } from './types';

export type CoachSlot = { day: number; templateIndex: number; purpose: 'individual' | 'missing-match' | 'missing-practice' };
export type CoachWeek = { weekStart: string; rationale: string; slots: CoachSlot[] };
export const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function validateCoachWeeks(value: unknown, input: ProgramInput, phases: ProgramPhase[]): CoachWeek[] {
  if (!Array.isArray(value) || value.length !== input.durationWeeks) throw new Error('Expected one coaching decision for every week');
  const byDate = new Map<string, CoachWeek>(value.map(week => [week?.weekStart, week]));
  if (byDate.size !== input.durationWeeks) throw new Error('Duplicate week in coaching response');
  return Array.from({length: input.durationWeeks}, (_, index) => {
    const date = addDays(input.startWeek, index * 7);
    const week = byDate.get(date);
    if (!week || week.weekStart !== date || typeof week.rationale !== 'string' || week.rationale.trim().length < 10 ||
        week.rationale.length > 500 || !Array.isArray(week.slots) || week.slots.length > 14) {
      throw new Error('Invalid dated coaching decision');
    }
    const phase = phases[Math.floor(index * phases.length / input.durationWeeks)];
    const used = new Set<string>();
    const slots = week.slots.map(slot => {
      if (!slot || !Number.isInteger(slot.day) || slot.day < 0 || slot.day > 6 || !Number.isInteger(slot.templateIndex) ||
          slot.templateIndex < 0 || slot.templateIndex >= phase.workouts.length ||
          !['individual', 'missing-match', 'missing-practice'].includes(slot.purpose)) throw new Error('Invalid coaching slot');
      const template = phase.workouts[slot.templateIndex];
      if (slot.purpose !== 'individual' && template.kind !== 'field') throw new Error('Team cover requires a field workout');
      const key = slot.day + (template.kind === 'field' ? '-field' : '-physical');
      if (used.has(key)) throw new Error('Duplicate coaching slot');
      used.add(key);
      return { day: slot.day, templateIndex: slot.templateIndex, purpose: slot.purpose };
    });
    return { weekStart: date, rationale: week.rationale.trim(), slots };
  });
}

// The coach proposes an exact date. A rejected workout cannot spill into an AI recovery day.
export function coachSlotConflict(s: Session, local: Session[], neighbors: Session[], plan: Plan, week: string, lighter: boolean): string | undefined {
  const active = local.filter(other => other.id !== s.id && other.status !== 'canceled');
  const today = active.filter(other => other.day === s.day);
  const check = plan.readiness?.[addDays(week, s.day)];
  if (plan.rules.blockedDays.includes(s.day)) return 'You blocked individual training on this weekday.';
  if (duringUnavailableHours(s, plan.rules)) return 'This session overlaps your unavailable hours.';
  if (!readinessAllows(plan, week, s) || (check?.preference === 'light' && today.length > 0)) return 'Your check-in calls for rest or a lighter day.';
  if (today.some(other => other.kind === 'match')) return 'Your match takes priority on this date.';
  if (lighter && (s.intensity === 'high' || s.details?.soloFor)) return 'This recovery week keeps the easy core work.';
  if (s.details?.soloFor && active.some(other => other.kind === s.details?.soloFor)) return 'This week already has the team commitment the session would replace.';
  if (s.details?.soloFor && active.some(other => other.details?.soloFor === s.details?.soloFor)) return 'A solo session already covers this missing commitment.';
  if (s.intensity === 'high' && [...active, ...neighbors].some(other => other.status !== 'canceled' && other.details?.soloFor &&
      (other.day === s.day || breaksRecoverySpacing(other, s, plan.rules)))) return 'A booked solo session needs recovery spacing around this hard effort.';
  if (today.length >= 2) return 'Two sessions are already planned on this date.';
  if (today.length && !doubleDayOrder(s, [s.day], active, neighbors, plan.rules, lighter).includes(s.day)) {
    return 'The second session conflicts with recovery spacing, a lighter week or the order of your training slots.';
  }
  if (!today.length && new Set(active.map(other => other.day)).size >= 6) return 'The week already has six occupied days. The remaining day stays open.';
  if (!validProgramSlot(s, local, plan.rules, neighbors)) return 'The proposed time conflicts with a booking, the daily minute limit or recovery spacing.';
}

// Fixed and recurring events count even when the athlete leaves their placeholders out of the approval.
export function assumedFixtures(saved: Session[], input: ProgramInput) {
  const events: Pick<Session, 'kind' | 'day' | 'time' | 'duration' | 'intensity'>[] = [];
  if (!saved.some(s => s.kind === 'practice')) {
    for (const day of input.practiceDays) events.push({ kind: 'practice', day, time: input.practiceTime, duration: 90, intensity: 'moderate' });
  }
  if (input.matchDay !== null && !saved.some(s => s.kind === 'match')) {
    events.push({ kind: 'match', day: input.matchDay, time: input.matchTime, duration: 105, intensity: 'high' });
  }
  return events;
}

export function coveredCoachSlot(s: Session, saved: Session[]) {
  return saved.some(other => other.day === s.day && !isTeam(other) && other.status !== 'canceled' &&
    (other.kind === 'field') === (s.kind === 'field'));
}
