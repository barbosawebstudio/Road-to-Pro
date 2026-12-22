import { physicalFieldWorkout } from './physical';
import { doubleDayOrder } from './double-days';
import type { ProgramInput, ProgramWeek, WorkoutTemplate } from './program';
import { neighborSessions, type Weeks } from './dated-schedule';
import { positionSkills } from './positions';
import { validProgramSlot } from './scheduler';
import { readinessAllows } from './readiness';
import type { Plan, Session, SoloFor } from './types';

function soloWorkout(gap: SoloFor, input: ProgramInput): WorkoutTemplate {
  if (input.trainingFocus === 'physical') {
    return gap === 'practice'
      ? physicalFieldWorkout('movement', 1, 30, 'low', 'Use the practice-free week for easy footwork and movement rehearsal.')
      : physicalFieldWorkout('aerobic', 5, input.level === 'intermediate' ? 34 : 40, 'moderate', 'Use the match-free week for controlled running.');
  }
  const skill = positionSkills[input.position];
  const keeper = input.position === 'GK';
  if (gap === 'practice') {
    return {
      title: `Solo technical practice · ${input.position}`, kind: 'field', preferredDay: 1, duration: 30, intensity: 'low',
      objective: skill.technical, rationale: 'No team practice is scheduled this week. Rehearse a position-specific action with the ball.',
      exercises: [
        '5 min of easy movement and touches. Mark two target gates using cones or spare items.',
        keeper
          ? '3 × 5 min alternating a self-roll, a set position and a pass through a gate with either foot. Walk 1 min between sets.'
          : '3 × 5 min alternating a self-pass, a shoulder check and a first touch toward either gate. Pass through the gate. Walk 1 min between sets.',
        `5 min at an easy pace focusing on ${skill.technical}. Count accurate passes through your target gate.`,
        '3 min easy walk and cooldown.',
      ],
    };
  }
  const rounds = input.level === 'intermediate' ? 3 : 4;
  const work = keeper
    ? 'Shuffle to a cone, set, collect a self-rolled ball and distribute to a gate. Walk back and alternate sides.'
    : 'Carry the ball between gates, turn, pass through a target and jog to retrieve it. Keep a controlled pace.';
  return {
    title: `Solo field conditioning · ${input.position}`, kind: 'field', preferredDay: 5,
    duration: 16 + 6 * rounds, intensity: 'moderate', objective: keeper ? 'Repeat set, recovery and distribution actions at a controlled pace.' : 'Sustain controlled ball work while changing direction and making an accurate final pass.',
    rationale: 'No match is scheduled this week. Use a controlled field-conditioning block to practise repeated soccer actions.',
    exercises: ['8 min progressive warm-up with the ball and gradual changes of direction.',
      `${rounds} × 4 min. ${work} Walk 2 min between blocks.`,
      `6 min easy position rehearsal. Focus on ${skill.tactical} using two markers as decision cues.`, '4 min easy walk and cooldown.'],
  };
}

type SoloWeek = { allow?: (s: Session) => boolean; atLimit?: () => boolean; plan: Plan; input: ProgramInput; week: ProgramWeek; calendar: Weeks; previewId: string; idFactory: () => string };

export function addSoloTraining({ plan, input, week, calendar, previewId, idFactory, allow, atLimit }: SoloWeek) {
  const scheduled = calendar[week.weekStart];
  const active = scheduled.filter(s => s.status !== 'canceled');
  const missing = (['match', 'practice'] as const).filter(kind => !active.some(s => s.kind === kind));
  const notes = week.soloNotes ??= [];
  if (input.matchDay === null && active.some(s => s.kind === 'match')) notes.push('A saved match counts toward this week.');
  if (!input.practiceDays.length && active.some(s => s.kind === 'practice')) notes.push('Saved team practice counts toward this week.');
  if (!missing.length) return;
  if (week.number % 4 === 0 || input.goal === 'recovery') {
    notes.push(week.number % 4 === 0 ? 'Deload week. The lighter core sessions cover this week.' : 'Recovery goal. The core sessions cover this week.');
    return;
  }
  const fieldDays = new Set(active.filter(s => s.kind === 'field').map(s => s.day));
  const hardFieldDays = new Set(active.filter(s => s.intensity === 'high' && (s.kind === 'field' || s.kind === 'practice')).map(s => s.day));
  // Three core field days plus at most one for each absent type. Existing and completed training counts.
  const fieldDayLimit = 3 + missing.length;
  const neighbors = neighborSessions(calendar, week.weekStart);
  for (const gap of missing) {
    if (input.morningOnly && week.suggestions.some(item => item.session &&
        (gap==='match' ? item.template?.endurance : item.template?.title.startsWith('First touch')))) continue;
    const name = gap === 'match' ? 'Solo field conditioning' : 'Solo technical practice';
    if (scheduled.some(s => s.details?.soloFor === gap && (s.status !== 'canceled' || !s.details.replacedByFixtureId))) {
      notes.push(`${name} has already been booked or canceled for this week.`);
      continue;
    }
    if (fieldDays.size >= fieldDayLimit) {
      notes.push(`${name} held. The week already includes ${fieldDays.size} individual field days.`);
      continue;
    }
    if (gap === 'match' && hardFieldDays.size >= 2) {
      notes.push('Extra conditioning held. Two or more demanding field or practice days are already scheduled.');
      continue;
    }
    if (atLimit?.()) break;
    const t = soloWorkout(gap, input);
    const session: Session = {
      id: idFactory(), title: t.title, kind: t.kind, day: t.preferredDay, time: input.morningOnly ? plan.rules.morning : plan.rules.afternoon,
      duration: t.duration, intensity: t.intensity, status: 'planned', fixed: false,
      details: { ...(input.morningOnly && {morningOnly:true}), soloFor: gap, objective: t.objective, exercises: t.exercises, rationale: t.rationale,
        phase: week.phase, weekNumber: week.number, progression: week.progression, programId: previewId },
    };
    const chosen = doubleDayOrder(session, input.doubleDays, scheduled, neighbors, plan.rules, false).map(day => ({ ...session, day }))
      .find(s => (!allow || allow(s)) && validProgramSlot(s, scheduled, plan.rules, neighbors) && readinessAllows(plan, week.weekStart, s));
    if (chosen) { scheduled.push(chosen); fieldDays.add(chosen.day); }
    week.suggestions.push({ id: session.id, type: 'workout', soloFor: gap, flagged: !chosen, proposedDay: t.preferredDay,
      template: t, session: chosen ?? null, explanation: chosen ? t.rationale :
        `${t.rationale} No available ${input.morningOnly ? 'morning' : 'afternoon'} fits your calendar, readiness and recovery spacing.` });
  }
}
