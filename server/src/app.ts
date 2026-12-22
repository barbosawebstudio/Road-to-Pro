import { prescribe } from '../../shared/prescription';
import express from 'express';
import { isDeepStrictEqual } from 'node:util';
import { buildRuntime, localRequest, workspace, type Runtime } from './workspace';
import { ProposalCache } from './proposals';
import { randomUUID } from 'node:crypto';
import { generateIdeas, previewIdeas, validateAiRequest, type AiPreview } from './ai-planner';
import { mondayOf } from '../../shared/calendar';
import { calendarWeeks, neighborSessions, previewFixture } from '../../shared/dated-schedule';
import { isSessionResult, workoutMetric } from '../../shared/performance';
import { readinessAllows, validateReadiness } from '../../shared/readiness';
import { buildProgramPreview, validateProgramInput } from '../../shared/program';
import type { ProgramPreview } from '../../shared/program';
import { generateBlueprint } from './program-planner';
import { editTeamEvent, isTeam, overlaps, sortSessions, validCalendarSlot } from '../../shared/scheduler';
import type { Intensity, Kind, Plan, Preview, Rules, Session, Status } from '../../shared/types';

const kinds: Kind[] = ['match', 'practice', 'strength', 'prehab', 'field'];
const intensities: Intensity[] = ['low', 'moderate', 'high'];
const statuses: Status[] = ['planned', 'completed', 'canceled'];
const clock = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const validDay = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 6;

function checkVersion(plan: Plan, version: unknown): void {
  if (version !== plan.version) throw new Error('STALE_VERSION');
}
function checkRules(value: unknown, previous: Rules): Rules {
  const v = value as Rules;
  if (!v || !clock(v.morning) || !clock(v.afternoon) ||
      !Number.isInteger(v.matchBufferDays) || v.matchBufferDays < 0 || v.matchBufferDays > 3 ||
      !Number.isInteger(v.maxDailyMinutes) || v.maxDailyMinutes < 30 || v.maxDailyMinutes > 480 ||
      !Array.isArray(v.blockedDays) || !v.blockedDays.every(validDay) || new Set(v.blockedDays).size !== v.blockedDays.length) {
    throw new Error('Invalid rules. Choose valid slots, 0–3 match-buffer days, 30–480 daily minutes and valid weekdays.');
  }
  const block = v.unavailable === undefined ? previous.unavailable : v.unavailable;
  if (block != null && (!Array.isArray(block.days) || !block.days.length || !block.days.every(validDay) ||
      new Set(block.days).size !== block.days.length || !clock(block.start) || !clock(block.end) || block.start >= block.end)) {
    throw new Error('Choose at least one unavailable weekday and an end time after the start time on the same day.');
  }
  return { ...(block && { unavailable: { days: [...block.days].sort(), start: block.start, end: block.end } }), morning: v.morning, afternoon: v.afternoon,
    matchBufferDays: v.matchBufferDays, maxDailyMinutes: v.maxDailyMinutes, blockedDays: [...v.blockedDays] };
}
function checkSession(value: unknown): Session {
  const s = value as Session;
  if (!s || typeof s.id !== 'string' || s.id.length > 80 ||
      typeof s.title !== 'string' || s.title.trim().length < 2 || s.title.trim().length > 80 ||
      !kinds.includes(s.kind) || !validDay(s.day) || !clock(s.time) ||
      !Number.isInteger(s.duration) || s.duration < 10 || s.duration > 240 ||
      !statuses.includes(s.status) || !intensities.includes(s.intensity)) {
    throw new Error('Invalid session: check title, type, weekday, start time, duration and intensity');
  }
  const [h, m] = s.time.split(':').map(Number);
  if (h * 60 + m + s.duration > 1440) throw new Error('Sessions cannot extend past midnight in this demo');
  const details = s.details;
  if (details && (typeof details.objective !== 'string' || details.objective.length > 250 ||
      (details.soloFor !== undefined && (s.kind !== 'field' || !['practice', 'match'].includes(details.soloFor))) ||
      (details.replacedByFixtureId !== undefined && (!details.soloFor || s.status !== 'canceled' ||
        typeof details.replacedByFixtureId !== 'string' || !details.replacedByFixtureId.length || details.replacedByFixtureId.length > 80)) ||
      !Array.isArray(details.exercises) || details.exercises.length > 8 ||
      !details.exercises.every(e => typeof e === 'string' && e.length <= 200) ||
      typeof details.rationale !== 'string' || details.rationale.length > 300 ||
      typeof details.phase !== 'string' || details.phase.length > 70 ||
      !Number.isInteger(details.weekNumber) || details.weekNumber < 1 || details.weekNumber > 12 ||
      typeof details.progression !== 'string' || details.progression.length > 300 ||
      typeof details.programId !== 'string' || details.programId.length > 80)) {
    throw new Error('Invalid workout instructions');
  }
  const { id, kind, day, time, duration, status, intensity } = s;
  return { id, title: s.title.trim(), kind, day, time, duration, status, intensity, fixed: isTeam(s), ...(details ? { details } : {}) };
}
function validatePlacement(session: Session, sessions: Session[], plan: Plan): void {
  if (session.status === 'canceled') return;
  if (sessions.some((s) => s.id !== session.id && s.status !== 'canceled' && overlaps(session, s))) {
    throw new Error('This session overlaps another event');
  }
  if (!session.fixed && (!validCalendarSlot(session, sessions, plan.rules, neighborSessions(calendarWeeks(plan), plan.weekStart!)) || !readinessAllows(plan, plan.weekStart!, session))) {
    throw new Error('The individual workout conflicts with the configured scheduling rules');
  }
}
function errorResponse(res: express.Response, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  if (message === 'STALE_VERSION') { res.status(409).json({ error: 'Plan changed. Refresh and review again.' }); return; }
  if (message === 'STORAGE_ERROR' || message === 'AUTH_UNAVAILABLE') { res.status(503).json({ error: 'The athlete service is unavailable. Try again shortly.' }); return; }
  if (message === 'MODEL_CONFIGURATION') { res.status(502).json({error:'OpenAI could not authorize this server. Check its API key and model access.'}); return; }
  if (message === 'MODEL_PROVIDER_LIMIT') { res.status(503).json({error:'OpenAI is limiting requests. Check the API project quota or try again later.'}); return; }
  if (message === 'MODEL_UNAVAILABLE') { res.status(502).json({ error: 'The coaching service could not return a valid plan. Please try again.' }); return; }
  if (message === 'GENERATION_LIMIT') { res.status(429).json({ error: 'The generation limit has been reached. Try again later.' }); return; }
  if (message === 'PREVIEW_CAPACITY') { res.status(429).json({ error: 'The preview queue is full. Try again shortly.' }); return; }
  res.status(400).json({ error: message });
}

function weekFromQuery(req: express.Request): string | undefined {
  if (req.query.week === undefined) return undefined;
  if (typeof req.query.week !== 'string') throw new Error('Invalid week date');
  return mondayOf(req.query.week);
}
function weekFromBody(body: any): string | undefined {
  return body?.weekStart === undefined ? undefined : mondayOf(body.weekStart);
}

export function createApp(runtime: Runtime) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    if (runtime.config.mode === 'accounts') {
      const origin = new URL(runtime.config.url).origin;
      res.set('Content-Security-Policy', `default-src 'self'; connect-src 'self' ${origin}; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self'`);
    }
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (runtime.config.mode !== 'accounts' && !localRequest(req)) return res.status(403).json({ error: 'This workspace is local only' });
    next();
  });
  const address = process.env.SUPPORT_EMAIL?.trim();
  const supportEmail = address && /^[A-Z0-9._+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(address) ? address : undefined;
  app.get('/api/config', (_req, res) => res.json({ ...runtime.config, supportEmail, aiConfigured: Boolean(process.env.OPENAI_API_KEY?.trim()) }));
  app.use('/api', async (req, res, next) => {
    try {
      const token = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') ?? '')?.[1];
      const context = await runtime.resolve(token);
      if (!context) return res.status(401).json({ error: 'Sign in to open your training calendar' });
      res.locals.workspace = context;
      next();
    } catch { res.status(503).json({ error: 'Unable to verify your session. Try again shortly.' }); }
  });
  app.use(express.json({ limit: '128kb' }));
  const teamPreviews = new ProposalCache<Preview>();
  const workouts = new ProposalCache<AiPreview>();
  const programs = new ProposalCache<ProgramPreview>();
  // Bound paid generation on this single Node process, per verified athlete and in total.
  const budgets = new Map<string, { since: number; count: number }>();
  let inFlight = 0;
  let hourly = { since: Date.now(), count: 0 };
  async function generate<T>(owner: string, run: () => Promise<T>) {
    if (!process.env.OPENAI_API_KEY?.trim()) return run();
    const now = Date.now();
    for (const [key, bucket] of budgets) if (now - bucket.since >= 3_600_000) budgets.delete(key);
    const budget = budgets.get(owner) ?? { since: now, count: 0 };
    if (now - hourly.since >= 3_600_000) hourly = { since: now, count: 0 };
    if (budget.count >= 6 || hourly.count >= 40 || inFlight >= 3) throw new Error('GENERATION_LIMIT');
    hourly.count++;
    budget.count++;
    budgets.set(owner, budget);
    inFlight++;
    try { return await run(); }
    catch (error) {
      if (error instanceof Error && ['MODEL_CONFIGURATION','MODEL_PROVIDER_LIMIT'].includes(error.message)) throw error;
      throw new Error('MODEL_UNAVAILABLE');
    }
    finally { inFlight--; }
  }

  app.get('/api/plan', async (req, res) => {
    try { res.json(await workspace(res).store.getPlan(weekFromQuery(req))); }
    catch (error) { errorResponse(res, error); }
  });

  app.post('/api/preview', async (req, res) => {
    try {
      const weekStart = weekFromBody(req.body);
      const plan = await workspace(res).store.getPlan(weekStart);
      if (req.body.baseVersion !== undefined) checkVersion(plan, req.body.baseVersion);
      let source: Session | null = null;
      let updated: Session;
      if (req.body.session) {
        updated = checkSession({ ...req.body.session, id: randomUUID(), status: 'planned', details: undefined });
        if (!isTeam(updated)) throw new Error('Choose a match or practice');
      } else {
        source = plan.sessions.find(s => s.id === req.body.eventId) ?? null;
        if (!source) throw new Error('Team event not found');
        updated = editTeamEvent(source, req.body.patch);
      }
      const proposal = previewFixture(plan, source, updated);
      proposal.previewId = randomUUID();
      teamPreviews.put(proposal.previewId, workspace(res).owner, proposal);
      res.json(proposal);
    } catch (error) { errorResponse(res, error); }
  });

  app.post('/api/confirm', async (req, res) => {
    try {
      const { store, owner } = workspace(res);
      const plan = await store.getPlan(weekFromBody(req.body));
      checkVersion(plan, req.body?.baseVersion);
      const expected = teamPreviews.get(req.body.previewId, owner);
      if (plan.version !== expected.baseVersion || plan.weekStart !== expected.weekStart) throw new Error('Preview week or version changed');
      // V5 clients echo the full preview. New clients only need the saved proposal ID.
      for (const key of ['proposed', 'changes', 'warnings', 'relatedWeeks'] as const) {
        if (key in req.body && !isDeepStrictEqual(req.body[key], expected[key])) throw new Error('Preview mismatch');
      }
      if (expected.warnings.length) return res.status(422).json({ error: 'Resolve flagged sessions before confirmation' });
      const saved = await store.savePlan(plan.version, expected.proposed, plan.rules, expected.changes, 'Team schedule revised', plan.weekStart, expected.relatedWeeks);
      teamPreviews.delete(req.body.previewId);
      res.json(saved);
    } catch (error) { errorResponse(res, error); }
  });

  app.post('/api/sessions', async (req, res) => {
    try {
      const weekStart = weekFromBody(req.body);
      const plan = await workspace(res).store.getPlan(weekStart);
      checkVersion(plan, req.body?.baseVersion);
      const session = checkSession({ ...req.body?.session, id: randomUUID(), status: 'planned', details: undefined });
      if (isTeam(session)) {
        const preview = previewFixture(plan, null, session);
        if (preview.warnings.length || preview.changes.length > 1) throw new Error('Preview the team event to review its impact on existing training');
      }
      validatePlacement(session, plan.sessions, plan);
      res.status(201).json(await workspace(res).store.savePlan(plan.version, sortSessions([...plan.sessions, session]), plan.rules,
        [{ id: session.id, before: null, after: session, reason: 'Session added to the calendar' }], 'Session added', plan.weekStart));
    } catch (error) { errorResponse(res, error); }
  });

  app.patch('/api/sessions/:id', async (req, res) => {
    try {
      const weekStart = weekFromBody(req.body);
      const plan = await workspace(res).store.getPlan(weekStart);
      checkVersion(plan, req.body?.baseVersion);
      const source = plan.sessions.find((s) => s.id === req.params.id);
      if (!source) throw new Error('Session not found');
      const patch = req.body?.patch;
      const completing = patch?.status === 'completed' && Object.keys(patch).every(k => k === 'status' || k === 'result');
      if ((source.fixed || isTeam(source)) && !completing) throw new Error('Use team-event preview to reschedule or cancel fixed events');
      if (source.status !== 'planned') throw new Error('Completed and canceled sessions are immutable');
      if (!patch || Object.keys(patch).length === 0 ||
        Object.keys(patch).some((k) => !['title', 'day', 'time', 'duration', 'intensity', 'status', 'result'].includes(k))) {
        throw new Error('Invalid individual session update');
      }
      const updated = { ...source, ...checkSession({ ...source, ...patch }) };
      if (completing && source.details?.local && plan.weekStart) {
        updated.details = { ...source.details, ...prescribe(source, plan, plan.weekStart) };
      }
      if ('result' in patch) {
        if (!completing || !isSessionResult(patch.result)) throw new Error('Log actual minutes (1–480) and session effort (0–10) on completion');
        const {minutes, rpe, skillScore, loadLb, intervalMeters, sprintSeconds} = patch.result;
        const metric = workoutMetric(source,plan,plan.weekStart);
        if ((skillScore !== undefined && metric !== 'score') || (loadLb !== undefined && metric !== 'weight') || (intervalMeters !== undefined && metric !== 'distance') || (sprintSeconds !== undefined && metric !== 'sprint')) throw new Error('Choose the measurement shown for this workout');
        updated.result = {minutes,rpe,...(skillScore !== undefined && {skillScore}),...(loadLb !== undefined && {loadLb}),...(intervalMeters !== undefined && {intervalMeters}),...(sprintSeconds !== undefined && {sprintSeconds})};
      }
      if (isDeepStrictEqual(updated, source)) throw new Error('No changes requested');
      if (!completing && updated.status !== 'canceled') validatePlacement(updated, plan.sessions, plan);
      const sessions = sortSessions(plan.sessions.map((s) => s.id === source.id ? updated : s));
      res.json(await workspace(res).store.savePlan(plan.version, sessions, plan.rules,
        [{ id: source.id, before: source, after: updated, reason: updated.status === 'completed' ? 'Session completed' : updated.status === 'canceled' ? 'Session canceled' : 'Session edited' }],
        source.fixed ? 'Team event completed' : 'Individual training updated', plan.weekStart));
    } catch (error) { errorResponse(res, error); }
  });

  app.patch('/api/rules', async (req, res) => {
    try {
      const weekStart = weekFromBody(req.body);
      const plan = await workspace(res).store.getPlan(weekStart);
      checkVersion(plan, req.body?.baseVersion);
      const rules = checkRules(req.body?.rules, plan.rules);
      if (JSON.stringify(rules) === JSON.stringify(plan.rules)) throw new Error('Rules have not changed');
      res.json(await workspace(res).store.savePlan(plan.version, plan.sessions, rules, [], 'Scheduling preferences updated', plan.weekStart));
    } catch (error) { errorResponse(res, error); }
  });

  app.put('/api/readiness/:date', async (req, res) => {
    try {
      const date = req.params.date;
      const entry = validateReadiness(date, req.body?.entry);
      const week = mondayOf(date);
      const saved = await workspace(res).store.update(req.body?.baseVersion, week, raw => {
        if (isDeepStrictEqual(raw.readiness?.[date], entry)) throw new Error('This check-in is already saved');
        return { readiness: { ...raw.readiness, [date]: entry },
          history: [...raw.history, { at: new Date().toISOString(), weekStart: week, note: `Daily readiness recorded for ${date}`, changes: [] }] };
      });
      res.json(saved);
    } catch (error) { errorResponse(res, error); }
  });

  app.post('/api/ai/generate', async (req, res) => {
    try {
      const { store, owner } = workspace(res);
      const plan = await store.getPlan(weekFromBody(req.body));
      const input = validateAiRequest(req.body);
      const result = await generate(owner, () => generateIdeas(plan, input));
      const preview = previewIdeas(plan, result.ideas, result.source, result.summary);
      workouts.put(preview.previewId, owner, preview);
      res.json(preview);
    } catch (error) { errorResponse(res, error); }
  });
  app.post('/api/ai/confirm', async (req, res) => {
    try {
      const { store, owner } = workspace(res);
      const { previewId, selectedIds, baseVersion } = req.body ?? {};
      const preview = workouts.get(previewId, owner);
      const plan = await store.getPlan(preview.weekStart);
      checkVersion(plan, baseVersion);
      checkVersion(plan, preview.baseVersion);
      if (!Array.isArray(selectedIds) || selectedIds.length < 1 || selectedIds.length > 5 || new Set(selectedIds).size !== selectedIds.length) {
        throw new Error('Select 1–5 different proposed workouts');
      }
      const approved: Session[] = [];
      for (const id of selectedIds) {
        const session = preview.suggestions.find(s => !s.flagged && s.session?.id === id)?.session;
        if (!session) throw new Error('Unknown or flagged workout');
        validatePlacement(session, [...plan.sessions, ...approved], plan);
        approved.push(session);
      }
      const changes = approved.map(s => ({ id: s.id, before: null, after: s, reason: 'Athlete approved this workout' }));
      const saved = await store.savePlan(plan.version, sortSessions([...plan.sessions, ...approved]), plan.rules, changes,
        preview.source === 'ai' ? 'AI workouts approved' : 'Offline workouts approved', plan.weekStart);
      workouts.delete(previewId);
      res.json(saved);
    } catch (error) { errorResponse(res, error); }
  });

  app.post('/api/program/generate', async (req, res) => {
    try {
      const { store, owner } = workspace(res);
      const input = validateProgramInput(req.body);
      const plan = await store.getPlan(input.startWeek);
      const generated = await generate(owner, () => generateBlueprint(plan, input));
      const proposal = buildProgramPreview(plan, input, generated.blueprint, generated.source);
      programs.put(proposal.previewId, owner, proposal);
      res.json(proposal);
    } catch (error) { errorResponse(res, error); }
  });
  app.post('/api/program/confirm', async (req, res) => {
    try {
      const { store, owner } = workspace(res);
      const { previewId, baseVersion, selectedIds } = req.body ?? {};
      if (typeof previewId !== 'string' || !Array.isArray(selectedIds)) throw new Error('Invalid approval');
      const preview = programs.get(previewId, owner);
      if (baseVersion !== preview.baseVersion) throw new Error('STALE_VERSION');
      const saved = await store.saveProgramPreview(preview, selectedIds);
      programs.delete(previewId);
      res.json(saved);
    } catch (error) { errorResponse(res, error); }
  });
  // Deployed demo: Express also serves the compiled Vite frontend.
  // API endpoints above run first; unknown API paths never return HTML.
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found' }));

  app.use('/api', (err: { type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const tooLarge = err.type === 'entity.too.large';
    res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Request exceeds the allowed size' : 'Invalid JSON request' });
  });
  return app;
}

export const runtime = buildRuntime(process.env);
export const app = createApp(runtime);
