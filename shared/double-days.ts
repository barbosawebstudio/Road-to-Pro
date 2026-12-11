import { physicalFieldWorkout } from './physical';
import { addDays } from './calendar';
import type { ProgramInput, ProgramWeek } from './program';
import { positionSkills } from './positions';
import { nearestDays, validProgramSlot } from './scheduler';
import { readinessAllows } from './readiness';
import type { Plan, Rules, Session } from './types';

const names = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const physical = (s: Session) => s.kind === 'strength' || s.kind === 'prehab';

// An omitted list keeps automatic scheduling. An empty list requests singles.
export function doubleDayOrder(s: Session, selected: number[] | undefined, local: Session[], neighbors: Session[], rules: Rules, lighter: boolean) {
  const order = nearestDays(s.day);
  if (!selected) return order;
  const active = local.filter(other => other.status !== 'canceled');
  const matches = [...active, ...neighbors].filter(other => other.kind === 'match' && other.status !== 'canceled');
  const score = (day: number) => {
    const booked = active.filter(other => other.day === day);
    if (booked.length) {
      const first = booked[0];
      if (lighter || !selected.includes(day) || booked.length >= 2 || first.kind === 'match' ||
        physical(first) === physical(s) || (s.intensity === 'high' && first.intensity === 'high') ||
        (physical(s) ? s.time >= first.time : s.time <= first.time) ||
        matches.some(m => Math.abs(m.day - day) <= rules.matchBufferDays)) return -1;
    }
    if (!lighter && s.intensity === "high" && s.day === day) return 4;
    if (lighter || !selected.includes(day)) return 0;
    if (booked.length) return 3;
    return physical(s) ? 2 : 0;
  };
  return order.map(day => ({ day, rank: score(day) })).filter(d => d.rank >= 0)
    .sort((a,b) => b.rank - a.rank).map(d => d.day);
}

export function finishDoubleDays(input: ProgramInput, plan: Plan, week: ProgramWeek, local: Session[], neighbors: Session[], previewId: string, idFactory: () => string, allow?: (s: Session) => boolean) {
  if (!input.doubleDays) return;
  const notes = week.soloNotes ??= [];
  const lighter = week.number % 4 === 0 || input.goal === 'recovery';
  for (const day of input.doubleDays) {
    const booked = local.filter(s => s.day === day && s.status !== 'canceled');
    const label = names[day];
    if (booked.some(s => s.kind === 'match')) { notes.push(label + ' has a match.'); continue; }
    if (booked.length >= 2) { notes.push(label + ' already has two or more sessions in this preview.'); continue; }
    const preference = plan.readiness?.[addDays(week.weekStart, day)]?.preference;
    if (lighter || plan.rules.blockedDays.includes(day) || preference === 'rest') {
      notes.push(label + ' double held for recovery or availability.'); continue;
    }
    if (!booked.length) { notes.push(label + ' has no session to pair.'); continue; }
    const field = physical(booked[0]);
    const objective = field ? positionSkills[input.position].technical : 'Rehearse controlled balance and trunk stability.';
    const session: Session = { id: idFactory(), day, kind: field ? 'field' : 'prehab', time: field ? plan.rules.afternoon : plan.rules.morning,
      title: field ? 'Technical touches · ' + input.position : 'Balance and core preparation', duration: 20, intensity: 'low', fixed: false, status: 'planned',
      details: { doubleDayAddition: true, objective, exercises: ['4 min easy movement warm-up', field ?
        '3 × 3 min working on ' + objective + '. Walk 1 min between sets.' :
        '3 × 3 min alternating single-leg balance reaches and dead bugs. Rest 1 min between sets.', '5 min easy cooldown'],
        rationale: 'Pairs a short, easy session with the workout on your selected double day.', phase: week.phase, weekNumber: week.number, progression: week.progression, programId: previewId } };
    if (field && input.trainingFocus === 'physical') {
      const t = physicalFieldWorkout('movement', day, session.duration, 'low', 'Pairs easy physical preparation with the booked morning session.');
      session.title = t.title;
      Object.assign(session.details!, { objective: t.objective, exercises: t.exercises, rationale: t.rationale });
    }
    if ((allow && !allow(session)) || local.some(s => s.day === day && s.details?.doubleDayAddition && s.status === 'canceled') ||
      !doubleDayOrder(session, input.doubleDays, local, neighbors, plan.rules, false).includes(day) ||
      !validProgramSlot(session, local, plan.rules, neighbors) || !readinessAllows(plan, week.weekStart, session)) {
      notes.push(label + ' double held because the second slot conflicts with your calendar, recovery spacing or training preferences.'); continue;
    }
    local.push(session);
    week.suggestions.push({ id: session.id, session, type: 'workout', proposedDay: day, flagged: false, explanation: session.details!.rationale });
  }
}
