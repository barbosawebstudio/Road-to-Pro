import { addDays } from '../../../shared/calendar';
import type { CoachSlot } from '../../../shared/coach-week';
import type { ProgramInput } from '../../../shared/program';
import { offlineBlueprint } from '../../src/program-planner';

export const individual = (day: number, templateIndex: number): CoachSlot => ({ day, templateIndex, purpose: 'individual' });

export function coachingResponse(input: ProgramInput, slotsForWeek = (week: number): CoachSlot[] => {
  if (week % 4 === 2) return [];
  if (week % 4 === 0 && input.level === 'advanced') return [individual(0, 0), individual(0, 1)];
  return [individual(4, 2)];
}) {
  const core = offlineBlueprint(input);
  return { ...core, coachWeeks: Array.from({ length: input.durationWeeks }, (_, i) => ({
    weekStart: addDays(input.startWeek, i * 7), rationale: `Week ${i+1} considers the ${input.position} role, available afternoons and recorded training.`,
    slots: slotsForWeek(i),
  })) };
}
