import { explainWeek, localSlot, weekBudget } from './local-coach';
import { personalize } from './prescription';
import { assumedFixtures, coachSlotConflict, coveredCoachSlot, dayNames, validateCoachWeeks, type CoachWeek } from './coach-week';
import { doubleDayOrder, finishDoubleDays } from './double-days';
import { randomUUID } from 'node:crypto';
import { addDays, mondayOf } from './calendar';
import { readinessAllows } from './readiness';
import { breaksRecoverySpacing, duringUnavailableHours, isTeam, overlaps, validProgramSlot } from './scheduler';
import { calendarWeeks, neighborSessions } from './dated-schedule';
import { positions, positionSkills, type Position } from './positions';
export { positions, type Position } from './positions';
import { addSoloTraining } from './solo-training';
export { validProgramSlot } from './scheduler';
import type { Intensity, Plan, Session, SoloFor } from './types';

export const goals = ['pro-trials','match-fitness','speed','strength','recovery'] as const;
export type ProgramGoal = typeof goals[number];
export const levels = ['intermediate','advanced','semi-pro','professional'] as const;
export type ProgramLevel = typeof levels[number];
export type ProgramInput = {
  position: Position; goal: ProgramGoal; level: ProgramLevel; durationWeeks: 4 | 8 | 12;
  doubleDays?: number[];
  morningOnly?: boolean;
  fastExposure?: boolean;
  trainingFocus?: 'soccer' | 'physical';
  usualTrainingDays?: number;
  startWeek: string; practiceDays: number[]; matchDay: number | null;
  practiceTime: string; matchTime: string; addTeamEvents: boolean;
  equipment: string; notes: string;
};
export type WorkoutTemplate = {
  endurance?: true; // Dedicated field slot from the local planner.
  title: string; kind: 'strength' | 'prehab' | 'field'; preferredDay: number;
  duration: number; intensity: Intensity; objective: string;
  exercises: string[]; rationale: string;
};
export type ProgramPhase = { name: string; focus: string; workouts: WorkoutTemplate[] };
export type ProgramBlueprint = { title: string; summary: string; phases: ProgramPhase[]; coachWeeks?: CoachWeek[] };
export type ProgramSuggestion = { id: string; type: 'workout' | 'team'; session: Session | null;
  soloFor?: SoloFor; flagged: boolean; explanation: string; proposedDay: number; template?: WorkoutTemplate };
export type ProgramWeek = { number: number; weekStart: string; phase: string; focus: string; progression: string;
  suggestions: ProgramSuggestion[]; warnings: string[]; soloNotes?: string[];
  coach?: { rationale: string; committedPerDay: number[] } };
export type ProgramPreview = { previewId: string; baseVersion: number; source: 'ai' | 'demo';
  input: ProgramInput; title: string; summary: string; weeks: ProgramWeek[]; warnings: string[] };
export type ProgramRecord = { id: string; createdAt: string; startWeek: string; durationWeeks: number;
  position: Position; goal: ProgramGoal; level: ProgramLevel; title: string;
  source: 'ai' | 'demo'; approved: number; skipped: number; coachNotes?: {weekStart: string; rationale: string}[] };

const clock = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const day = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 6;
export function validateProgramInput(value: unknown): ProgramInput {
  const p = value as Partial<ProgramInput>;
  if (!p || !positions.includes(p.position as Position) || !goals.includes(p.goal as ProgramGoal) ||
      !levels.includes(p.level as ProgramLevel) || ![4,8,12].includes(p.durationWeeks as number) ||
      typeof p.startWeek !== 'string' || mondayOf(p.startWeek) !== p.startWeek ||
      !Array.isArray(p.practiceDays) || p.practiceDays.length > 6 || !p.practiceDays.every(day) ||
      new Set(p.practiceDays).size !== p.practiceDays.length || !(p.matchDay === null || day(p.matchDay)) ||
      !clock(p.practiceTime) || !clock(p.matchTime) || typeof p.addTeamEvents !== 'boolean' ||
      typeof p.equipment !== 'string' || p.equipment.length > 260 ||
      typeof p.notes !== 'string' || p.notes.length > 500) throw new Error('Check position, dates, availability and preferences');
  if (p.fastExposure !== undefined && typeof p.fastExposure !== 'boolean') throw new Error('Choose a valid recent training exposure');
  if (p.morningOnly !== undefined && typeof p.morningOnly !== 'boolean') throw new Error('Choose a valid training window');
  if (p.trainingFocus !== undefined && !['soccer', 'physical'].includes(p.trainingFocus)) throw new Error('Unknown training focus');
  if (p.usualTrainingDays !== undefined && (!Number.isInteger(p.usualTrainingDays) || p.usualTrainingDays < 0 || p.usualTrainingDays > 7)) throw new Error('Choose 0–7 usual training days');
  if (p.doubleDays !== undefined && (!Array.isArray(p.doubleDays) || p.doubleDays.length > 7 || !p.doubleDays.every(day) || new Set(p.doubleDays).size !== p.doubleDays.length)) throw new Error('Choose valid double days');
  if (p.matchDay !== null && p.practiceDays.includes(p.matchDay!)) throw new Error('Match day cannot also be a recurring practice day');
  const mins = (t: string) => { const [h,m]=t.split(':').map(Number); return 60*h+m; };
  if (mins(p.practiceTime!) + 90 > 1440 || mins(p.matchTime!) + 105 > 1440) throw new Error('A team event cannot cross midnight');
  const { position, goal, level, durationWeeks, startWeek, practiceDays, matchDay, practiceTime, matchTime, addTeamEvents, equipment, notes } = p as ProgramInput;
  return { ...(p.fastExposure !== undefined && {fastExposure:p.fastExposure}), ...(p.morningOnly && {morningOnly:true}), ...(p.trainingFocus && {trainingFocus: p.trainingFocus}), ...(p.usualTrainingDays !== undefined && {usualTrainingDays: p.usualTrainingDays}),
    ...(p.morningOnly ? {doubleDays:[]} : p.doubleDays && { doubleDays: [...p.doubleDays].sort() }), position, goal, level, durationWeeks, startWeek, practiceDays, matchDay, practiceTime, matchTime, addTeamEvents, equipment, notes };
}
const text = (v: unknown, min: number, max: number): v is string =>
  typeof v === 'string' && v.trim().length >= min && v.length <= max;
export function validateBlueprint(value: unknown, coachInput?: ProgramInput): ProgramBlueprint {
  const b = value as ProgramBlueprint;
  if (!b || !text(b.title, 3, 100) || !text(b.summary, 15, 800) ||
      !Array.isArray(b.phases) || b.phases.length !== 4) throw new Error('Program blueprint must contain four training phases');
  for (const phase of b.phases) {
    if (!text(phase.name, 3, 70) || !text(phase.focus, 10, 300) ||
        !Array.isArray(phase.workouts) || phase.workouts.length < 4 || phase.workouts.length > 7) throw new Error('Invalid phase workouts');
    if (phase.workouts.filter(w => w.kind === 'field').length < 2 || !phase.workouts.some(w => w.kind === 'strength' || w.kind === 'prehab')) throw new Error('Each phase needs field and morning physical development');
    for (const w of phase.workouts) {
      if (!text(w.title, 3, 80) || !['strength','field','prehab'].includes(w.kind) ||
          !day(w.preferredDay) || !Number.isInteger(w.duration) || w.duration < 15 || w.duration > 120 ||
          !['low','moderate','high'].includes(w.intensity) || !text(w.objective, 8, 250) ||
          !text(w.rationale, 10, 300) || !Array.isArray(w.exercises) ||
          w.exercises.length < 2 || w.exercises.length > 8 ||
          !w.exercises.every(e => text(e, 5, 200))) throw new Error('Invalid workout in program blueprint');
    }
  }
  const core = { title: b.title, summary: b.summary, phases: structuredClone(b.phases) };
  return coachInput ? { ...core, coachWeeks: validateCoachWeeks(b.coachWeeks, coachInput, core.phases) } : core;
}

function progression(weekIndex: number): { multiplier: number; deload: boolean; note: string } {
  const deload = (weekIndex + 1) % 4 === 0;
  if (deload) return { multiplier: .72, deload: true, note: 'Planned deload: reduce duration and intensity; focus on readiness and technique.' };
  const withinBlock = weekIndex % 4;
  return { multiplier: 1 + withinBlock * .06, deload: false,
    note: withinBlock === 0 ? 'Establish quality and baseline workloads.' : `Progress gradually (+${withinBlock*6}% planned duration), only if recovering well.` };
}

export function fixtureDisruptsSaved(fixture: Session, week: string, plan: Plan): boolean {
  const calendar = calendarWeeks(plan);
  const local = calendar[week] ?? [];
  const active = local.filter(s => s.status !== 'canceled');
  if (active.some(s => overlaps(s, fixture))) return true;
  if (active.filter(s => s.day === fixture.day).reduce((n, s) => n + s.duration, fixture.duration) > plan.rules.maxDailyMinutes) return true;
  if (active.some(s => s.status === 'planned' && (
    (s.details?.soloFor && (s.details.soloFor === fixture.kind || s.day === fixture.day)) ||
    (s.details?.local?.matchCover && fixture.kind==='match') ||
    (s.details?.local?.revision && s.details.morningOnly && s.day===fixture.day)))) return true;
  if ([...active, ...neighborSessions(calendar, week)].some(s =>
    !isTeam(s) && s.status === 'planned' && breaksRecoverySpacing(s, fixture, plan.rules))) return true;
  return false;
}

function deloadWorkout(kind: WorkoutTemplate['kind'], input: ProgramInput, minutes: number) {
  const block = minutes - 10;
  if (kind === 'field' && input.trainingFocus === 'physical') {
    return { title: 'Deload · easy aerobic movement', details: { objective: 'Recover with easy, conversational movement.',
      exercises: ['5 min gentle walk to warm up', `Use ${block} minutes alternating easy jogging and walking at a conversational pace.`, '5 min relaxed walking'],
      rationale: 'Easy aerobic movement keeps the physical preparation week light.' } };
  }
  const subject = kind === 'field' ? positionSkills[input.position].technical : kind === 'strength' ? 'strength technique' : 'balance and mobility';
  const exercise = kind === 'field'
    ? `Use ${block} minutes for easy ball work on ${subject}. Alternate two minutes of practice with one minute walking.`
    : kind === 'strength'
      ? `Within ${block} minutes do up to 2 rounds of 6 comfortable chair squats, 6 incline push-ups and 6 dead bugs per side. Rest 60–90 seconds between movements.`
      : `Within ${block} minutes alternate 6 controlled balance reaches per side and 6 gentle ankle rocks per side. Walk between sets.`;
  return { title: `Deload · ${kind === 'field' ? input.position + ' ball work' : subject}`,
    details: { objective: `Rehearse ${subject} at an easy pace.`, exercises: ['5 min easy progressive warm-up', exercise, '5 min easy cooldown'],
      rationale: 'This planned lighter week reduces the work inside the session as well as its booked duration.' } };
}

// When adapting an existing program, occupied program slots count toward this week's core work.
function remainingCoreWork(templates: WorkoutTemplate[], saved: Session[], approvedIds: Set<string>) {
  const pending = new Set(templates);
  for (const session of saved) {
    if (session.status === 'canceled' || !session.details || session.details.soloFor || session.details.doubleDayAddition || !approvedIds.has(session.details.programId)) continue;
    const sameKind = [...pending].filter(t => t.kind === session.kind);
    const covered = sameKind.find(t => t.title === session.title) ?? sameKind[0];
    if (covered) pending.delete(covered);
  }
  return [...pending];
}

function canBuildIntervals(input:ProgramInput, week:ProgramWeek, local:Session[], s:Session) {
  const phase = Math.floor((week.number-1)*4/input.durationWeeks);
  const active = local.filter(o=>o.status!=='canceled' && o.id!==s.id);
  return (phase===1 || phase===2) && week.number%4!==0 && s.intensity==='moderate' &&
    (input.goal==='pro-trials' || (input.morningOnly && input.goal==='match-fitness')) && input.position!=='GK' && input.fastExposure===true &&
    input.level!=='intermediate' && (input.usualTrainingDays??0)>=5 &&
    active.filter(o=>o.intensity==='high').length<2 &&
    !active.some(o=>isTeam(o) || o.day===s.day ||
      (o.kind==='strength' && o.title.startsWith('Lower') && Math.abs(s.day-o.day)<=1));
}

const mkId = () => randomUUID();
/** Pure from the provided snapshot aside from ID generation (inject an ID factory in tests). */
export function buildProgramPreview(
  plan: Plan, input: ProgramInput, blueprintRaw: ProgramBlueprint, source: 'ai'|'demo',
  previewId = mkId(), idFactory: () => string = mkId,
): ProgramPreview {
  if (input.morningOnly) input = {...input,doubleDays:[]};
  const bp = validateBlueprint(blueprintRaw, source === 'ai' && input.doubleDays === undefined ? input : undefined);
  const weeks: ProgramWeek[] = [];
  const warnings: string[] = [];
  const calendar = calendarWeeks(plan);
  const approvedIds = new Set(plan.programs?.map(program => program.id));
  const fixtures = new Map<string, ProgramSuggestion[]>();
  // Place all dated commitments first so Sunday in one week sees next Monday's match.
  for (let i = 0; i < input.durationWeeks; i++) {
    const week = addDays(input.startWeek, i * 7);
    const saved = calendar[week] ?? [];
    const suggestions: ProgramSuggestion[] = [];
    const assumed: Session[] = [];
    for (const event of assumedFixtures(saved, input)) {
      const session: Session = { ...event, id: idFactory(), title: event.kind === 'match' ? 'Provisional match' : 'Provisional team practice',
        status: 'planned', fixed: true };
      assumed.push(session);
      if (!input.addTeamEvents) continue;
      const conflict = assumed.some(other => other.id !== session.id && overlaps(other, session)) || fixtureDisruptsSaved(session, week, plan);
      suggestions.push({ id: session.id, type: 'team', session: conflict ? null : session, flagged: conflict, proposedDay: event.day,
        explanation: conflict ? 'This assumed team event affects saved training. Use the calendar to preview the team event and its changes.' :
          'Assumed recurring team event. Select it to add it to the calendar.' });
    }
    calendar[week] = [...saved, ...assumed];
    fixtures.set(week, suggestions);
  }
  for (let i = 0; i < input.durationWeeks; i++) {
    const weekStart = addDays(input.startWeek, i * 7);
    const phase = bp.phases[Math.floor(i * 4 / input.durationWeeks)];
    const p = progression(i);
    const scheduled = calendar[weekStart];
    const neighbors = neighborSessions(calendar, weekStart);
    const suggestions = fixtures.get(weekStart)!;
    const weekWarnings = suggestions.filter(s => s.flagged).map(s => s.explanation);
    const decision = bp.coachWeeks?.[i];
    const coach = decision && { rationale: decision.rationale, committedPerDay: dayNames.map((_, day) =>
      scheduled.filter(s => s.status !== 'canceled' && s.day === day).length) };
    if (decision || source === "demo") {
      const needsReview = new Set(scheduled.filter(s => s.status === 'planned' && !isTeam(s) &&
        (!readinessAllows(plan, weekStart, s) || plan.rules.blockedDays.includes(s.day) || duringUnavailableHours(s, plan.rules)))
        .map(s => dayNames[s.day]));
      for (const day of needsReview) weekWarnings.push(`${day} has saved training outside your current availability or readiness preference. Review it in the calendar.`);
    }
    const soloNotes: string[] = [];
    const week: ProgramWeek = { number: i+1, weekStart, phase: phase.name, focus: phase.focus,
      progression: decision && !p.deload ? 'Individual sessions selected for this week.' : p.note,
      suggestions, warnings: weekWarnings, soloNotes, ...(coach && { coach }) };
    type Assignment = { template: WorkoutTemplate; day: number; soloFor?: SoloFor };
    let assignments: Assignment[];
    if (decision) {
      assignments = decision.slots.map<Assignment>(slot => ({
        template: phase.workouts[slot.templateIndex], day: slot.day,
        soloFor: slot.purpose === 'missing-match' ? 'match' : slot.purpose === 'missing-practice' ? 'practice' : undefined,
      })).sort((a, b) => a.day - b.day || Number(a.template.kind === 'field') - Number(b.template.kind === 'field'));
    } else {
      const remaining = remainingCoreWork(phase.workouts, scheduled, approvedIds);
      if (input.morningOnly) {
        const priority=(t:WorkoutTemplate)=>{
          if(t.title.startsWith('Lower')) return 0;
          if(t.kind==='field'&&t.intensity==='high') return 1;
          if(t.endurance && scheduled.some(o=>o.kind==='match' && o.status!=='canceled')) return 6;
          if(t.endurance || t.title.startsWith('Match-fitness') || t.title.startsWith('Aerobic')) return 2;
          if(t.kind==='strength') return 3;
          if(t.kind==='field'&&t.intensity==='moderate') return 4;
          return 5;
        };
        remaining.sort((a,b)=>priority(a)-priority(b));
      } else if (input.doubleDays) remaining.sort((a,b) => Number(a.kind === 'field') - Number(b.kind === 'field'));
      if (source === 'demo' && !input.doubleDays && input.usualTrainingDays !== undefined) {
        const priority = (t: WorkoutTemplate) => {
          if (t.kind === 'field' && t.intensity === 'high' && input.goal === 'speed') return -1;
          if (t.kind === 'strength' && t.preferredDay === 0) return 0;
          if (t.kind === 'strength' && input.goal === 'strength') return 1;
          if (t.kind === 'field' && t.intensity === 'moderate') return 2;
          if (t.kind === 'field' && t.intensity === 'high') return 3;
          return t.kind === 'strength' ? 4 : t.kind === 'prehab' ? 5 : 6;
        };
        remaining.sort((a,b) => priority(a)-priority(b));
      }
      const covered = phase.workouts.length - remaining.length;
      if (covered) soloNotes.push(`${covered} previously booked program session${covered === 1 ? ' counts' : 's count'} toward this week's core training.`);
      assignments = remaining.map(template => ({ template, day: template.preferredDay }));
    }
    for (const { template, day, soloFor } of assignments) {
      if (input.morningOnly && new Set(scheduled.filter(s=>s.status!=='canceled').map(s=>s.day)).size >= weekBudget(input,week,plan).days) break;
      if (source === 'demo' && input.doubleDays === undefined && input.usualTrainingDays !== undefined) {
        const budget = weekBudget(input,week,plan);
        if (scheduled.filter(s => s.status !== 'canceled').length >= budget.days + budget.pairs) break;
      }
      const scaledDuration = template.kind === 'prehab' || (decision && !p.deload) ? template.duration : Math.round(template.duration*p.multiplier/5)*5;
      const duration = Math.min(120, Math.max(15, scaledDuration));
      const time = template.kind === 'field' && !input.morningOnly ? plan.rules.afternoon : plan.rules.morning;
      const baseSession: Session = { id: idFactory(), title: template.title, kind: template.kind,
        day, time, duration, intensity: template.intensity, fixed: false, status: 'planned',
        details: { objective: template.objective, exercises: [...template.exercises], rationale: template.rationale,
          phase: phase.name, weekNumber: i+1, progression: week.progression, programId: previewId, ...(input.morningOnly && {morningOnly:true}), ...(soloFor && {soloFor}) } };
      if (p.deload) {
        const lighter = deloadWorkout(template.kind, input, duration);
        baseSession.title = lighter.title;
        baseSession.intensity = 'low';
        Object.assign(baseSession.details!, lighter.details);
      }
      let chosen: Session | undefined;
      let explanation: string;
      if (decision) {
        if (coveredCoachSlot(baseSession, scheduled)) {
          soloNotes.push(`${dayNames[day]} already has a booked ${template.kind === 'field' ? 'field' : 'physical'} session. It counts toward this recommendation.`);
          continue;
        }
        const canceled = scheduled.some(other => other.status === 'canceled' && !other.details?.replacedByFixtureId &&
          ((soloFor && other.details?.soloFor === soloFor) || (other.day === day && other.kind === template.kind && other.time === time)));
        const conflict = canceled ? 'You previously canceled this training slot.' :
          coachSlotConflict(baseSession, scheduled, neighbors, plan, weekStart, p.deload || input.goal === 'recovery');
        if (!conflict) chosen = baseSession;
        explanation = conflict ? `Held on ${dayNames[day]}: ${conflict}` : baseSession.details!.rationale;
      } else {
        chosen = doubleDayOrder(baseSession, input.doubleDays, scheduled, neighbors, plan.rules, p.deload || input.goal === 'recovery').map(day => ({ ...baseSession, day }))
          .find(s => source === 'demo' || input.morningOnly ? localSlot(plan,input,week,scheduled,neighbors,s) :
            validProgramSlot(s, scheduled, plan.rules, neighbors) && readinessAllows(plan, weekStart, s));
        explanation = chosen ? chosen.day === day
          ? `Fits the preferred ${time} training slot; no existing events moved. ${p.note}`
          : `Moved from day ${day+1} to day ${chosen.day+1} to fit your calendar and scheduling preferences. ${p.note}`
          : `No legal ${time} slot; needs manual review. The workout will NOT be saved.`;
      }
      if (chosen) scheduled.push(chosen);
      suggestions.push({ id: baseSession.id, type: 'workout', session: chosen ?? null, flagged: !chosen,
        proposedDay: day, template, explanation, ...(soloFor && {soloFor}) });
    }
    weeks.push(week);
  }
  // The AI has already chosen the weekly dose, including any appropriate solo work.
  for (const week of weeks) {
    if (week.coach) continue;
    const local = calendar[week.weekStart];
    const neighbors = neighborSessions(calendar, week.weekStart);
    const allow = source === 'demo' || input.morningOnly ? (s: Session) => localSlot(plan,input,week,local,neighbors,s) : undefined;
    const limit = weekBudget(input,week,plan);
    const atLimit = () => input.morningOnly
      ? new Set(local.filter(s=>s.status!=='canceled').map(s=>s.day)).size >= limit.days
      : source === 'demo' && input.usualTrainingDays !== undefined && !input.doubleDays &&
      local.filter(s => s.status !== 'canceled').length >= limit.days + limit.pairs;
    addSoloTraining({ plan, input, week, calendar, previewId, idFactory, allow, atLimit });
    finishDoubleDays(input, plan, week, calendar[week.weekStart], neighbors, previewId, idFactory, allow);
    if (source === 'demo') {
      for (const item of week.suggestions) {
        const s = item.session;
        if (!s || item.type !== 'workout') continue;
        const endurance = !!item.template?.endurance || item.soloFor === 'match';
        // Recheck the complete calendar, including adjacent weeks, before offering
        // a second demanding day. A blocked upgrade keeps the aerobic session.
        if (endurance && canBuildIntervals(input,week,local,s) && !limit.hold &&
            allow?.({...s,intensity:'high'})) {
          s.intensity = 'high';
          item.explanation = 'A separate interval day fits away from hard sessions. Check your effort and readiness before starting.';
        }
        personalize(s,input,{...plan,weeks:calendar},week.weekStart,endurance);
        if (item.template?.endurance && !limit.light && !local.some(o=>o.kind==='match' && o.status!=='canceled') && s.details?.local) {
          s.details.local.matchCover=true;
          item.explanation=(s.intensity==='high'?'Hard intervals are spaced apart. ':'This is a steady endurance day. ')+'A match added this week will replace it in the schedule preview.';
        }
      }
      explainWeek(plan,input,week,local,previewId);
    }
  }
  if (input.addTeamEvents && weeks.some(w => w.suggestions.some(s => s.type === 'team'))) warnings.push('Provisional team events are planning assumptions, not verified fixtures. Review before saving.');
  if (input.morningOnly) warnings.push('Morning-only: new individual workouts use your physical start time. Existing team commitments remain unchanged.');
  if (input.notes.trim()) warnings.push(source === 'demo' ? 'The rules-based coach does not interpret free-text notes. Check your constraints before approving.' : 'Training notes guide suggestions but are not medical advice. Modify training if symptoms or recovery warrant.');
  return { previewId, baseVersion:plan.version, source, input, title:bp.title, summary:bp.summary, weeks, warnings };
}
