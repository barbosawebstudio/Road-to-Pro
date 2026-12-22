import { timedPrescription } from './workout-blocks';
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
  lane: 'lower'|'upper'|'capacity'|'speed'|'receive'|'scan'|'technique'|'mobility'|'control'|'deload';
  timed?: true;
  engine?: 8;
  revision?: 1;
  cycle?: number;
  matchCover?: true;
  assumedMatchDay?: number;
  phaseIndex?: number;
  experienced?: boolean;
  withBall?: boolean;
  position: ProgramInput['position'];
  goal: ProgramInput['goal'];
  base: number;
  kit?: ReturnType<typeof equipment>;
};

export function prescribe(s: Session, plan: Plan, week: string) {
  const details = s.details!;
  const recipe = details.local!;
  if (recipe.timed) return timedPrescription(s,plan,week,recipe);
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

export function personalize(s: Session, input: ProgramInput, plan: Plan, week: string, endurance=false) {
  const d = s.details;
  if (!d) return;
  const withBall = input.trainingFocus !== 'physical' && s.kind === 'field';
  const cycle = (d.weekNumber-1) % 4;
  const intro = input.level === 'intermediate' || (input.usualTrainingDays ?? 6) <= 2;
  let lane: Recipe['lane'];
  if (d.weekNumber % 4 === 0) lane = 'deload';
  else if (s.kind === 'strength') lane = s.title.startsWith('Lower') ? 'lower' : 'upper';
  else if (s.kind === 'prehab') lane = 'control';
  else if (endurance) lane = 'capacity';
  else if (s.intensity === 'high') lane = !input.morningOnly && input.goal === 'match-fitness' && input.position !== 'GK' && d.weekNumber % 4 !== 3 ? 'capacity' : 'speed';
  else if (!withBall) lane = s.intensity === 'low' ? 'mobility' : 'capacity';
  else if (d.soloFor === 'match' || s.title.startsWith('Match-fitness')) lane = 'capacity';
  else if (s.title.startsWith('Tactical')) lane = 'scan';
  else if (s.title.startsWith('First touch')) lane = 'receive';
  else lane = 'technique';
  const strength = lane === 'lower' || lane === 'upper';
  const base = strength ? Math.min(4,(intro ? 1 : 2) + cycle + Number(input.goal === 'strength')) :
    (intro ? 3 : 4) + cycle + Number(input.goal === 'match-fitness' || input.goal === 'speed');
  d.local = {timed:true, engine:8, revision:1, cycle, phaseIndex:Math.floor((d.weekNumber-1)*4/input.durationWeeks), experienced:input.fastExposure === true && input.level !== 'intermediate' && (input.usualTrainingDays ?? 0) >= 4, withBall, lane, position:input.position, goal:input.goal, base, ...(strength && {kit:equipment(input.equipment)})};
  if (input.matchDay!==null) d.local.assumedMatchDay=input.matchDay;
  if (lane==='capacity') {
    const hard=s.intensity==='high' && d.local.experienced && [1,2].includes(d.local.phaseIndex!);
    d.objective=input.position==='GK' ? 'Recover between short movements and reset for the next action.' :
      hard ? d.local.phaseIndex===2 ? 'Repeat short bursts with controlled active recovery.' : 'Hold an even pace through longer high-intensity intervals.' :
      'Build aerobic endurance and compare the same four-minute effort over time.';
    if (hard && withBall) s.title='Match-fitness intervals · '+input.position;
  }
  if (lane === 'scan') d.objective = 'Scan for a late cue, receive side-on and play to the open side.';
  if (lane === 'speed' && withBall && s.title.startsWith('Match-fitness')) s.title = input.position + ' · Acceleration and deceleration';
  if (!withBall && (lane === 'speed' || lane === 'capacity')) s.title = input.position + ' · ' + (lane === 'speed' ? 'Acceleration and deceleration' : 'Aerobic field conditioning');
  if (lane==='speed') d.objective='Develop '+positionSkills[input.position].speed+'.';
  Object.assign(d,prescribe(s,plan,week));
}
