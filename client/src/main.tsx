import { GateCue } from './gate-cue';
import { ProgramVolume } from './program-volume';
import { prescribe } from '../../shared/prescription';
import { lightSignal } from '../../shared/local-coach';
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, AlertTriangle, ArrowRight, CalendarDays, Check, Clock,
  History, Pencil, Plus, RefreshCw, Settings2, ShieldCheck, Trash2, ChevronLeft, ChevronRight,
  X, Sparkles, Layers3, Dumbbell, Target, ClipboardCheck,
} from 'lucide-react';
import type { Intensity, Kind, Plan, Preview, Rules, Session } from '../../shared/types';
import type { ProgramInput, ProgramPreview, Position } from '../../shared/program';
import { DEMO_WEEK, mondayOf, addDays, dateLabel } from '../../shared/calendar';
import { Privacy } from './privacy';
import { AccountGate, api, type Identity } from './account';
import { SessionCompletion } from './session-completion';
import { PerformancePanel, WorkoutSteps } from './performance-panel';
import { workoutMetric, workoutMetrics, type SessionResult } from '../../shared/performance';
import { CheckIn } from './readiness';
import { positionLabels } from '../../shared/positions';
import './style.css';
import './visuals.css';
import { BrandMark, DashboardHero, TrainingFocus, WeekSnapshot } from './visuals';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const shortDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const rangeLabel = (week: string) => `${dateLabel(week)} – ${dateLabel(addDays(week, 6))}`;
type Tab = 'calendar' | 'history' | 'rules' | 'ai' | 'program' | 'readiness';
type AiIdea = { title:string;kind:'field'|'strength'|'prehab';preferredDay:number;duration:number;intensity:Intensity;objective:string;exercises:string[];rationale:string };
type AiSuggestion = { idea:AiIdea;session:Session|null;flagged:boolean;reason:string };
type AiPreview = { previewId:string;baseVersion:number;weekStart:string;source:'ai'|'demo';summary:string;suggestions:AiSuggestion[] }; 
type SessionDraft = Pick<Session, 'kind' | 'title' | 'day' | 'time' | 'duration' | 'intensity'>;

const defaultProgram: ProgramInput = {
  position:'CM', goal:'pro-trials', level:'advanced', durationWeeks:12, startWeek:mondayOf(todayISO()),
  practiceDays:[1,3], matchDay:5, practiceTime:'20:00', matchTime:'15:00',
  addTeamEvents:true, equipment:'Dumbbells up to 30 lb each, bench, ball, cones, open field', notes:'',
};

type ProgramDraft = Omit<ProgramInput, 'position'|'level'|'goal'> & {
  position: Position | ''; level: ProgramInput['level'] | ''; goal: ProgramInput['goal'] | '';
};
function initialProfile(mode: Identity['mode']): ProgramDraft {
  return mode === 'demo' ? { ...defaultProgram } : { ...defaultProgram, position: '', level: '', goal: '',
    equipment: '', practiceDays: [], matchDay: null };
}

const blankDraft: SessionDraft = {
  kind: 'field', title: '', day: 0, time: '13:00', duration: 60, intensity: 'moderate',
};
const niceTime = (time: string): string => {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error);
function byScheduledTime(a: Pick<Session, 'day' | 'time'> | null, b: Pick<Session, 'day' | 'time'> | null) {
  if (!a) return b ? 1 : 0;
  if (!b) return -1;
  return a.day - b.day || a.time.localeCompare(b.time);
}

function WorkoutGuide({session,plan,week}:{session:Session;plan:Plan;week:string}) {
  const details = session.details!;
  const planned = session.status === 'planned';
  const date = addDays(week,session.day);
  const rest = planned && plan.readiness?.[date]?.preference === 'rest';
  const easy = planned && lightSignal(plan,date);
  const live = planned && details.local ? prescribe(session,plan,week) : undefined;
  const updated = live && live.rationale !== details.rationale;
  const guidance = rest ? 'Rest requested. Skip this session.' : easy ? 'Check-in suggests easy work only.' : updated ? 'Updated from your log' : '';
  const exercises = rest ? [] : easy && !live && session.intensity !== 'low' ? ['Skip the planned intensity. Review your check-in before resuming.'] : (live ?? details).exercises;
  return <>
    {guidance && <small className="adjustment">{guidance}</small>}
    <details className="session-instructions"><summary>Exercise details</summary>
      <p>{details.objective}</p><WorkoutSteps steps={exercises}/>
      {planned && workoutMetric(session,plan,week)==='score' && <GateCue/>}
      {!rest && (!easy || live) && <p>{(live ?? details).rationale}</p>}
      <small>{details.phase} · Week {details.weekNumber} · {details.progression}</small>
      {(updated || easy) && <details><summary>Original plan</summary>{details.exercises.map((e,i)=><p key={i}>{e}</p>)}</details>}
    </details>
  </>;
}

function App({ identity }: { identity: Identity }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayISO()));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [tab, setTab] = useState<Tab>('calendar');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [matchId, setMatchId] = useState('s9');
  const [matchDay, setMatchDay] = useState(3);
  const [matchTime, setMatchTime] = useState('18:00');
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<SessionDraft>({ ...blankDraft });
  const [rulesDraft, setRulesDraft] = useState<Rules | null>(null);
  const [aiPosition,setAiPosition] = useState<Position>('CM');
  const [aiGoal,setAiGoal] = useState('match-fitness');
  const [aiNotes,setAiNotes] = useState('');
  const [aiPreview,setAiPreview] = useState<AiPreview|null>(null);
  const [aiSelected,setAiSelected] = useState<number[]>([]);
  const [programInput,setProgramInput] = useState<ProgramDraft>(() => initialProfile(identity.mode));
  const profileLoaded = useRef(false);
  const pendingProgram = useRef<AbortController | null>(null);
  const [programPreview,setProgramPreview] = useState<ProgramPreview|null>(null);
  const [programSelection,setProgramSelection] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    api<Plan>(`plan?week=${weekStart}`, 'GET', undefined, controller.signal).then(data => {
      if (!controller.signal.aborted) {
        setPlan(data); setRulesDraft(data.rules); setError('');
        if (!profileLoaded.current) {
          profileLoaded.current = true;
          const profile = data.coachingProfile;
          const previous = data.programs?.at(-1);
          if (profile) setProgramInput(old => ({...profile, startWeek: old.startWeek}));
          else if (previous) setProgramInput(old => ({...old, position: previous.position, level: previous.level, goal: previous.goal}));
        }
      }
    }).catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    setAiPreview(null); setAiSelected([]);
    return () => controller.abort();
  }, [weekStart]);
  useEffect(() => {
    if (editing) document.getElementById('session-form')?.scrollIntoView({ block: 'start' });
  }, [editing]);
  useEffect(() => {
    if (preview) document.getElementById('team-preview')?.scrollIntoView({ block: 'start' });
  }, [preview]);

  useEffect(() => {
    setProgramPreview(null); setProgramSelection([]);
    return () => pendingProgram.current?.abort();
  }, [programInput]);
  useEffect(() => { setAiPreview(null); setAiSelected([]); }, [aiPosition, aiGoal, aiNotes]);

  const soloIds = programPreview?.weeks.flatMap(w => w.suggestions.filter(s => s.soloFor && s.session && !s.flagged).map(s => s.id)) ?? [];
  const sessions = preview?.proposed ?? (plan && plan.weekStart === weekStart ? plan.sessions : []);
  const matches = (plan?.weekStart === weekStart && plan ? plan.sessions : []).filter((s) => (s.kind === 'match' || s.kind === 'practice') && s.status === 'planned');
  const selectedMatch = matches.find((s) => s.id === matchId) ?? matches[0];
  const plannedCount = sessions.filter((s) => s.status !== 'canceled').length;
  const trainingMinutes = sessions.filter((s) => s.status !== 'canceled').reduce((sum, s) => sum + s.duration, 0);

  function applyPlan(data: Plan, message: string) {
    setPlan(data);
    setRulesDraft(data.rules);
    setPreview(null);
    setEditing(null);
    setError('');
    setNotice(message);
    setAiPreview(null); setAiSelected([]); setProgramPreview(null); setProgramSelection([]);
  }
  async function withBusy(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await work(); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  function navigateWeek(date: string) {
    const monday = mondayOf(date);
    if (monday === weekStart) return;
    setWeekStart(monday);
    setProgramInput(old => ({ ...old, startWeek: monday }));
    setPreview(null); setEditing(null); setNotice(''); setError(''); setPlan(null);
  }
  function startNew() {
    setDraft({ ...blankDraft, time: plan?.rules.afternoon ?? '13:00' });
    setEditing('new');
    setPreview(null);
    setTab('calendar');
  }
  function startEdit(session: Session) {
    setDraft({ title: session.title, kind: session.kind, day: session.day,
      time: session.time, duration: session.duration, intensity: session.intensity });
    setEditing(session.id);
    setPreview(null);
  }
  function changeKind(kind: Kind) {
    setDraft((old) => ({ ...old, kind,
      time: kind === 'strength' || kind === 'prehab' ? plan?.rules.morning ?? '04:00'
        : kind === 'field' ? plan?.rules.afternoon ?? '13:00' : '20:00',
      intensity: kind === 'prehab' ? 'low' : kind === 'match' ? 'high' : old.intensity,
    }));
  }
  function saveSession() {
    if (!plan || !editing) return;
    void withBusy(async () => {
      if (editing === 'new' && (draft.kind === 'practice' || draft.kind === 'match')) {
        const data = await api<Preview>('preview', 'POST', { baseVersion: plan.version, weekStart, session: draft });
        setPreview(data); setEditing(null);
      } else if (editing === 'new') {
        const data = await api<Plan>('sessions', 'POST', { baseVersion: plan.version, weekStart, session: draft });
        applyPlan(data, 'New training session added and saved to history.');
      } else {
        const { kind: _kind, ...patch } = draft;
        const data = await api<Plan>(`sessions/${editing}`, 'PATCH', { baseVersion: plan.version, weekStart, patch });
        applyPlan(data, 'Training session updated and saved to history.');
      }
    });
  }
  function updateStatus(session: Session, status: 'completed' | 'canceled', result?: SessionResult) {
    if (!plan) return;
    void withBusy(async () => {
      if (session.fixed && status === 'canceled') {
        const data = await api<Preview>('preview', 'POST', { eventId: session.id, baseVersion: plan.version, weekStart, patch: { status: 'canceled' } });
        setPreview(data);
        setTab('calendar');
        setEditing(null);
        setNotice('Review the proposed team event cancellation before saving.');
      } else {
        const data = await api<Plan>(`sessions/${session.id}`, 'PATCH', { baseVersion: plan.version, weekStart, patch: { status, result } });
        applyPlan(data, status === 'completed' ? 'Session marked complete.' : 'Session canceled.');
      }
    });
  }
  function calculate() {
    if (!selectedMatch) return;
    void withBusy(async () => {
      const data = await api<Preview>('preview', 'POST', { eventId: selectedMatch.id, baseVersion: plan?.version, weekStart,
        patch: { day: matchDay, time: matchTime } });
      setPreview(data);
      setEditing(null);
    });
  }
  function confirm() {
    if (!preview) return;
    void withBusy(async () => {
      const data = await api<Plan>('confirm', 'POST', { previewId: preview.previewId, baseVersion: preview.baseVersion, weekStart: preview.weekStart });
      applyPlan(data, 'Revised week confirmed and saved to change history.');
    });
  }
  function generateAi() {
    if (!plan) return;
    void withBusy(async () => {
      const data = await api<AiPreview>('ai/generate', 'POST', { weekStart, position: aiPosition, goal: aiGoal, notes: aiNotes });
      setAiPreview(data);
      setAiSelected(data.suggestions.flatMap((s,i) => s.flagged ? [] : [i]));
    });
  }
  function confirmAi() {
    if (!plan || !aiPreview) return;
    void withBusy(async () => {
      const selected = aiPreview.suggestions.filter((_, i) => aiSelected.includes(i));
      const data = await api<Plan>('ai/confirm', 'POST', { previewId: aiPreview.previewId, baseVersion:aiPreview.baseVersion, selectedIds:selected.map(s => s.session!.id) });
      applyPlan(data, `${selected.length} approved workouts added to your calendar and history.`);
      setAiPreview(null); setAiSelected([]); setTab('calendar');
    });
  }
  function generateProgram() {
    void withBusy(async () => {
      const controller = new AbortController();
      pendingProgram.current = controller;
      try {
        const result = await api<ProgramPreview>('program/generate','POST',programInput,controller.signal);
        if (!controller.signal.aborted) {
          setProgramPreview(result);
          setProgramSelection(result.weeks.flatMap(w => w.suggestions.filter(s=>!s.flagged && !!s.session).map(s=>s.id)));
        }
      } catch (error) { if (!controller.signal.aborted) throw error; }
      finally { if (pendingProgram.current === controller) pendingProgram.current = null; }
    });
  }
  function confirmProgram() {
    if (!programPreview) return;
    void withBusy(async () => {
      const data= await api<Plan>('program/confirm','POST',{
        previewId:programPreview.previewId,baseVersion:programPreview.baseVersion,selectedIds:programSelection,
      });
      setWeekStart(programPreview.input.startWeek);
      applyPlan(data,`Program saved: ${programSelection.length} approved sessions across ${programPreview.input.durationWeeks} weeks.`);
      setProgramPreview(null);setProgramSelection([]);setTab('calendar');
    });
  }
  function toggleProgramSelection(id:string,checked:boolean) {
    setProgramSelection(old => checked ? [...old,id] : old.filter(item=>item!==id));
  }
  function saveRules() {
    if (!plan || !rulesDraft) return;
    void withBusy(async () => {
      const data = await api<Plan>('rules', 'PATCH', { baseVersion: plan.version, weekStart, rules: rulesDraft });
      applyPlan(data, 'Scheduling preferences saved. New previews will use these rules.');
    });
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><BrandMark/><span>ROAD <em>TO</em> PRO<small>ATHLETE PERFORMANCE</small></span></div>
        <div className="side-title">WORKSPACE</div>
        <nav aria-label="Main navigation">
          <button aria-label="Training calendar" className={`nav ${tab === 'calendar' ? 'active' : ''}`} onClick={() => setTab('calendar')}><CalendarDays size={18}/> <span>Training calendar</span></button>
          <button aria-label="Full Road to Pro plan" className={`nav ${tab === 'program' ? 'active' : ''}`} onClick={() => setTab('program')}><Layers3 size={18}/> <span>Full Road to Pro plan</span></button>
          <button aria-label="Single-week AI workouts" className={`nav ${tab === 'ai' ? 'active' : ''}`} onClick={() => setTab('ai')}><Sparkles size={18}/> <span>Single-week AI workouts</span></button>
          <button aria-label="Daily readiness" className={`nav ${tab === 'readiness' ? 'active' : ''}`} onClick={() => setTab('readiness')}><Activity size={18}/> <span>Daily readiness</span></button>
          <button aria-label="Change history" className={`nav ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}><History size={18}/> <span>Change history</span></button>
          <button aria-label="Scheduling rules" className={`nav ${tab === 'rules' ? 'active' : ''}`} onClick={() => setTab('rules')}><Settings2 size={18}/> <span>Scheduling rules</span></button>
        </nav>
        <div className="profile"><div>{identity.name}<small>{identity.mode === 'accounts' ? 'Private athlete account' : identity.mode === 'legacy' ? 'Local V5 workspace' : 'Local demonstration'}</small></div></div>
      </aside>
      <main>
        <header>
          <div className="header-row"><div>
            <h1>{tab === 'calendar' ? 'Training calendar' : tab === 'history' ? 'Change history' : tab === 'ai' ? 'AI workout planner' : tab === 'program' ? 'Full Road to Pro plan' : tab === 'readiness' ? 'Daily readiness' : 'Scheduling rules'}</h1>
            <p className="subtitle">{identity.mode === 'accounts' ? identity.name : identity.mode === 'legacy' ? 'Personal V5 calendar' : 'Local demo calendar'}</p>
          </div>{tab === 'calendar' && <button className="primary" disabled={busy || !plan} onClick={startNew}><Plus size={17}/> Add session</button>}</div>
        </header>
        {error && <div role="alert" className="error"><AlertTriangle size={18}/>{error} <button onClick={() => window.location.reload()}>Reload</button><button aria-label="Dismiss error" onClick={() => setError('')}><X size={15}/></button></div>}
        {notice && <div role="status" className="notice"><Check size={17}/>{notice}<button aria-label="Dismiss notification" onClick={() => setNotice('')}><X size={15}/></button></div>}
        {tab === 'calendar' && <>
          <DashboardHero firstName={identity.firstName} onProgram={() => { setTab('program'); window.scrollTo(0,0); }} onReadiness={() => { setTab('readiness'); window.scrollTo(0,0); }}/>
          <div className="week-toolbar" aria-label="Calendar week navigation">
            <div><strong>{rangeLabel(weekStart)}</strong><small>Actual dates · Monday–Sunday · {sessions.length ? 'Scheduled week' : 'No sessions yet'}</small></div>
            <div className="week-nav">
              <button type="button" className="secondary" disabled={busy} onClick={() => navigateWeek(addDays(weekStart, -7))} aria-label="Previous week"><ChevronLeft size={18}/> Previous</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => navigateWeek(todayISO())} >Today</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => navigateWeek(addDays(weekStart, 7))}>Next <ChevronRight size={18}/></button>
              {identity.mode !== 'accounts' && weekStart !== DEMO_WEEK && <button type="button" className="secondary" disabled={busy} onClick={() => navigateWeek(DEMO_WEEK)}>Demo week</button>}
              <label className="week-jump">Jump to date<input aria-label="Jump to date" disabled={busy} type="date" value={weekStart} onChange={(e) => { if (e.target.value) navigateWeek(e.target.value); }}/></label>
            </div>
          </div>
          <div className="metrics">
            <div className="metric"><CalendarDays className="rtp-metric-icon" size={23} aria-hidden="true"/><span>WEEKLY SESSIONS</span><strong>{plannedCount}</strong><small>Including team events</small></div>
            <div className="metric"><Activity className="rtp-metric-icon" size={23} aria-hidden="true"/><span>TRAINING VOLUME</span><strong>{Math.round(trainingMinutes / 60 * 10) / 10}<small className="unit">h</small></strong><small>Scheduled across 7 days</small></div>
            <div className="metric"><ClipboardCheck className="rtp-metric-icon" size={23} aria-hidden="true"/><span>COMPLETED</span><strong>{sessions.filter(s => s.status === 'completed').length}</strong><small>of {plannedCount} scheduled sessions</small><progress className="rtp-progress" aria-label="Weekly completion progress" max={Math.max(1,plannedCount)} value={sessions.filter(s => s.status === 'completed').length}/></div>
          </div>

          {plan && !preview && <PerformancePanel plan={plan} week={weekStart}/>}
          <section className="panel">
            <div className="panel-heading"><div><h2>Weekly overview</h2><p>{rangeLabel(weekStart)} · Monday through Sunday</p></div><span className="pill">● {preview ? 'PROPOSED PLAN' : 'CURRENT PLAN'}</span></div>
            <div className="week" aria-label="Weekly training calendar">
              {weekdays.map((name, dayIndex) => <div className={`day ${addDays(weekStart, dayIndex) === todayISO() ? 'highlight' : ''}`} key={name}>
                <div className="day-head"><b>{shortDays[dayIndex]}</b><span>{addDays(weekStart, dayIndex).slice(-2)}</span></div>
                <div className="events">{sessions.filter((s) => s.day === dayIndex && s.status !== 'canceled').sort(byScheduledTime).map((s) =>
                  <div className={`event ${s.kind} ${s.status === 'completed' ? 'completed' : ''}`} key={s.id}>
                    <div className="event-time">{niceTime(s.time)} {s.status === 'completed' && '✓'}</div>
                    <b>{s.title}</b><small>{s.duration} min · {s.intensity} load</small>
                    {s.details && plan && <WorkoutGuide session={s} plan={plan} week={weekStart}/>}
                    {!preview && s.status === 'planned' && <div className="event-actions">
                      {!s.fixed && <button title="Edit session" onClick={() => startEdit(s)}><Pencil size={12}/> Edit</button>}
                      <button title={s.fixed ? 'Preview team cancellation' : 'Cancel session'} onClick={() => updateStatus(s, 'canceled')}><Trash2 size={12}/> Cancel</button>
                    </div>}
                    {!preview && s.status === 'planned' && <SessionCompletion metrics={workoutMetrics(s,plan ?? undefined,weekStart)} busy={busy} onComplete={result => updateStatus(s, 'completed', result)}/>}
                    {s.status === 'completed' && s.result && <small>Logged {s.result.minutes} min · Effort {s.result.rpe}/10{s.result.skillScore!==undefined && ' · '+s.result.skillScore+'/20 clean passes'}{s.result.loadLb!==undefined && ' · '+s.result.loadLb+' lb'}{s.result.intervalMeters!==undefined && ' · '+s.result.intervalMeters+' m in first block'}{s.result.jumpCm!==undefined && ' · Broad jump '+s.result.jumpCm+' cm'}{s.result.sprintSeconds!==undefined && ' · 10 m: '+s.result.sprintSeconds+' s'}</small>}
                  </div>)}</div>
              </div>)}
            </div>
            <div className="legend"><span>● Match</span><span>● Team practice</span><span>● Strength</span><span>● Field work</span><span>● Prehab</span></div>
          </section>

          {editing && <section className="panel" id="session-form">
            <div className="panel-heading"><div><h2>{editing === 'new' ? 'Add training session' : 'Edit individual training'}</h2><p>Team schedule changes require a reviewable preview.</p></div><button className="icon-button" aria-label="Close editor" onClick={() => setEditing(null)}><X size={19}/></button></div>
            <div className="form-grid">
              <label className="field-label wide">Session name<input maxLength={80} placeholder="e.g. Finishing and scanning" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })}/></label>
              <label className="field-label">Type<select disabled={editing !== 'new'} value={draft.kind} onChange={(e) => changeKind(e.target.value as Kind)}>
                <option value="field">Individual field work</option><option value="strength">Strength</option><option value="prehab">Prehab / mobility</option><option value="practice">Team practice</option><option value="match">Match</option>
              </select></label>
              <label className="field-label">Day<select value={draft.day} onChange={(e) => setDraft({ ...draft, day: Number(e.target.value) })}>{weekdays.map((name, i) => <option value={i} key={name}>{name}</option>)}</select></label>
              <label className="field-label">Start time<input type="time" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })}/></label>
              <label className="field-label">Duration (minutes)<input type="number" min={10} max={240} step={5} value={draft.duration} onChange={(e) => setDraft({ ...draft, duration: Number(e.target.value) })}/></label>
              <label className="field-label">Training load<select value={draft.intensity} onChange={(e) => setDraft({ ...draft, intensity: e.target.value as Intensity })}><option value="low">Low / recovery</option><option value="moderate">Moderate</option><option value="high">High</option></select></label>
            </div>
            <div className="actions"><button className="secondary" onClick={() => setEditing(null)}>Discard</button><button className="primary" disabled={busy} onClick={saveSession}><Check size={16}/> {editing === 'new' && (draft.kind === 'match' || draft.kind === 'practice') ? 'Preview team event' : 'Save session'}</button></div>
          </section>}

          {matches.length > 0 && <section className="panel change-panel">
            <div className="panel-heading"><div><h2>Reschedule a team event</h2><p>Move a match or practice and review the affected workouts.</p></div><RefreshCw size={20}/></div>
            <div className="change-grid">
              <label className="field-label">Team event<select value={selectedMatch?.id ?? ''} onChange={(e) => { setMatchId(e.target.value); setPreview(null); }}>
                {matches.map((m) => <option key={m.id} value={m.id}>{m.title} · {shortDays[m.day]}</option>)}
              </select></label>
              <label className="field-label">MOVE TO DAY<select value={matchDay} onChange={(e) => { setMatchDay(Number(e.target.value)); setPreview(null); }}>{weekdays.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>
              <label className="field-label">New start time<input type="time" value={matchTime} onChange={(e) => { setMatchTime(e.target.value); setPreview(null); }}/></label>
              <button className="primary" disabled={busy || !selectedMatch} onClick={calculate}>Preview changes <ArrowRight size={16}/></button>
            </div>
          </section>}

          {preview && <section id="team-preview" className="panel preview" aria-live="polite">
            <div className="panel-heading"><div><h2>Review proposed changes</h2><p>Nothing is saved until you confirm.</p></div><span className="pill">{preview.changes.length} change{preview.changes.length === 1 ? '' : 's'}</span></div>
            {preview.changes.map((change) => <div className="change" key={`${change.weekStart ?? weekStart}-${change.id}`}>
              <div><b>{change.before?.title ?? change.after?.title}</b><p>{change.weekStart ? `Week of ${dateLabel(change.weekStart)} · ` : ''}{change.reason}</p></div>
              <div className="move">{change.before ? `${shortDays[change.before.day]} ${niceTime(change.before.time)}` : 'New'} <ArrowRight size={14}/> {change.after ? change.after.status === 'canceled' ? 'Canceled' : `${shortDays[change.after.day]} ${niceTime(change.after.time)}` : 'Needs review'}</div>
            </div>)}
            {preview.warnings.map((warning) => <div className="error" key={warning}><AlertTriangle size={16}/>{warning}</div>)}
            <div className="actions"><button className="secondary" onClick={() => setPreview(null)}>Discard</button><button className="primary" disabled={busy || preview.warnings.length > 0} onClick={confirm}><ShieldCheck size={17}/> Confirm and save</button></div>
          </section>}
        </>}

        {tab === 'program' && <>
          <section className="panel program-hero">
            <div className="program-hero-top"><div className="hero-emblem"><Target size={26}/></div><span className="pill">4–12 WEEKS</span></div>
            <h2>Position-specific training program</h2>
            <p>{identity.aiConfigured ? 'Enter your goal and availability. The AI coach uses your training history and check-ins to recommend workouts, rest days and double sessions. Review its reasoning before saving.' : 'The V8 rules-based coach uses your position, equipment, availability and training log. Review each week before adding it to your calendar.'}</p>

          </section>
          <section className="panel program-config">
            <div className="panel-heading"><div><h2><Dumbbell size={20}/> Training profile</h2><p>Approving a program also saves these training preferences for your next plan.</p></div></div>
            <div className="form-grid">
              <label className="field-label">Playing position<select value={programInput.position} onChange={e=>setProgramInput({...programInput,position:e.target.value as Position})}>
                <option value="" disabled>Choose your position</option>
                {Object.entries(positionLabels).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label>
              <label className="field-label">Playing level<select value={programInput.level} onChange={e=>setProgramInput({...programInput,level:e.target.value as ProgramInput['level']})}>
                <option value="" disabled>Choose your level</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced / Former college</option><option value="semi-pro">Semi-professional</option><option value="professional">Professional</option></select></label>
              <label className="field-label">Program length<select value={programInput.durationWeeks} onChange={e=>setProgramInput({...programInput,durationWeeks:Number(e.target.value) as 4|8|12})}>
                <option value={4}>4 weeks</option><option value={8}>8 weeks</option><option value={12}>12 weeks</option></select></label>
              <label className="field-label">Primary objective<select value={programInput.goal} onChange={e=>setProgramInput({...programInput,goal:e.target.value as ProgramInput['goal']})}>
                <option value="" disabled>Choose your objective</option><option value="pro-trials">Prepare for professional trials</option><option value="match-fitness">90-minute match fitness</option><option value="speed">Speed and explosiveness</option><option value="strength">Strength and power</option><option value="recovery">Recovery and consistent training</option></select></label>
              <label className="field-label">First Monday<input type="date" value={programInput.startWeek} onChange={e=>{if(e.target.value)setProgramInput({...programInput,startWeek:mondayOf(e.target.value)})}}/></label>
              <label className="field-label">Typical match day<select value={programInput.matchDay===null?'none':String(programInput.matchDay)} onChange={e=>{
                const v=e.target.value==='none'?null:Number(e.target.value);
                setProgramInput({...programInput,matchDay:v,practiceDays:programInput.practiceDays.filter(d=>d!==v)});
              }}><option value="none">No regular match day</option>{weekdays.map((d,i)=><option key={i} value={i}>{d}</option>)}</select></label>
              <label className="field-label">Typical practice time<input type="time" value={programInput.practiceTime} onChange={e=>setProgramInput({...programInput,practiceTime:e.target.value})}/></label>
              <label className="field-label">Typical match kickoff<input type="time" value={programInput.matchTime} onChange={e=>setProgramInput({...programInput,matchTime:e.target.value})}/></label>
              <label className="field-label">Training focus<select value={programInput.trainingFocus ?? 'soccer'} onChange={e => setProgramInput({...programInput, trainingFocus: e.target.value as ProgramInput['trainingFocus']})}>
                <option value="soccer">Physical and soccer skills</option><option value="physical">Physical preparation only</option></select></label>
              <label className="field-label">Usual training days per week<select value={programInput.usualTrainingDays ?? ''} onChange={e => setProgramInput({...programInput, usualTrainingDays: e.target.value === '' ? undefined : Number(e.target.value)})}>
                <option value="">Unknown or unreported</option>{Array.from({length:8}, (_, n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <label className="field-label wide">Recent high-speed and jumping exposure<select value={programInput.fastExposure ? 'yes' : 'no'} onChange={e=>setProgramInput({...programInput,fastExposure:e.target.value==='yes'})}>
                <option value="no">No / unsure — build up gradually</option><option value="yes">Yes — regularly trained fast running and jumping recently</option></select><small>Choose yes only if these movements are already familiar and tolerated. This is not medical clearance.</small></label>
              <label className="field-label wide">Available equipment<textarea maxLength={260} rows={2} value={programInput.equipment} onChange={e=>setProgramInput({...programInput,equipment:e.target.value})}/></label>
              <label className="field-label wide">Training notes (optional)<textarea aria-describedby="program-notes-help" maxLength={500} rows={2} placeholder="For example, a trial date or recent training volume." value={programInput.notes} onChange={e=>setProgramInput({...programInput,notes:e.target.value})}/><small id="program-notes-help">The planner cannot reliably enforce exercise restrictions from notes. Review each exercise before approving. Leave medical details out. Stop training for new pain, swelling or instability and seek qualified advice.</small></label>
            </div>
            <label className="field-label">Individual training window<select value={programInput.morningOnly ? 'morning':'two-slots'} onChange={e=>setProgramInput({...programInput,morningOnly:e.target.value==='morning',doubleDays:e.target.value==='morning'?[]:undefined})}>
              <option value="two-slots">Physical and field slots</option><option value="morning">Morning only · single sessions</option></select></label>
            {plan && <div className="program-availability"><span>Training slots · {niceTime(plan.rules.morning)} {programInput.morningOnly?'all individual training':'physical'}{!programInput.morningOnly && ' · '+niceTime(plan.rules.afternoon)+' field'}</span>
              <button className="secondary" onClick={() => setTab('rules')}>Edit availability</button></div>}
            <label className="field-label">Double sessions<select disabled={programInput.morningOnly} value={programInput.doubleDays === undefined ? 'auto' : 'pick'} onChange={e => setProgramInput({...programInput, doubleDays: e.target.value === 'auto' ? undefined : []})}>
              <option value="auto">{identity.aiConfigured ? 'Let AI plan my week' : 'Automatic · rules-based coach'}</option><option value="pick">Pick my double days</option>
            </select></label>
            {programInput.doubleDays && !programInput.morningOnly && <div className="practice-selector"><b>Preferred double days</b><div>{weekdays.map((name, day) => <label key={day}><input type="checkbox" aria-label={name + ' double day'} checked={programInput.doubleDays!.includes(day)} onChange={e => {
              const selected = programInput.doubleDays ?? [];
              setProgramInput({...programInput, doubleDays: e.target.checked ? [...selected, day].sort() : selected.filter(d => d !== day)});
            }}/>{shortDays[day]}</label>)}</div><p className="fineprint">Choose days for morning physical work and afternoon field work. Leave all clear for single sessions. Saved events count toward each day.</p></div>}
            <div className="practice-selector"><b>Recurring team practice days</b><div>
              {weekdays.map((d,i)=><label key={i}><input type="checkbox" disabled={programInput.matchDay===i} checked={programInput.practiceDays.includes(i)} onChange={e=>setProgramInput({...programInput,practiceDays:e.target.checked?[...programInput.practiceDays,i].sort():programInput.practiceDays.filter(j=>j!==i)})}/>{shortDays[i]}</label>)}
            </div></div>
            <p className="fineprint">Saved fixtures count toward each week. The coach can use solo sessions when practices or matches are missing.</p>
            <label className="program-toggle"><input type="checkbox" checked={programInput.addTeamEvents} onChange={e=>setProgramInput({...programInput,addTeamEvents:e.target.checked})}/>
              <span><b>Offer provisional team events for approval</b><small>Regular commitments guide placement even when this is off. Saved matches and practices take priority over assumptions of the same type.</small></span></label>
            <div className="actions"><button className="secondary" onClick={()=>setProgramInput({...initialProfile(identity.mode),startWeek:weekStart})}>Restore defaults</button>
              <button className="primary" disabled={busy || !plan || !programInput.position || !programInput.level || !programInput.goal} onClick={generateProgram}><Sparkles size={18}/>{busy?'Building program…':`Generate ${programInput.durationWeeks}-week program`}</button></div>
            <p className="fineprint">{identity.aiConfigured ? 'Generating sends your entered profile and notes, schedule, recent logged training and dated check-ins to OpenAI. In automatic mode the AI chooses rest, single and double days for each week.' : 'Free rules-based coaching. Enter equipment by name, such as dumbbells, bench, bands or full gym. Notes are for your own reference. Log minutes and effort to adapt future sessions.'}</p>
          </section>
          {!!plan?.programs?.length && <section className="panel">
            <div className="panel-heading"><div><h2>Saved full programs</h2><p>Select a program to open its first week.</p></div><History size={19}/></div>
            {plan.programs.slice().reverse().map(record=><div className="saved-program" key={record.id}>
              <div><strong>{record.title}</strong><small>{record.position} · {record.durationWeeks} weeks · {record.approved} sessions · {record.source==='demo'?(record.coachNotes?.length?'rules-based coach':'offline template'):'AI'} · Starts {dateLabel(record.startWeek)}</small></div>
              {record.coachNotes?.length ? <details className="saved-reasons"><summary>{record.source==='demo'?'Why the coach recommended these weeks':'Why the AI recommended these weeks'}</summary>{record.coachNotes.map(n => <p key={n.weekStart}><strong>{dateLabel(n.weekStart)}</strong> · {n.rationale}</p>)}</details> : null}
              <button className="secondary" onClick={()=>{setWeekStart(record.startWeek);setTab('calendar');setProgramPreview(null);setPreview(null)}}>View calendar <ArrowRight size={15}/></button>
            </div>)}
          </section>}
          {programPreview && <section className="panel program-results" aria-live="polite">
            <div className="panel-heading"><div><h2><ClipboardCheck size={20}/> {programPreview.title}</h2><p>{programPreview.summary}</p></div>
              <span className="pill">{programPreview.source==='demo'?'RULES-BASED COACH':programPreview.weeks.some(w => w.coach)?'AI COACH':'AI WORKOUTS · MANUAL DAYS'}</span></div>
            <div className="program-stats">
              <div><b>{programPreview.input.durationWeeks}</b><small>weeks</small></div>
              <div><b>{programPreview.weeks.reduce((n,w)=>n+w.suggestions.length,0)}</b><small>proposals</small></div>
              <div><b>{programPreview.weeks.flatMap(w=>w.suggestions).filter(s=>s.flagged).length}</b><small>flagged</small></div>
              <div><b>{programSelection.length}</b><small>approved for saving</small></div>
            </div>
            {programPreview.warnings.map((warning,i)=><div className="program-alert" key={i}><AlertTriangle size={17}/>{warning}</div>)}
            <div className="program-select-actions"><button className="secondary" onClick={()=>setProgramSelection(programPreview.weeks.flatMap(w=>w.suggestions.filter(s=>!s.flagged&&s.session).map(s=>s.id)))}>Select all valid</button>
              {soloIds.length > 0 && <button className="secondary" onClick={() => setProgramSelection(soloIds)}>Select solo additions only</button>}
              <button className="secondary" onClick={()=>setProgramSelection([])}>Deselect all</button></div>
            <ProgramVolume preview={programPreview} selection={programSelection}/>
            <div className="program-weeks">
              {programPreview.weeks.map(w=><details key={w.number} id={'program-week-'+w.number} className="program-week"  open={w.number===1?true:undefined}>
                <summary><div><b>Week {w.number} · {dateLabel(w.weekStart)}</b><small>{w.phase} · {w.focus}</small></div><span>{w.suggestions.filter(s=>!s.flagged).length} available · {w.suggestions.filter(s=>s.flagged).length} flagged</span></summary>
                <div className="program-progression">{w.progression}</div>
                {w.coach && <section className="coach-week" aria-label={(programPreview.source==='demo'?'Coach':'AI') + ' recommendation for week ' + w.number}>
                  <h3>Why this week</h3><p>{w.coach.rationale}</p>
                  <ul className="coach-days" aria-label="Week with selected workouts">{w.coach.committedPerDay.map((committed, day) => {
                    const count = committed + w.suggestions.filter(s => s.type === 'workout' && s.session?.day === day && programSelection.includes(s.id)).length;
                    return <li key={day}><b>{shortDays[day]}</b><span>{count ? count + (count === 1 ? ' session' : ' sessions') : 'Open'}</span></li>;
                  })}</ul>
                  <small>Includes saved sessions, assumed team events and checked workouts.</small>
                </section>}
                {w.soloNotes?.map(note => <p className="fineprint" key={note}>{note}</p>)}
                {w.warnings.map((warning,i)=><div className="program-alert" key={i}><AlertTriangle size={15}/>{warning}</div>)}
                {[...w.suggestions].sort((a, b) => byScheduledTime(a.session, b.session)).map(item=><article key={item.id} className={`program-workout ${item.flagged?'ai-flagged':''}`}>
                  <div className="program-workout-head"><label><input type="checkbox" disabled={item.flagged||!item.session} checked={programSelection.includes(item.id)} onChange={e=>toggleProgramSelection(item.id,e.target.checked)}/>
                    <strong>{item.session?.title??item.template?.title??'Unplaced workout'}</strong></label>
                    <span>{item.session ? `${shortDays[item.session.day]} ${niceTime(item.session.time)} · ${item.session.duration} min · ${item.session.intensity} intensity`:'Needs review'}</span></div>
                  <p>{item.explanation}</p>
                  {item.session?.details && <details className="program-exercises"><summary>View exercises, sets and rest</summary><p><b>Objective:</b> {item.session.details.objective}</p><WorkoutSteps steps={item.session.details.exercises}/><p><b>Why:</b> {item.session.details.rationale}</p>{workoutMetric(item.session)==='score' && <GateCue/>}</details>}
                </article>)}
              </details>)}
            </div>
            <div className="actions"><button className="secondary" onClick={()=>{setProgramPreview(null);setProgramSelection([])}}>Discard preview</button>
              <button className="primary" disabled={busy||programSelection.length===0} onClick={confirmProgram}><ShieldCheck size={17}/> Approve and save {programSelection.length} sessions</button></div>
            <p className="fineprint">Your selected sessions are saved together. If your calendar changes first, generate a new preview.</p>
          </section>}
        </>}

        {tab === 'ai' && <>
          <section className="panel ai-panel">
            <div className="panel-heading"><div><h2><Sparkles size={20}/> AI Training Planner</h2><p>Generate individualized sessions for {rangeLabel(weekStart)}. Review before anything is saved.</p></div><span className="pill">PLAYER CONTROLLED</span></div>
            <p className="ai-help">Your existing matches, team practices and completed sessions stay untouched. The scheduling engine checks each AI workout against your saved morning and afternoon slots, workload limits and match buffers.</p>
            <div className="form-grid">
              <label className="field-label">Playing position<select value={aiPosition} onChange={e=>setAiPosition(e.target.value as Position)}>{Object.entries(positionLabels).map(([code,label]) => <option key={code} value={code}>{label}</option>)}</select></label>
              <label className="field-label">Training priority<select value={aiGoal} onChange={e=>setAiGoal(e.target.value)}><option value="match-fitness">Match fitness & technical sharpness</option><option value="speed">Speed & explosiveness</option><option value="strength">Strength & power</option><option value="recovery">Recovery & readiness</option></select></label>
              <label className="field-label wide">Training notes (optional)<textarea aria-describedby="single-notes-help" maxLength={400} rows={3} placeholder="Available equipment, minutes, recovery feedback, or other preferences" value={aiNotes} onChange={e=>setAiNotes(e.target.value)}/><small id="single-notes-help">{identity.aiConfigured ? 'Generating sends these notes and training context to OpenAI.' : 'This planner uses built-in workout examples.'} Review each exercise against your restrictions. Leave medical details out. Stop training for new pain, swelling or instability and seek qualified advice.</small></label>
            </div>
            <div className="actions"><button className="primary" disabled={busy||!plan} onClick={generateAi}><Sparkles size={16}/>{busy ? 'Generating…' : 'Generate training suggestions'}</button></div>
            <p className="fineprint">With an API key the model receives your selected role, goal, notes, this week’s schedule and the prior two weeks’ recorded load totals. Offline examples use the selected role and goal.</p>
          </section>
          {aiPreview && <section className="panel ai-results" aria-live="polite">
            <div className="panel-heading"><div><h2>Review proposed workouts</h2><p>{aiPreview.summary}</p></div><span className="pill">{aiPreview.source === 'demo' ? 'OFFLINE EXAMPLES — NOT AI' : 'AI SUGGESTIONS'}</span></div>
            {aiPreview.suggestions.map((suggestion, i) => ({ suggestion, i })).sort((a, b) => byScheduledTime(a.suggestion.session, b.suggestion.session)).map(({ suggestion, i }) => <article className={`ai-workout ${suggestion.flagged?'ai-flagged':''}`} key={`${suggestion.idea.title}-${i}`}>
              <div className="ai-workout-top"><label><input type="checkbox" disabled={suggestion.flagged} checked={aiSelected.includes(i)} onChange={e=>setAiSelected(old=>e.target.checked?[...old,i]:old.filter(n=>n!==i))}/> <strong>{suggestion.idea.title}</strong></label><span>{suggestion.idea.duration} min · {suggestion.idea.intensity}</span></div>
              <p><b>{suggestion.session ? `${shortDays[suggestion.session.day]} ${niceTime(suggestion.session.time)}` : 'Needs manual review'}</b> · {suggestion.reason}</p>
              <p>{suggestion.idea.objective}</p><ul>{suggestion.idea.exercises.map((exercise,j)=><li key={j}>{exercise}</li>)}</ul><p className="ai-rationale">Why: {suggestion.idea.rationale}</p>
            </article>)}
            <div className="actions"><button className="secondary" onClick={()=>setAiPreview(null)}>Discard proposal</button><button className="primary" disabled={busy||aiSelected.length===0} onClick={confirmAi}><ShieldCheck size={16}/> Save {aiSelected.length} selected workout{aiSelected.length===1?'':'s'}</button></div>
          </section>}
        </>}

        {tab === 'readiness' && plan && <CheckIn key={weekStart} plan={plan} week={weekStart} today={todayISO()} busy={busy}
          save={(date, entry) => void withBusy(async () => {
            const data = await api<Plan>(`readiness/${date}`, 'PUT', { baseVersion: plan.version, entry });
            applyPlan(data, 'Daily check-in saved.');
          })}/>}
        {tab === 'history' && <section className="panel">
          <div className="panel-heading"><div><h2>Plan audit trail</h2><p>Confirmed team changes, workouts and preferences across versions.</p></div><History size={20}/></div>
          {!plan?.history.length ? <div className="empty">No changes saved yet. Reschedule a team event or add a workout.</div>
            : plan.history.slice().reverse().map((entry, i) => <div className="history" key={`${entry.at}-${i}`}>
              <b>{entry.note}</b><small>{entry.weekStart ? `Week ${rangeLabel(entry.weekStart)} · ` : ''}{new Date(entry.at).toLocaleString()}</small>
              {entry.changes.map((change) => <p key={`${change.weekStart ?? weekStart}-${change.id}`}>{change.before?.title ?? change.after?.title}: {change.before ? `${shortDays[change.before.day]} ${niceTime(change.before.time)}` : 'Added'} → {change.after ? change.after.status === 'canceled' ? 'Canceled' : `${shortDays[change.after.day]} ${niceTime(change.after.time)}` : 'Needs review'}<small>{change.reason}</small></p>)}
            </div>)}
        </section>}

        {tab === 'rules' && rulesDraft && <section className="panel">
          <div className="panel-heading"><div><h2>Scheduling preferences</h2><p>The engine uses these preferences when moving affected workouts.</p></div><Settings2 size={20}/></div>
          <div className="form-grid">
            <label className="field-label">Morning strength / prehab<input type="time" value={rulesDraft.morning} onChange={(e) => setRulesDraft({ ...rulesDraft, morning: e.target.value })}/></label>
            <label className="field-label">Afternoon field work<input type="time" value={rulesDraft.afternoon} onChange={(e) => setRulesDraft({ ...rulesDraft, afternoon: e.target.value })}/></label>
            <label className="field-label">High-load match buffer (days)<input type="number" min={0} max={3} value={rulesDraft.matchBufferDays} onChange={(e) => setRulesDraft({ ...rulesDraft, matchBufferDays: Number(e.target.value) })}/></label>
            <label className="field-label">Maximum scheduled minutes per day<input type="number" min={30} max={480} value={rulesDraft.maxDailyMinutes} onChange={(e) => setRulesDraft({ ...rulesDraft, maxDailyMinutes: Number(e.target.value) })}/></label>
          </div>
          <label className="program-toggle"><input type="checkbox" checked={!!rulesDraft.unavailable} onChange={e => setRulesDraft({...rulesDraft,
            unavailable: e.target.checked ? {days:[0,1,2,3,4], start:'09:00', end:'17:00'} : null})}/><span><b>Recurring unavailable hours</b><small>Block a work or school shift for individual training.</small></span></label>
          {rulesDraft.unavailable && <div className="availability-window">
            <div className="form-grid">{(['start','end'] as const).map(edge => <label className="field-label" key={edge}>{edge === 'start' ? 'Unavailable from' : 'Available again'}<input type="time" value={rulesDraft.unavailable![edge]}
              onChange={e => setRulesDraft({...rulesDraft, unavailable:{...rulesDraft.unavailable!, [edge]:e.target.value}})}/></label>)}</div>
            <div className="practice-selector"><b>Unavailable on</b><div>{weekdays.map((name, day) => <label key={day}><input type="checkbox" aria-label={name + ' unavailable hours'} checked={rulesDraft.unavailable!.days.includes(day)} onChange={e => {
              const block = rulesDraft.unavailable!;
              setRulesDraft({...rulesDraft, unavailable:{...block, days:e.target.checked ? [...block.days, day].sort() : block.days.filter(d=>d!==day)}});
            }}/>{shortDays[day]}</label>)}</div></div></div>}
          <div className="rule-weekdays"><b>Blocked weekdays for individual workouts</b><div>{weekdays.map((name, i) => <label key={name}><input type="checkbox" checked={rulesDraft.blockedDays.includes(i)} onChange={(e) => setRulesDraft({ ...rulesDraft, blockedDays: e.target.checked ? [...rulesDraft.blockedDays, i].sort() : rulesDraft.blockedDays.filter((d) => d !== i) })}/>{shortDays[i]}</label>)}</div></div>
          <p className="fineprint">High-load strength/field sessions are kept away from matches. Low-load activation and prehab may stay nearby. Updating rules affects new previews; it does not silently rewrite an existing week.</p>
          <div className="actions"><button className="secondary" onClick={() => setRulesDraft(plan?.rules ?? null)}>Reset form</button><button className="primary" disabled={busy} onClick={saveRules}><ShieldCheck size={16}/> Save preferences</button></div>
        </section>}

        {tab === 'calendar' && plan && plan.weekStart === weekStart && !preview && <WeekSnapshot plan={plan} week={weekStart} today={todayISO()} onReadiness={() => {setTab('readiness'); window.scrollTo(0,0);}}/>}
        {tab === 'calendar' && <TrainingFocus onProgram={() => {setTab('program'); window.scrollTo(0,0);}} onWorkouts={() => {setTab('ai'); window.scrollTo(0,0);}}/>}
        {identity.accountSettings}
        <Privacy mode={identity.mode} supportEmail={identity.supportEmail} aiConfigured={identity.aiConfigured} loadPlan={identity.mode === 'accounts' ? () => api<Plan>('plan') : undefined}/>
        <footer><Activity size={15}/> Calendar v{plan?.version ?? '–'} · Preferred slots: {niceTime(plan?.rules.morning ?? '04:00')} strength / prehab · {niceTime(plan?.rules.afternoon ?? '13:00')} field training <Clock size={14}/>{identity.signOut && <button className="secondary" onClick={() => void withBusy(identity.signOut!)}>Sign out</button>}</footer>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<AccountGate>{identity => <App identity={identity} />}</AccountGate>);
