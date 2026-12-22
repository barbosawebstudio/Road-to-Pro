import { addDays, mondayOf, DEMO_WEEK } from './calendar';
import { coachSlotConflict, dayNames } from './coach-week';
import { clockMinutes, isTeam } from './scheduler';
import type { Plan, Session } from './types';
import type { ProgramInput, ProgramWeek } from './program';
import { isSessionResult } from './result';

export function lightSignal(plan: Plan, date: string) {
  const check = plan.readiness?.[date];
  return !!check && (check.preference !== 'usual' || check.fatigue >= 4 || check.soreness >= 4 || check.sleepHours < 6);
}

// Never use a later date, a planned effort, or a different athlete's history.
export function lastEffort(plan: Plan, date: string, kind?: Session['kind'], lane?: string, days = 14, comparable?: (s:Session) => boolean) {
  for (let offset = 1; offset <= days; offset++) {
    const prior = addDays(date, -offset);
    const week = mondayOf(prior);
    const sessions = plan.weeks?.[week] ?? (week === (plan.weekStart ?? DEMO_WEEK) ? plan.sessions : []);
    const found = sessions.filter(s => s.status === 'completed' && isSessionResult(s.result) &&
      (!comparable || comparable(s)) && (!kind || s.kind === kind) && (!lane || !s.details?.local || lane === s.details.local.lane) &&
      addDays(week, s.day) === prior).sort((a,b) => b.time.localeCompare(a.time))[0];
    if (found) return { ...found.result!, duration: found.duration, date: prior,
      withBall: found.details?.local?.withBall, position: found.details?.local?.position,
      lift: found.details?.local?.lane === 'lower' ? found.details.local.kit?.squat : found.details?.local?.kit?.press };
  }
}

// Count logged hard efforts, not unrecorded sessions or future plans.
export function recentHardEfforts(plan: Plan, date: string, days = 3) {
  let count = 0;
  for (let offset=1; offset<=days; offset++) {
    const prior=addDays(date,-offset), week=mondayOf(prior);
    const sessions=plan.weeks?.[week] ?? (week===(plan.weekStart ?? DEMO_WEEK)?plan.sessions:[]);
    count += sessions.filter(s=>s.status==='completed' && addDays(week,s.day)===prior &&
      isSessionResult(s.result) && s.result!.rpe>=8).length;
  }
  return count;
}

export function weekBudget(input: ProgramInput, week: ProgramWeek, plan: Plan) {
  const automatic = input.doubleDays === undefined;
  const last = lastEffort(plan, week.weekStart, undefined, undefined, 3);
  const hold = recentHardEfforts(plan,week.weekStart) >= 2 || !!last && (last.rpe >= 9 || last.minutes < last.duration * .7);
  const light = week.number % 4 === 0 || input.goal === 'recovery';
  const days = Math.min(6, Math.max(1, input.usualTrainingDays ?? 6));
  const pairs = days < 5 || (input.level === 'intermediate' && input.usualTrainingDays !== undefined) ? 0 :
    input.usualTrainingDays === undefined ? 3 : days - 4;
  return { days: automatic || input.morningOnly ? days : 6, pairs: light || hold ? 0 : automatic ? pairs : input.doubleDays!.length, hold, light };
}

export function localSlot(plan: Plan, input: ProgramInput, week: ProgramWeek, local: Session[], neighbors: Session[], s: Session) {
  const budget = weekBudget(input, week, plan);
  const active = local.filter(o => o.status !== 'canceled' && o.id !== s.id);
  const days = new Set(active.map(o => o.day));
  const today = active.filter(o => o.day === s.day);
  const date = addDays(week.weekStart, s.day);
  if (coachSlotConflict(s, local, neighbors, plan, week.weekStart, budget.light)) return false;
  if (local.some(o => o.status === 'canceled' && !o.details?.replacedByFixtureId && o.day === s.day && o.kind === s.kind && o.time === s.time)) return false;
  if (lightSignal(plan,date) && (today.length || s.intensity !== 'low')) return false;
  if (s.intensity === 'high' && [...active,...neighbors].some(o => o.status !== 'canceled' && o.intensity === 'high' && Math.abs(o.day-s.day) <= 1)) return false;
  if (!today.length) return days.size < budget.days;
  if (active.length - days.size >= budget.pairs) return false;
  const first = today[0];
  if (input.doubleDays === undefined && input.usualTrainingDays !== undefined &&
      (first.intensity === 'high' || s.intensity === 'high' || (isTeam(first) && s.intensity !== 'low'))) return false;
  const [a,b] = first.time < s.time ? [first,s] : [s,first];
  return clockMinutes(b.time) - clockMinutes(a.time) - a.duration >= 180;
}

export function explainWeek(plan: Plan, input: ProgramInput, week: ProgramWeek, local: Session[], previewId: string) {
  const budget = weekBudget(input,week,plan);
  const committed = local.filter(s => s.status !== 'canceled' && s.details?.programId !== previewId);
  const team = committed.filter(isTeam).length;
  const checkDays = dayNames.filter((_,i) => lightSignal(plan, addDays(week.weekStart,i)));
  const reason = budget.light ? 'Lighter week. No extra pairs or solo cover.' :
    budget.hold ? 'Recent logged efforts were hard or shorter than planned. No new doubles this week.' :
    input.morningOnly ? 'Morning-only: one individual workout per day, at your physical start time.' :
    input.doubleDays ? 'Only your selected days can have a second session.' :
    input.usualTrainingDays === undefined ? 'Frequency unreported. The calendar sets the schedule with one day kept open where possible.' :
    input.usualTrainingDays === 0 ? 'Starting with one training day and no doubles.' :
    'Based on your recent frequency, aim for up to ' + budget.days + ' active days and ' + budget.pairs + ' double days.';
  week.coach = { committedPerDay: dayNames.map((_,i) => committed.filter(s => s.day === i).length),
    rationale: [reason, team ? team === 1 ? 'One team commitment counts first.' : team + ' team commitments count first.' : 'No team commitments this week.',
      checkDays.length ? 'Check-ins limit individual work on ' + checkDays.join(', ') + '.' : '',
      input.morningOnly ? 'Your morning limit includes days already reserved for team events.' : 'Pairs need separate morning and field slots with at least three hours between them.'].filter(Boolean).join(' ') };
}
