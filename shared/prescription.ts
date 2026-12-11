import { addDays } from './calendar';
import { lastEffort, lightSignal } from './local-coach';
import { positionSkills } from './positions';
import type { ProgramInput } from './program';
import type { Plan, Session } from './types';

export function equipment(text: string) {
  const normalized = text.toLowerCase().replace(/[-_]/g, ' ');
  const only = /body\s?weight only|no equipment|no weights/.test(normalized);
  function has(pattern: string, implied = false) {
    const term = '(?:' + pattern + ')s?\\b';
    const excluded = new RegExp('(?:no|without|except|lack of|no access to) (?:a |any )?' + term).test(normalized);
    return !only && !excluded && (implied || new RegExp('\\b' + term).test(normalized));
  }
  const gym = has('full (?:commercial )?gym|commercial gym|fully equipped gym') && !/\bonly\b/.test(normalized);
  const db = has('dumbbell|db',gym);
  const rack = has('barbell',gym) && has('(?:squat |power )?rack',gym);
  const band = has('(?:resistance )?band');
  const bench = has('bench',gym);
  return {
    squat: rack ? 'barbell squat in a rack' : db ? 'dumbbell goblet squat' : band ? 'band squat' : 'slow bodyweight squat',
    hinge: rack ? 'barbell Romanian deadlift' : db ? 'dumbbell Romanian deadlift' : band ? 'band hip hinge' : 'single-leg glute bridge per side',
    press: db ? (bench ? 'dumbbell bench press' : 'dumbbell floor press') : 'push-up or wall push-up',
    pull: db ? 'one-arm dumbbell row per side' : band ? 'band pull-apart' : 'prone W raise',
    db
  };
}

export type Recipe = {
  lane: 'lower'|'upper'|'capacity'|'speed';
  position: ProgramInput['position'];
  goal: ProgramInput['goal'];
  base: number;
  kit?: ReturnType<typeof equipment>;
};

export function prescribe(s: Session, plan: Plan, week: string) {
  const details = s.details!;
  const recipe = details.local!;
  const { lane, base, position, goal, kit } = recipe;
  const date = addDays(week,s.day);
  const last = lastEffort(plan,date,s.kind,lane);
  const rest = plan.readiness?.[date]?.preference === 'rest';
  const easy = lightSignal(plan,date) || goal === 'recovery' || s.intensity === 'low';
  const reduce = !!last && (last.rpe >= 8 || last.minutes < last.duration * .8);
  const progress = !!last && last.rpe <= 6 && last.minutes >= last.duration;
  const step = easy ? 0 : reduce ? -1 : progress ? 1 : 0;
  const context = last ? 'Last log (' + last.date + '): ' + last.minutes + '/' + last.duration + ' min, effort ' + last.rpe + '/10. ' : '';
  const why = context + (rest ? 'Rest requested. Skip individual training today.' :
    easy ? 'Keep this session light.' : reduce ? 'Reduce work after a hard or shortened session.' :
    progress ? 'Full duration at manageable effort earns a small progression.' :
    last ? 'Stay with the planned dose.' : 'Start with the planned dose. Log minutes and effort to adjust the next session.');
  if (rest) return { exercises: ['Rest from individual training today.'], rationale: why };
  if (s.duration < 20) return {exercises: ['Use the shortened slot for easy movement only.'], rationale: 'The time slot is too short for the original session.'};
  if (easy && s.kind === 'field') return {exercises: ['5 min easy walking.', 'Up to ' + Math.max(0, s.duration-10) + ' min easy walk and relaxed mobility. Finish with a gentle walk.'], rationale: why};
  if (kit) {
    const lower = lane === 'lower';
    const sets = easy ? 2 : reduce ? Math.max(1,Math.min(2,base-1)) : base;
    const reps = (goal === 'strength' ? 5 : 6) + Math.max(0,step);
    const lift = lower ? kit.squat : kit.press;
    const assist = lower ? kit.hinge : kit.pull;
    const exercises = [
      '6 min dynamic warm-up. Rehearse each movement unloaded first.',
      ...(lower && !easy && !reduce ? ['2 × 4 low jumps with quiet landings. Rest 60–90 s between sets.'] : []),
      sets + ' × ' + reps + ' ' + (easy ? (lower ? 'comfortable bodyweight squat' : 'wall push-up') : lift) + '. Rest 2 min between sets.',
      Math.min(sets,3) + ' × 8 ' + (easy ? (lower ? 'glute bridge' : 'prone W raise') : assist) + '. Rest 90 s.',
      ...(lower && !easy ? ['2 × 6 ' + (kit.db ? 'dumbbell' : 'bodyweight') + ' split squats per side. Rest 90 s.'] : []),
      lower ? '2 × 10 calf raises and 2 × 20 s side plank per side. Rest 60 s.' : '2 × 6 dead bugs per side and 2 × 20 s front plank. Rest 60 s.',
      easy || reduce ? 'Use easy effort. Skip any remaining sets when time runs out.' :
        'Keep 2–3 reps in reserve. Increase load only after all reps feel controlled. Stop at the time cap.'
    ];
    return {exercises,rationale: why + (easy ? '' : ' ' + (lower ? 'Lower-body' : 'Upper-body') + ' work uses ' + lift + ' for the equipment listed.')};
  }
  const wide = ['WB','WM','FULLBACK','WINGER'].includes(position);
  const distance = position === 'GK' ? 5 : wide ? 25 : position === 'CB' ? 20 : ['CM','CDM'].includes(position) ? 15 : 10;
  const pattern = positionSkills[position].speed;
  const rounds = Math.max(1,Math.min(reduce ? Math.min(3,base-1) : base + step,Math.floor((s.duration - 15)/4)));
  const work = position === 'GK' ? 10 : ['CM','CDM'].includes(position) ? 40 : wide ? 30 : 20;
  const effort = lane === 'speed'
    ? 'Every 2 min for ' + rounds * 2 + ' min, do one ' + distance + ' m progressive acceleration. Slow down smoothly, walk back and rest.'
    : rounds + ' × 4 min. Each minute run ' + work + ' s at a controlled pace and walk ' + (60-work) + ' s. Use the first few steps for your position pattern.';
  const remaining = s.duration - 15 - rounds * (lane === 'speed' ? 2 : 4);
  return { exercises: ['10 min progressive walking, jogging and dynamic movement.',
    position + ' movement pattern: ' + pattern + '. Keep direction changes controlled.', effort,
    ...(remaining > 0 ? [remaining + ' min relaxed running or walking.'] : []), '5 min easy cooldown.'],
    rationale: why + ' The ' + position + ' priority is ' + pattern + '.' };
}

export function personalize(s: Session, input: ProgramInput, plan: Plan, week: string) {
  const d = s.details;
  if (!d || d.weekNumber % 4 === 0 || d.doubleDayAddition) return;
  const cycle = (d.weekNumber-1) % 4;
  const intro = input.level === 'intermediate' || (input.usualTrainingDays ?? 6) <= 2;
  const basic = { position:input.position, goal:input.goal };
  if (s.kind === 'strength') {
    const lower = s.title.startsWith('Lower');
    d.local = { ...basic, kit: equipment(input.equipment), lane: lower ? 'lower' : 'upper',
      base: Math.min(4, (intro ? 1 : 2) + cycle + Number(input.goal === 'strength')) };
    d.objective = lower ? 'Build lower-body strength and control for ' + input.position + '.' : 'Develop pressing, pulling and trunk control.';
  } else if (s.kind === 'field' && input.trainingFocus === 'physical' && s.intensity !== 'low') {
    const speed = s.intensity === 'high' && input.goal !== 'match-fitness';
    d.local = { ...basic, lane: speed ? 'speed' : 'capacity',
      base: (intro ? 3 : 4) + cycle + Number(speed ? input.goal === 'speed' : input.goal === 'match-fitness') };
    s.title = input.position + (speed ? ' · Acceleration and deceleration' : ' · Aerobic field conditioning');
    d.objective = 'Develop ' + positionSkills[input.position].speed + ' at repeatable effort.';
  } else if (s.kind === 'field' && s.intensity === 'high' && input.goal !== 'match-fitness') {
    const meters = input.position === 'GK' ? 5 : ['WB','FULLBACK','WM','WINGER'].includes(input.position) ? 25 : input.position === 'CB' ? 20 : 15;
    d.exercises[1] = (4 + cycle - Number(intro)) + ' × ' + meters + ' m. Focus on ' + positionSkills[input.position].speed + '. Rest 2 min between efforts.';
    return;
  } else return;
  Object.assign(d, prescribe(s,plan,week));
}
