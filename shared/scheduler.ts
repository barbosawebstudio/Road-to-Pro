import type { Change, Preview, Rules, Session } from './types';

export const defaultRules: Rules = {
  morning: '04:00', afternoon: '13:00', matchBufferDays: 1, maxDailyMinutes: 180, blockedDays: [],
};
export const isTeam = (s: Session) => s.kind === 'match' || s.kind === 'practice';
export const isMovable = (s: Session) => !isTeam(s) && !s.fixed && s.status === 'planned';
export const clockMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};
export const fitsDay = (time: string, duration: number) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && clockMinutes(time) + duration <= 1440;
export const sortSessions = (sessions: Session[]): Session[] =>
  [...sessions].sort((a, b) => a.day - b.day || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
export const overlaps = (a: Session, b: Session): boolean =>
  a.day === b.day && clockMinutes(a.time) < clockMinutes(b.time) + b.duration &&
  clockMinutes(b.time) < clockMinutes(a.time) + a.duration;
export const nearestDays = (day: number) =>
  [0, 1, 2, 3, 4, 5, 6].sort((a, b) => Math.abs(a - day) - Math.abs(b - day) || a - b);

export function duringUnavailableHours(session: Session, rules: Rules): boolean {
  const block = rules.unavailable;
  if (!block || !block.days.includes(session.day)) return false;
  const start = clockMinutes(session.time);
  return start < clockMinutes(block.end) && start + session.duration > clockMinutes(block.start);
}

// Neighbors use offsets relative to this Monday, e.g. the previous Sunday is -1.
export function validIndividualSlot(session: Session, local: Session[], rules: Rules, neighbors: Session[] = []): boolean {
  if (!Number.isInteger(session.day) || session.day < 0 || session.day > 6 ||
      rules.blockedDays.includes(session.day) || duringUnavailableHours(session, rules) || !fitsDay(session.time, session.duration)) return false;
  const active = local.filter(s => s.id !== session.id && s.status !== 'canceled');
  if (active.some(s => overlaps(session, s))) return false;
  const minutes = active.filter(s => s.day === session.day).reduce((sum, s) => sum + s.duration, session.duration);
  return minutes <= rules.maxDailyMinutes && (session.intensity !== 'high' ||
    ![...active, ...neighbors].some(s => s.kind === 'match' && s.status !== 'canceled' &&
      Math.abs(s.day - session.day) <= rules.matchBufferDays));
}

// Days may be relative to the selected week, e.g. next Monday is 7.
export function breaksRecoverySpacing(workout: Session, other: Session, rules: Rules): boolean {
  if (other.status === 'canceled') return false;
  const distance = Math.abs(workout.day - other.day);
  if (other.kind === 'match' && workout.intensity === 'high' && distance <= rules.matchBufferDays) return true;
  return workout.details?.soloFor === 'match' && ((other.intensity === 'high' && distance <= 1) ||
    (other.kind === 'match' && distance <= Math.max(1, rules.matchBufferDays)));
}

export function validProgramSlot(session: Session, local: Session[], rules: Rules, neighbors: Session[]) {
  if (!validIndividualSlot(session, local, rules, neighbors)) return false;
  const active = local.filter(s => s.id !== session.id && s.status !== 'canceled');
  const surrounding = [...active, ...neighbors.filter(s => s.status !== 'canceled')];
  if (session.intensity === 'high' && surrounding.some(s =>
    !isTeam(s) && s.intensity === 'high' && Math.abs(s.day - session.day) === 1)) return false;

  const gap = session.details?.soloFor;
  if (!gap) return true;
  if (active.some(s => s.kind === gap || (s.day === session.day && (isTeam(s) || s.kind === 'field' || s.intensity === 'high')))) return false;
  const occupiedDays = new Set(active.map(s => s.day));
  if (!occupiedDays.has(session.day) && occupiedDays.size >= 6) return false;
  if (gap === 'practice') return true;
  return !surrounding.some(s => breaksRecoverySpacing(session, s, rules));
}

export function validCalendarSlot(session: Session, local: Session[], rules: Rules, neighbors: Session[]) {
  if (session.details?.local?.revision) {
    const active=local.filter(o=>o.id!==session.id && o.status!=='canceled');
    if (session.details.morningOnly && active.some(o=>o.day===session.day)) return false;
    if (session.intensity==='high' && [...active,...neighbors].some(o=>o.status!=='canceled' &&
        o.intensity==='high' && Math.abs(o.day-session.day)<=1)) return false;
    return validProgramSlot(session,local,rules,neighbors);
  }
  return session.details?.soloFor ? validProgramSlot(session, local, rules, neighbors) : validIndividualSlot(session, local, rules, neighbors);
}

export function placeAffected(sessions: Session[], affected: Session[], rules: Rules, neighbors: Session[], allowed: (s: Session) => boolean = () => true) {
  const ids = new Set(affected.map(s => s.id));
  const proposed = sessions.filter(s => !ids.has(s.id));
  const changes: Change[] = [];
  const warnings: string[] = [];
  for (const session of sortSessions(affected)) {
    const time = session.kind === 'field' && !session.details?.morningOnly ? rules.afternoon : rules.morning;
    const full=session.details?.local?.revision && session.details.morningOnly &&
      new Set(proposed.filter(o=>o.status!=='canceled').map(o=>o.day)).size>=6;
    const chosen = full ? undefined : nearestDays(session.day).map(day => ({ ...session, day, time }))
      .find(candidate => validCalendarSlot(candidate, proposed, rules, neighbors) && allowed(candidate));
    proposed.push(chosen ?? session);
    if (!chosen) {
      warnings.push(`${session.title}: no valid slot. Review the original session before saving.`);
      changes.push({ id: session.id, before: session, after: null, reason: 'No valid slot. Original session retained for review.' });
    } else if (chosen.day !== session.day || chosen.time !== session.time) {
      changes.push({ id: session.id, before: session, after: chosen, reason: 'Moved to the nearest available preferred slot after the team schedule changed.' });
    }
  }
  return { proposed: sortSessions(proposed), changes, warnings };
}

export function editTeamEvent(source: Session, patch: Partial<Session>): Session {
  if (source.status === 'completed') throw new Error('Completed sessions cannot be edited');
  if (!isTeam(source)) throw new Error('Only team events trigger rescheduling');
  const keys = Object.keys(patch ?? {});
  if (!keys.length || keys.some(key => !['day', 'time', 'status'].includes(key))) {
    throw new Error('Only day, time and status can change for a team event');
  }
  if (patch.day !== undefined && (!Number.isInteger(patch.day) || patch.day < 0 || patch.day > 6)) throw new Error('Invalid day');
  if (patch.status !== undefined && !['planned', 'canceled'].includes(patch.status)) throw new Error('Invalid status');
  if (source.status === 'canceled' && patch.status !== 'planned') throw new Error('Restore this canceled event first');
  const updated = { ...source, ...patch, fixed: true };
  if (updated.status !== 'canceled' && !fitsDay(updated.time, updated.duration)) throw new Error('A team event must fit before midnight');
  if (updated.day === source.day && updated.time === source.time && updated.status === source.status) throw new Error('No changes requested');
  return updated;
}

export function previewTeam(sessions: Session[], source: Session | null, updated: Session, rules: Rules, baseVersion: number, neighbors: Session[], allowed: (s: Session) => boolean = () => true): Preview {
  const next = source ? sessions.map(s => s.id === source.id ? updated : s) : [...sessions, updated];
  const replacements: Change[] = [];
  const withFixture = next.map(session => {
    const replacesIntervals=updated.kind==='match' && session.details?.local?.matchCover;
    if (updated.status === 'canceled' || !isMovable(session) || !session.details ||
        (!replacesIntervals && session.details.soloFor !== updated.kind)) return session;
    const after: Session = { ...session, status: 'canceled', details: { ...session.details, replacedByFixtureId: updated.id } };
    replacements.push({ id: session.id, before: session, after,
      reason: replacesIntervals ? 'This week’s match replaces the individual endurance session.' : `The scheduled ${updated.kind} replaces this optional solo session for the week.` });
    return after;
  });
  const affected = withFixture.filter(s => isMovable(s) && !validCalendarSlot(s, withFixture, rules, neighbors));
  const result = placeAffected(withFixture, affected, rules, neighbors, allowed);
  result.changes.unshift(...replacements);
  if (updated.status !== 'canceled') {
    const locked = next.filter(s => !isMovable(s) && s.status !== 'canceled' && s.day === updated.day);
    if (locked.reduce((n, s) => n + s.duration, 0) > rules.maxDailyMinutes) {
      result.warnings.push('The fixed and completed events exceed the daily time limit. Review the fixture or your scheduling rules.');
    }
    for (const fixed of locked.filter(s => s.id !== updated.id && overlaps(updated, s))) {
      result.warnings.push(`${updated.title} overlaps fixed/completed session: ${fixed.title}`);
    }
  }
  result.changes.unshift({ id: updated.id, before: source, after: updated, reason: !source ? 'Team event added' :
    updated.status === 'canceled' ? 'Team event canceled' : 'Team event schedule changed' });
  return { ...result, baseVersion };
}

export function previewChange(sessions: Session[], eventId: string, patch: Partial<Session>, rules = defaultRules, baseVersion = 1): Preview {
  const source = sessions.find(s => s.id === eventId);
  if (!source) throw new Error('Event not found');
  return previewTeam(sessions, source, editTeamEvent(source, patch), rules, baseVersion, []);
}
