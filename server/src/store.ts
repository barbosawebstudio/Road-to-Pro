import { coachSlotConflict } from '../../shared/coach-week';
import type { SupabaseClient } from '@supabase/supabase-js';
import { seedPlan } from '../../shared/seed';
import { DEMO_WEEK, mondayOf } from '../../shared/calendar';
import { calendarWeeks, neighborSessions, type Weeks } from '../../shared/dated-schedule';
import { fixtureDisruptsSaved, validProgramSlot, type ProgramPreview, type ProgramRecord } from '../../shared/program';
import { readinessAllows } from '../../shared/readiness';
import { overlaps, sortSessions } from '../../shared/scheduler';
import type { Change, Plan, Rules, Session } from '../../shared/types';

export interface PlanRepository {
  load(): Promise<Plan>;
  commit(expected: number, next: Plan): Promise<void>;
}

function normalize(plan: Plan): Plan {
  const weekStart = plan.weekStart ?? DEMO_WEEK;
  return { ...plan, weekStart, weeks: calendarWeeks(plan) };
}

function selectWeek(raw: Plan, week: string): Plan {
  return { ...raw, weekStart: week, sessions: raw.weeks?.[week] ?? [] };
}

export function memoryRepository(initial: Plan): PlanRepository {
  let current = structuredClone(initial);
  return {
    async load() { return structuredClone(current); },
    async commit(expected, next) {
      // Compare at the write itself. An awaited preliminary read is insufficient.
      if (current.version !== expected) throw new Error('STALE_VERSION');
      current = structuredClone(next);
    },
  };
}

let demo = memoryRepository(seedPlan());
export function demoRepository() { return demo; }
export function resetMemory() { demo = memoryRepository(seedPlan()); }

export function emptyAthletePlan(): Plan {
  const plan = seedPlan();
  return { ...plan, sessions: [], weekStart: DEMO_WEEK, weeks: {}, history: [], programs: [] };
}

export function postgresRepository(reader: SupabaseClient, writer: SupabaseClient, athleteId?: string): PlanRepository {
  return {
    async load() {
      const result = athleteId
        ? await reader.from('athlete_plans').select('version,payload').eq('athlete_id', athleteId).maybeSingle()
        : await reader.from('plans').select('version,payload').eq('id', 'demo').single();
      if (result.error) throw new Error('STORAGE_ERROR');
      if (!result.data) {
        if (!athleteId) throw new Error('STORAGE_ERROR');
        return emptyAthletePlan();
      }
      const plan = result.data.payload as Plan;
      if (!plan || plan.version !== result.data.version) throw new Error('STORAGE_ERROR');
      return plan;
    },
    async commit(expected, next) {
      const args = { expected_version: expected, new_payload: next };
      const { error } = athleteId
        ? await writer.rpc('commit_athlete_plan', { ...args, owner_id: athleteId })
        : await writer.rpc('apply_calendar_plan', args);
      if (error) throw new Error(error.message.includes('STALE_VERSION') ? 'STALE_VERSION' : 'STORAGE_ERROR');
    },
  };
}

export class PlanStore {
  constructor(private readonly repo: PlanRepository) {}
  async getPlan(week?: string): Promise<Plan> {
    const raw = normalize(await this.repo.load());
    return selectWeek(raw, mondayOf(week ?? raw.weekStart!));
  }

  async update(expected: number, selected: string, change: (raw: Plan) => Partial<Plan>): Promise<Plan> {
    const raw = normalize(await this.repo.load());
    if (raw.version !== expected) throw new Error('STALE_VERSION');
    const next = { ...raw, ...change(raw), version: expected + 1 };
    next.sessions = next.weeks![raw.weekStart!] ?? [];
    await this.repo.commit(expected, next);
    return selectWeek(next, selected);
  }

  savePlan(expected: number, sessions: Session[], rules: Rules, changes: Change[], note: string, week = DEMO_WEEK, related: Weeks = {}) {
    return this.update(expected, week, raw => ({
      rules, weeks: { ...raw.weeks, ...related, [week]: sessions },
      history: [...raw.history, { at: new Date().toISOString(), weekStart: week, note, changes }],
    }));
  }

  async saveProgramPreview(preview: ProgramPreview, selectedIds: string[]): Promise<Plan> {
    const selection = new Set(selectedIds);
    if (!selection.size || selection.size !== selectedIds.length || selection.size > 180) throw new Error('Select valid sessions without duplicates');
    return this.update(preview.baseVersion, preview.input.startWeek, raw => {
      const weeks = { ...raw.weeks };
      const changes: Change[] = [];
      const additions: { week: string; session: Session }[] = [];
      for (const week of preview.weeks) {
        for (const item of week.suggestions.filter(s => selection.has(s.id))) {
          const s = item.session;
          if (!s || item.flagged) throw new Error('Selection contains a flagged session');
          const existing = weeks[week.weekStart] ?? [];
          if (existing.some(other => other.id === s.id || (other.status !== 'canceled' && overlaps(s, other)))) throw new Error('Session conflict');
          if (s.fixed && fixtureDisruptsSaved(s, week.weekStart, raw)) throw new Error('The team event conflicts with saved training');
          weeks[week.weekStart] = sortSessions([...existing, s]);
          additions.push({ week: week.weekStart, session: s });
          changes.push({ id: s.id, before: null, after: s, weekStart: week.weekStart, reason: `Program approved · week ${week.number}` });
        }
      }
      if (additions.length !== selection.size) throw new Error('Selection contains an unknown session');
      // Check the final calendar. Client selection order is irrelevant, including across weeks.
      const coached = new Map(preview.weeks.filter(w => w.coach).map(w => [w.weekStart, w]));
      for (const { week, session } of additions) {
        const decision = coached.get(week);
        if (!session.fixed && decision && coachSlotConflict(session, weeks[week], neighborSessions(weeks, week), raw, week,
          decision.number % 4 === 0 || preview.input.goal === 'recovery')) throw new Error('The coaching recommendation conflicts with the current schedule');
        if (!session.fixed && (!validProgramSlot(session, weeks[week], raw.rules, neighborSessions(weeks, week)) || !readinessAllows(raw, week, session))) {
          throw new Error('Selected sessions conflict with the current schedule');
        }
      }
      const at = new Date().toISOString();
      const { startWeek, ...coachingProfile } = preview.input;
      const { durationWeeks, position, goal, level } = coachingProfile;
      const approvedWeeks = new Set(additions.map(a => a.week));
      const coachNotes = preview.weeks.flatMap(w => w.coach && approvedWeeks.has(w.weekStart) ? [{ weekStart: w.weekStart, rationale: w.coach.rationale }] : []);
      const record: ProgramRecord = { id: preview.previewId, createdAt: at, startWeek, durationWeeks, position, goal, level,
        title: preview.title, source: preview.source, approved: additions.length, ...(coachNotes.length ? { coachNotes } : {}),
        skipped: preview.weeks.reduce((n, w) => n + w.suggestions.length, 0) - additions.length };
      return { weeks, coachingProfile, programs: [...(raw.programs ?? []), record],
        history: [...raw.history, { at, weekStart: startWeek, note: `Program approved: ${preview.title}`, changes }] };
    });
  }
}
