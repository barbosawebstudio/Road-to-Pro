import { addDays } from './calendar';
import type { lastEffort } from './local-coach';
import { decisionBlocks, enduranceBlocks } from './field-training';
import { trainingResponse } from './training-response';
import { positionSkills, type Position } from './positions';
import type { Recipe } from './prescription';
import type { Session, Plan } from './types';

import { eliteStrength, eliteControl, eliteSpeed, eliteCapacity, type Block } from './elite-blocks';
type Prior = ReturnType<typeof lastEffort>;
type Dose = 'usual' | 'progress' | 'reduce';

function display(blocks: Block[], rationale: string) {
  let elapsed = 0;
  const exercises = blocks.filter(([minutes]) => minutes > 0).map(([minutes, instructions]) => {
    const from = elapsed;
    elapsed += minutes;
    return instructions + ' [' + from + '–' + elapsed + ' min]';
  });
  return {exercises, rationale};
}

function strength(minutes: number, recipe: Recipe, dose: Dose, easy: boolean): Block[] {
  const lower = recipe.lane === 'lower';
  const kit = recipe.kit!;
  const lift = easy ? (lower ? 'comfortable bodyweight squat' : 'wall push-up') : lower ? kit.squat : kit.press;
  const secondary = easy ? (lower ? 'glute bridge' : 'prone W raise') : lower ? kit.hinge : kit.pull;
  const sets = easy ? 2 : dose === 'reduce' ? Math.max(1,Math.min(2,recipe.base-1)) : recipe.base;
  const reps = (recipe.goal === 'strength' ? 5 : 6) + Number(dose === 'progress' && !easy);
  const prep = lower && !easy && dose !== 'reduce';
  const first = Math.min(8,Math.floor(minutes/6));
  const activation = prep ? Math.min(6,Math.floor(minutes/8)) : 0;
  const finish = Math.min(5,Math.floor(minutes/8));
  const remaining = minutes-first-activation-finish;
  const main = Math.round(remaining * .43);
  const assist = Math.round(remaining * .29);
  const circuit = remaining-main-assist;
  return [
    [first, 'Walk or cycle easily, then rehearse unloaded squats and hinges or shoulder circles and light presses.'],
    [activation,'2 × 4 low jumps. Land quietly, reset each rep and rest 60–90 s between sets.'],
    [main,sets+' × '+reps+' '+lift+'. Include setup and warm-up sets. Rest 2 min between work sets. Keep 2–3 reps in reserve.'],
    [assist,Math.min(3,sets)+' × 8 '+secondary+'. Rest 90 s. Use remaining block time for setup or recovery.'],
    [circuit,lower ? (easy ? 'Calf raises and side planks. ' : 'Split squats, calf raises and side planks. ')+'Up to 2 rounds of 6 reps or 20 s per side. Rest 60 s.' :
      'Up to 2 rounds of 6 dead bugs per side and a 20 s front plank. Rest 60 s.'],
    [finish,'Walk, cool down and log your work. Keep the rest intervals even if that means doing fewer sets.']
  ];
}

const roleAction: Record<Position,string> = {
  CM:'Check your shoulder as the feed travels. Open on the back foot and pass forward through the called gate.',
  CDM:'Check behind before receiving. Take the first touch across your body and pass beyond the screening marker.',
  CB:'Drop away from a marker, receive side-on, then play a firm pass from the back line into the open gate.',
  CAM:'Check away, return to the pocket, receive between two markers and slip the pass into the open channel.',
  ST:'Start beyond the marker, check short, receive on the outside foot and finish through the target gate.',
  CF:'Pin an imaginary defender, step across the ball, cushion the feed and lay off through the called gate.',
  SS:'Start behind a marker, arrive late onto the feed, then play forward through a target.',
  GK:'Start in a set position, collect a self-roll, move the ball off line and distribute through a gate with either foot.',
  WM:'Start wide, check inside to receive, then drive a pass through the inside or down-line gate.',
  WINGER:'Receive wide, move a marker with a feint, then take the first touch inside or down the line.',
  FULLBACK:'Open to face upfield, receive on the move, and pass through the inside or down-line outlet.',
  WB:'Play a short feed, run outside the marker, receive in stride and send a low cross through a gate.'
};

function skill(minutes:number, recipe:Recipe, prior:Prior, dose:Dose, week:number): Block[] {
  const warm = Math.min(8,Math.floor(minutes/5));
  const cool = Math.min(5,Math.floor(minutes/7));
  const test = Math.min(8,Math.floor(minutes/4));
  const work = minutes-warm-cool-test;
  const practice = Math.floor(work/2);
  const score = prior?.skillScore;
  const challenge = dose === 'reduce' || (score !== undefined && score < 14)
    ? 'Allow extra touches and walk back after each pass.'
    : score !== undefined && score >= 16
      ? 'Use a two-touch limit during practice. Keep the scoring drill setup unchanged.'
      : week % 4 === 2 ? 'Alternate the foot you receive on each repetition.' :
        week % 4 === 3 ? 'Start each repetition facing slightly away from the feed, then turn and receive.' : 'Take a settling touch before playing the pass.';
  if (recipe.revision) return decisionBlocks(minutes,recipe,challenge,roleAction[recipe.position],dose);
  const cue = recipe.lane === 'scan'
    ? 'Place the cue screen safely off your shoulder. Feed, glance at its arrow, then pass into that gate. A partner can also call a side after the feed.'
    : recipe.lane === 'technique' ? 'Self-pass forward, check a shoulder and guide your next touch across a marker. Walk back, switch feet and repeat.' :
      'Use a wall return or roll a self-pass across your body. Before receiving, glance at the cue screen or listen for a partner to call the gate.';
  const phase=recipe.phaseIndex ?? 0;
  const roleDrill=phase===1?'After the first pass, move to a second angle before the next feed.':phase===2?'Use a late partner or cue-screen direction; choose the outlet before your next touch.':phase===3?'Keep the action clean and relaxed; no extra attempts.':'Alternate receiving feet and restart from the same marker.';
  return [
    [warm,'Make two 1 m gates about 5 m away using cones or spare items. Warm up with easy touches, turns and short passes on each foot.'],
    [practice,roleAction[recipe.position]+' Use the left/right cue or alternate sides. Work 60 s, walk 30 s.'],
    [Math.ceil((work-practice)/2),recipe.engine===8 && phase>0 ? roleDrill : cue],
    [Math.floor((work-practice)/2),'Repeat the same action. '+challenge],
    [test,'Accuracy check. From 5 m, pass through a 1 m gate 10 times with each foot. Score 1 when it goes through untouched. Log the total out of 20. Keep the setup fixed.'],
    [cool,'Walk, then record your score and whole-session effort.']
  ];
}

function conditioning(minutes:number,r:Recipe,dose:Dose): Block[] {
  const warm = Math.min(10,Math.floor(minutes/4));
  const cool = Math.min(5,Math.floor(minutes/6));
  const speed = r.lane==='speed';
  const work = minutes-warm-cool;
  const bouts = Math.min(dose==='reduce' ? 3 : r.base+Number(dose==='progress'),Math.max(1,Math.floor(work/(speed?3:5))));
  const main = bouts*(speed?2:4);
  const prep = Math.floor((work-main)/2);
  const distance = r.position==='GK'?5:['WINGER','WM','WB','FULLBACK'].includes(r.position)?25:r.position==='CB'?20:15;
  const pattern = positionSkills[r.position].speed;
  const on = r.position==='GK'?10:['CM','CDM'].includes(r.position)?40:30;
  const mainTask = speed ? bouts+' × '+distance+' m accelerations. Start a rep every 2 min, walk back and rest. Stop fast reps if speed or control drops.' :
    r.withBall ? bouts+' × 4 min. Each minute carry for 30 s, pass through a gate and retrieve at a walk for the remaining time.' :
    bouts+' × 4 min. Each minute run steadily for '+on+' s and walk for '+(60-on)+' s. Note first-block distance including recovery walks.';
  return [
    [warm,'Progress from walking to jogging, then dynamic movement and three gradual build-ups.'],
    [prep,(r.withBall ? roleAction[r.position].replace('called gate','next gate')+' Alternate gates on each rep.' : 'Rehearse '+pattern+' at a controlled pace.')+' Walk back between reps.'],
    [main,mainTask],
    [work-main-prep,r.withBall ? 'Recover fully, then rehearse first touch and a target pass at walking pace. Alternate feet and reset between attempts.' :
      speed ? 'Do 4 controlled stops in a marked 5 m zone from a gentle build-up. Walk back, alternate the lead leg and rest fully. Finish with relaxed movement.' :
      'Jog at a conversational pace or walk. Record your work intervals on the same measured route if you want to compare pace.'],
    [cool,'Walk and record actual minutes and overall effort.']
  ];
}

export function timedPrescription(s:Session,plan:Plan,week:string,r:Recipe) {
  const date = addDays(week,s.day);
  if (plan.readiness?.[date]?.preference === 'rest') return {exercises:['Rest from individual training today.'],rationale:'Your check-in requested rest.'};
  const {last, easy:lighter, accumulated, yesterday, nearMatch, dose, increase}=trainingResponse(s,r,plan,week);
  const isLift = r.lane==='lower' || r.lane==='upper';
  let blocks:Block[];
  let reason = last ? 'Last log '+last.date+' · '+last.minutes+' min at '+last.rpe+'/10. ' : '';
  if (accumulated) reason += 'Two hard efforts in the past three days. Reduce volume. ';
  else if (yesterday) reason += 'Hard effort yesterday. Reduce work. ';
  if (nearMatch) reason += 'Protect the nearby match. ';
  if (s.duration<20 || r.lane==='deload' || (lighter && !isLift)) {
    const edge = Math.min(5,Math.floor(s.duration/3));
    const mid = s.duration-2*edge;
    blocks=[[edge,'Easy walking and joint movement.'],[mid,'Use '+mid+' minutes for '+(r.withBall?'relaxed touches and short passes':s.kind==='field'?'easy walking or jogging':'gentle bodyweight movement')+'. Pause freely.'],[edge,'Easy walk to finish.']];
    reason += 'Keep this session light.';
  } else if (isLift) {
    blocks=r.engine === 8 && !lighter && s.duration>=35 ? eliteStrength(s.duration,r,dose,increase) : strength(s.duration,r,dose,lighter);
    reason+=lighter?'Keep the lift light.':dose==='reduce'?'Reduce work and leave out jumps.':increase?'Two full sessions at the same weight. If all reps were controlled, try the smallest available increase with 2–3 reps in reserve.':r.engine===8 && r.phaseIndex===3?'Maintain strength with fewer quality sets.':dose==='progress'?'Add one rep at the previous controlled load.':'Build a baseline at a load you control.';
    if (r.revision && !increase && !lighter && dose!=='reduce' && last?.jumpCm!==undefined && r.experienced && s.duration>=45)
      reason+=' Previous broad jump '+last.jumpCm+' cm. Repeat at the same effort.';
    if (!lighter && last?.loadLb !== undefined && last.lift === (r.lane==='lower'?r.kit!.squat:r.kit!.press)) reason+=' Previous main lift: '+last.loadLb+' lb.';
  } else if (r.lane==='speed' || r.lane==='capacity') {
    if (r.revision && s.duration<30) {
      blocks=[[5,'Walk and move joints comfortably.'],[s.duration-10,'Easy walking or jogging only. Leave out fast work in a short slot.'],[5,'Walk to finish.']];
      reason+='Shortened slot. Keep it easy.';
    } else {
      const capacity=r.revision ? enduranceBlocks : eliteCapacity;
      blocks=r.engine === 8 && s.duration>=30 ? (r.lane==='speed' ? eliteSpeed(s.duration,r,dose) : capacity(s.duration,r,dose,s.intensity==='high')) : conditioning(s.duration,r,dose);
      reason+=r.revision && r.lane==='capacity' ? dose==='reduce'?'Reduce work and skip the benchmark.':
        r.position==='GK'?'Practise repeated sets with full control.':s.intensity==='high' && r.experienced && [1,2].includes(r.phaseIndex!)?
        'Keep hard runs repeatable. Recovery is included in the clock.':'Build endurance with a repeatable aerobic effort.' :
        'Develop '+positionSkills[r.position].speed+'. '+(dose==='reduce'?'Reduce the number of work bouts.':'Count work and recovery inside each interval.');
    }
    if (r.engine===8 && r.lane==='speed' && last?.position===r.position && last.sprintSeconds!==undefined) reason+=' Previous 10 m: '+last.sprintSeconds+' s; compare only at similar effort and setup.';
    if (r.lane==='capacity' && (r.revision || (!r.withBall && last?.withBall===false)) && last?.position===r.position && last.intervalMeters!==undefined) {
      reason+=' Previous first block: '+last.intervalMeters+' m. Compare on the same route at similar effort.';
    }
  } else if (r.withBall) {
    blocks=skill(s.duration,r,last,dose,s.details!.weekNumber);
    reason+=last?.skillScore===undefined?'Establish a repeatable score for this drill.':'Last accuracy check: '+last.skillScore+'/20. Keep the scoring setup consistent.';
  } else {
    const work=s.duration-10;
    blocks=r.engine === 8 && r.lane==='control' ? eliteControl(s.duration) : [[5,'Walk and practice easy marching.'],[work,r.lane==='control'?'Cycle through 6 balance reaches, 8 calf raises and 6 ankle rocks per side. Walk 60 s between rounds.':'Alternate 2 min easy jogging and 1 min walking. Add gentle lateral steps during walking breaks.'],[5,'Slow walk and easy mobility.']];
    reason+='Use a low-intensity session for movement control.';
  }
  return display(blocks,reason.length <= 300 ? reason : reason.slice(0,297)+'…');
}
