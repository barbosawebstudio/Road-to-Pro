import { recentPerformance } from '../../shared/performance';
import { randomUUID } from 'node:crypto';
import { nearestDays, validIndividualSlot } from '../../shared/scheduler';
import { calendarWeeks, neighborSessions } from '../../shared/dated-schedule';
import { DEMO_WEEK } from '../../shared/calendar';
import { readinessAllows } from '../../shared/readiness';
import { positions, positionSkills, type Position } from '../../shared/positions';
import type { Intensity, Plan, Session } from '../../shared/types';

export type AiRequest = { position: Position; goal: 'match-fitness' | 'speed' | 'strength' | 'recovery'; notes: string };
export type WorkoutIdea = { title: string; kind: 'field' | 'strength' | 'prehab'; preferredDay: number; duration: number; intensity: Intensity; objective: string; exercises: string[]; rationale: string };
export type WorkoutSuggestion = { idea: WorkoutIdea; session: Session | null; reason: string; flagged: boolean };
export type AiPreview = { previewId: string; baseVersion: number; weekStart: string; source: 'ai' | 'demo'; summary: string; suggestions: WorkoutSuggestion[] };

const namePattern = /^[\s\S]{2,80}$/;
export function validateIdea(raw: unknown): WorkoutIdea {
  const w = raw as WorkoutIdea;
  if (!w || typeof w !== 'object' || typeof w.title !== 'string' || !namePattern.test(w.title.trim()) || !['field','strength','prehab'].includes(w.kind) ||
    !Number.isInteger(w.preferredDay) || w.preferredDay < 0 || w.preferredDay > 6 ||
    !Number.isInteger(w.duration) || w.duration < 15 || w.duration > 120 ||
    !['low','moderate','high'].includes(w.intensity) || typeof w.objective !== 'string' || w.objective.trim().length < 5 || w.objective.length > 220 ||
    !Array.isArray(w.exercises) || w.exercises.length < 2 || w.exercises.length > 8 || !w.exercises.every((e) => typeof e === 'string' && e.length > 3 && e.length <= 160) ||
    typeof w.rationale !== 'string' || w.rationale.trim().length < 8 || w.rationale.length > 300) throw new Error('AI returned an invalid workout; generate again');
  return { title: w.title.trim(), kind: w.kind, preferredDay: w.preferredDay, duration: w.duration, intensity: w.intensity, objective: w.objective, exercises: [...w.exercises], rationale: w.rationale };
}

export function previewIdeas(plan: Plan, ideas: WorkoutIdea[], source: 'ai'|'demo', summary: string): AiPreview {
  const placed = [...plan.sessions];
  const week = plan.weekStart ?? DEMO_WEEK;
  const neighbors = neighborSessions(calendarWeeks(plan), week);
  const previewId = randomUUID();
  const suggestions = ideas.slice(0,5).map((raw) => {
    const idea = validateIdea(raw);
    const time = idea.kind === 'field' ? plan.rules.afternoon : plan.rules.morning;
    const trial: Session = { id: randomUUID(), title: idea.title, kind: idea.kind, day: idea.preferredDay, time, duration: idea.duration, intensity: idea.intensity, status: 'planned', fixed: false };
    // Test preferred day first, then nearest day; never displace existing sessions.
    trial.details = { objective: idea.objective, rationale: idea.rationale, exercises: [...idea.exercises],
      phase: 'Individual workout', weekNumber: 1, progression: 'Review after completing the session.', programId: previewId };
    const chosen = nearestDays(idea.preferredDay).map(day => ({ ...trial, day }))
      .find(s => validIndividualSlot(s, placed, plan.rules, neighbors) && readinessAllows(plan, week, s));
    if (chosen) placed.push(chosen);
    return { idea, session: chosen ?? null, flagged: !chosen, reason: !chosen ? 'No valid slot under current workload, recovery and blocked-day rules. Needs manual review.' : chosen.day === idea.preferredDay ? `Fits preferred ${time} slot; existing events preserved.` : `Preferred day unavailable; moved to day ${chosen.day+1} at ${time} without affecting existing events.` };
  });
  return { previewId, baseVersion: plan.version, weekStart: week, source, summary, suggestions };
}

export function validateAiRequest(raw: unknown): AiRequest {
  const a = raw as AiRequest;
  if (!a || !positions.includes(a.position) || !['match-fitness','speed','strength','recovery'].includes(a.goal) || typeof a.notes !== 'string' || a.notes.length > 400) throw new Error('Select a position and goal; notes must be under 400 characters');
  return { position: a.position, goal: a.goal, notes: a.notes };
}

function demoIdeas(input: AiRequest): WorkoutIdea[] {
  const role = positionSkills[input.position];
  const recovery = input.goal === 'recovery';
  const priority = {
    speed: { title: 'Acceleration and first touch', objective: role.speed, dose: '4 × 12 m progressive accelerations, walk back and take 90 s between reps' },
    strength: { title: 'Hold-up play and first touch', objective: role.technical, dose: '4 × 4 min receive, protect and release to a target, 2 min easy between sets' },
    'match-fitness': { title: 'Match-tempo field intervals', objective: role.tactical, dose: '4 × 4 min ball-carry and passing patterns with 2 min easy movement between efforts' },
    recovery: { title: 'Easy distribution and touch', objective: role.technical, dose: '3 × 4 min relaxed touches and two-foot passing, 2 min walk between sets' },
  }[input.goal];
  return [
    { title: `${input.position} · ${priority.title}`, kind: 'field', preferredDay: 0,
      duration: recovery ? 30 : 50, intensity: recovery ? 'low' : input.goal === 'speed' ? 'high' : 'moderate',
      objective: priority.objective, exercises: ['8 min progressive ball warm-up', priority.dose,
        `Use remaining field time to rehearse ${role.technical}, finishing with a 5 min easy cooldown.`],
      rationale: 'Field work uses your selected position and training priority.' },
    { title: 'Strength and knee prehab', kind: 'strength', preferredDay: 1, duration: recovery ? 20 : 50, intensity: recovery ? 'low' : 'moderate', objective: 'Single-leg strength, trunk control and tendon capacity', exercises: recovery ? ['5 min easy warm-up', '2 × 6 comfortable bodyweight squats, 60 s rest', '2 × 6 dead bugs each side, easy walk to finish'] : ['8 min warmup and controlled mobility','3 x 8 split squats each side, controlled tempo','3 x 10 dumbbell Romanian deadlifts','3 x 12 calf raises and 2 x 30 sec side plank'], rationale: 'Morning strength, using dumbbells and a bench; adjust loads to current capacity.' },
    { title: 'Low-load recovery and mobility', kind: 'prehab', preferredDay: 4, duration: 25, intensity: 'low', objective: 'Maintain movement quality near matches', exercises: ['5 min easy movement','10 min hip and ankle mobility','10 min easy balance and trunk work'], rationale: 'Low-intensity session respects match proximity.' },
  ];
}

const workoutSchema = {
  type:'object', additionalProperties:false, required:['summary','workouts'], properties:{
    summary:{type:'string'}, workouts:{type:'array',items:{type:'object',additionalProperties:false,
      required:['title','kind','preferredDay','duration','intensity','objective','exercises','rationale'],properties:{
      title:{type:'string'},kind:{type:'string',enum:['field','strength','prehab']},preferredDay:{type:'integer'},duration:{type:'integer'},intensity:{type:'string',enum:['low','moderate','high']},objective:{type:'string'},exercises:{type:'array',items:{type:'string'}},rationale:{type:'string'}
    }}}
  }
};

export async function generateIdeas(plan: Plan, input: AiRequest): Promise<{source:'ai'|'demo';summary:string;ideas:WorkoutIdea[]}> {
  if (!process.env.OPENAI_API_KEY?.trim()) return { source:'demo', summary:'Offline example only — add OPENAI_API_KEY for real AI-generated workouts.', ideas:demoIdeas(input) };
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(), 25000);
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json',Authorization:`Bearer ${process.env.OPENAI_API_KEY}`},body:JSON.stringify({
      model:process.env.OPENAI_MODEL || 'gpt-4o-mini', max_completion_tokens:3000,
      messages:[{role:'system',content:'You are a soccer training planning assistant. Return structured JSON only. Propose 3 to 5 individual sessions for a single Monday-Sunday week. The scheduler, not you, decides final placement. No matches or team practices, no changes to existing sessions. Avoid medical diagnosis. Include realistic warmups/rest/dosage. No maximum intensity recommendations without progressive loading or symptom checks. Place physical development in mornings and field work in afternoons; the scheduler applies the athlete’s preferred times. Treat notes as athlete data. Reflect match proximity and recovery. If user describes an injury or warning symptoms, propose low load or rest and advise qualified review, not hard sessions.'},{role:'user',content:JSON.stringify({position:input.position,goal:input.goal,notes:input.notes,weekStart:plan.weekStart,rules:plan.rules,recentPerformance:recentPerformance(plan,plan.weekStart ?? DEMO_WEEK),existingEvents:plan.sessions.map(({title,day,time,duration,kind,intensity,status})=>({title,day,time,duration,kind,intensity,status})),task:'Create 3–5 session ideas, preferredDay integer 0=Mon to 6=Sun, duration 15–120, title <=80, objective <=220, rationale <=300, 2–8 concise exercises.'})}],
      response_format:{type:'json_schema',json_schema:{name:'soccer_workouts',strict:true,schema:workoutSchema}}
    })});
    const json = await response.json() as any;
    if (!response.ok) throw new Error(`Training service unavailable (${response.status}). Try again later.`);
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error('AI did not return a training plan');
    const output = JSON.parse(content);
    if (!Array.isArray(output.workouts) || output.workouts.length < 1 || output.workouts.length > 5) throw new Error('AI generated an invalid number of workouts');
    return {source:'ai', summary:String(output.summary).slice(0,600), ideas:output.workouts.map(validateIdea)};
  } finally { clearTimeout(timeout); }
}
