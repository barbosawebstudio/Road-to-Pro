import { includesJump } from './training-response';
import { positionSkills } from './positions';
import type { Recipe } from './prescription';

export type Block = [minutes: number, instructions: string];
export type Dose = 'usual' | 'progress' | 'reduce';

// Allocate the real time budget, including recovery and transitions. Never ask the
// athlete to compress rest intervals to finish a block.
function split(total: number, weights: number[]) {
  let remaining = total, weight = weights.reduce((a,b)=>a+b,0);
  return weights.map(w => {
    const n = Math.floor(remaining*w/weight);
    remaining -= n; weight -= w;
    return n;
  });
}

function powerDrill(r:Recipe, minutes:number, dose:Dose) {
  if (!includesJump(r,minutes,dose)) return '2 × 3 low vertical jumps. Stick each landing and reset. Rest 60–90 s. Skip if control is poor.';
  const action=[
    '2 × 3 low vertical jumps with a quiet landing.',
    '2 × 2 broad jumps. Stick each landing for 2 s.',
    '2 × 3 small lateral hops. React to a side call or alternate.',
    '1 × 3 low vertical jumps. Reset after each.'
  ][r.phaseIndex??0];
  return 'Optional first standing broad jump at 7/10. Measure line to back heel in cm. '+action+' Rest 90 s. Stop if control fades.';
}

function assistance(r:Recipe,dose:Dose):[string,string,string] {
  const lower=r.lane==='lower', phase=r.phaseIndex??0;
  const db=r.kit!.db;
  const rounds=dose==='reduce'||phase===3?1:2;
  const prefix='Up to '+rounds+(rounds===1?' round of ':' rounds of ');
  const legs=phase===1?'reverse lunges':phase===2?'split squats with a 2 s pause':'split squats';
  const push=phase===1?'6 slow push-ups and 8 prone T raises':phase===2?'5 paused push-ups and 6 prone W raises':'6 push-ups and 8 prone Y raises';
  const support=lower ? (phase===1?'6 supported single-leg calf raises per side and 8 bent-knee raises':'8 straight-knee calf raises and 8 bent-knee calf raises') :
    (phase===2?'5 supported single-leg hinges per side and 8 glute bridges':'5 bodyweight reverse lunges per side and 8 bridge marches');
  const core=lower ? (db?'20 s suitcase march per side. Hold one dumbbell and resist leaning or twisting':
    '5 bird dogs per side. Pause 3 s with hips square to resist rotation') :
    phase===1 || phase===2 ? '5 side-plank reaches per side from bent knees. Rotate the chest slowly, then return to stacked shoulders' :
    '5 slow dead bugs per side and 15 s side plank per side';
  return [prefix+(lower?'5 '+(db?'dumbbell':'bodyweight')+' '+legs+' per side':push)+'. Rest 60–90 s.',
    prefix+support+'. Rest 45 s.',prefix+core+'. Rest 45 s.'];
}

export function eliteStrength(minutes:number, r:Recipe, dose:Dose, increase=false):Block[] {
  const lower=r.lane==='lower', kit=r.kit!, phase=r.phaseIndex ?? 0;
  const warm=Math.min(8,Math.floor(minutes/6));
  const power=lower && dose!=='reduce' ? Math.min(7,Math.floor(minutes/8)) : 0;
  const cool=Math.min(4,Math.floor(minutes/8));
  const [main,secondary,unilateral,robust,core]=split(minutes-warm-power-cool,[35,24,16,13,12]);
  const sets=Math.max(1,Math.min(dose==='reduce'?Math.min(2,r.base-1):phase===3?Math.min(2,r.base):increase?Math.max(1,r.base-1):r.base,Math.floor((main+2)/3)));
  const reps=(phase>=2?5:r.goal==='strength'?5:6)+Number(dose==='progress' && phase!==3 && !increase);
  const assistSets=Math.max(1,Math.min(3,sets,Math.floor((secondary+1)/2)));
  const [single,support,coreDrill]=assistance(r,dose);
  const jumps=phase===0 || !r.experienced?'2 × 4 low vertical jumps with quiet landings.':
    phase===1?'2 × 3 standing broad jumps; stick each landing.':
    phase===2?'2 × 3 small lateral hops per side; stick each landing.':'2 × 3 crisp low vertical jumps.';
  return [
    [warm,'Easy walk or cycle, dynamic mobility, then unloaded movement and progressive warm-up sets.'],
    [power,r.revision ? powerDrill(r,minutes,dose) : jumps+' Reset each rep; rest 60–90 s. Skip if landing control is poor.'],
    [main,sets+' × '+reps+' '+(lower?kit.squat:kit.press)+'. Rest 2 min; keep 2–3 reps in reserve. Include ramp-up sets.'],
    [secondary,assistSets+' × 8 '+(lower?kit.hinge:kit.pull)+'. Rest 90 s; leave 2–3 reps in reserve.'],
    [unilateral,r.revision ? single : lower?'Up to 2 × 6 '+(kit.db?'dumbbell':'bodyweight')+' split squats per side; rest 60–90 s.':'Up to 2 rounds of 6 push-ups and 8 prone Y raises; rest 60 s.'],
    [robust,r.revision ? support : lower?'Up to 2 rounds: 8 straight-knee calf raises and 8 bent-knee calf raises. Rest 45 s.':'Up to 2 rounds: 6 controlled reverse lunges each side and 8 glute bridges. Rest 45 s.'],
    [core,r.revision ? coreDrill : 'Up to 2 rounds: 6 slow dead bugs per side, 15 s side plank per side. Rest 30–60 s.'],
    [cool,r.revision ? 'Walk and log the working weight. Keep full rests and stop unfinished sets at the time limit.' : 'Walk and log your main lift. Keep rests; stop unfinished sets at the time cap.']
  ];
}

export function eliteControl(minutes:number):Block[] {
  const warm=Math.min(5,Math.floor(minutes/5)), cool=warm;
  const [ham,adductor,ankle,balance,core]=split(minutes-warm-cool,[1,1,1,1,1]);
  return [
    [warm,'Walk and move hips, knees and ankles comfortably.'],
    [ham,'Up to 2 × 6 slow bridge walkouts; use ordinary bridges if unfamiliar. Rest 45 s.'],
    [adductor,'Up to 2 × 8 side-lying hip adduction lifts per side. Rest 45 s.'],
    [ankle,'Up to 2 rounds: 8 straight-knee and 8 bent-knee calf raises; 6 ankle rocks each side.'],
    [balance,'Up to 2 rounds: 6 supported single-leg reaches and 5 controlled sit-to-stands. Rest as needed.'],
    [core,'Up to 2 rounds: 6 bird dogs and 15 s side planks per side. Rest as needed.'],
    [cool,'Easy walk. Do not push through pain, new swelling or instability.']
  ];
}

export function eliteSpeed(minutes:number,r:Recipe,dose:Dose):Block[] {
  const warm=Math.min(12,Math.floor(minutes/3)), cool=Math.min(5,Math.floor(minutes/7));
  const [prep, accel, speed, stops, recovery]=split(minutes-warm-cool,[14,32,26,16,12]);
  const phase=r.phaseIndex ?? 0;
  const keeper=r.position==='GK';
  const advanced=r.experienced && dose!=='reduce' && !keeper;
  const distance=keeper?5:['WINGER','WM','WB','FULLBACK'].includes(r.position)?25:r.position==='CB'?20:15;
  const reps=Math.max(1,Math.min(dose==='reduce'||phase===3?2:r.base,Math.floor(accel/2)));
  const fastReps=Math.max(1,Math.min(3,Math.floor(speed/3)));
  const flying=advanced && phase>=1 && speed>=3;
  const repeated=advanced && phase===2 && (r.goal==='match-fitness' || r.goal==='pro-trials') && speed>=4;
  const controlled=r.revision && dose==='reduce';
  const effort=phase===2?'90–95%':'85–90%';
  const stride=phase===2?15:10;
  const fast=r.revision && flying
    ? (phase===3?1:fastReps)+' × 20 m gradual build + '+stride+' m fast relaxed stride at about '+effort+' of usual top speed. Ease down over 20 m. Rest 3 min. Skip if unfamiliar or short of space.'
    : '';
  const repeatCount=phase===2 && speed>=7 && r.cycle!==0 ? 2 : 1;
  const repeats=repeatCount+' × 3 brisk runs of 15 m at about 90%, starting every 30 s. Walk 2 min after each set. Stop if speed or form drops.';
  // Sprint work is progressive, never a max-speed test prescribed from a self-rated level.
  return [
    [warm,'Walk, jog, dynamic hips/ankles, skips and 3 smooth build-ups. Use a clear, dry surface with room to slow.'],
    [prep,'Rehearse '+positionSkills[r.position].speed+' at a controlled pace. Walk back between attempts.'],
    [accel, controlled ? 'Use relaxed marching and 2 smooth 10 m build-ups at easy effort. Walk back. Skip fast work and timing.' :
      r.revision && !keeper ? reps+' × '+distance+' m progressive accelerations. Start every 2 min. Walk back and rest. Optional first 10 m time from standing at 8/10 effort. Use the same start and timer.' : reps+' × '+distance+' m progressive accelerations. Start a rep every 2 min; walk back and rest. No all-out efforts. '+(!keeper?'Optional: time the first 10 m using the same setup.':'')],
    [speed,controlled?'Walk and practise an easy gradual slowdown. No timed runs.':
      r.revision && repeated && r.cycle!==0 ? repeats : fast ? fast : repeated?'Up to 2 rounds of 3 × 15 m brisk runs, 30 s between reps; walk 2 min between rounds. Stop if mechanics deteriorate.':
      flying?fastReps+' × 20 m smooth build-up + 10 m fast relaxed stride, then gradual slowdown. Rest 3 min. Only if accustomed to fast running.':
      keeper?'Practise set position, 3 m lateral shuffle and controlled 5 m push-off. Reset fully each rep.':
      'Rehearse 10 m relaxed build-ups and smooth gradual slowing. Walk back; reset fully.'],
    [stops,controlled?'Rehearse balance at walking speed. Reset after each step.':
      r.revision && advanced && phase===2?'Start at an easy jog. Use a partner’s call or alternate sides. Brake gradually, plant and exit at 45°. Up to 2 per side. Walk back and recover fully.':'Up to 4 controlled decelerations in a 5 m zone, alternating lead legs. '+(phase>=2&&advanced?'Add a gentle called-side direction change. ':'')+'Walk back and reset.'],
    [recovery,r.withBall?'Relaxed first touch and short target passes. Alternate feet; walk to retrieve.':'Relaxed walk and easy movement; do not add fast reps.'],
    [cool,'Walk and log actual minutes and effort. Stop fast work for pain, new swelling, instability or loss of control.']
  ];
}

export function eliteCapacity(minutes:number,r:Recipe,dose:Dose,hard:boolean):Block[] {
  const warm=Math.min(10,Math.floor(minutes/4)), cool=Math.min(5,Math.floor(minutes/6));
  const work=minutes-warm-cool;
  const phase=r.phaseIndex ?? 0;
  const interval=hard && dose!=='reduce' && r.experienced && phase>=1;
  const rounds=Math.max(1,Math.min(dose==='reduce'?1:phase===3?2:r.base+Number(dose==='progress'),Math.floor(work/(interval?6:5))));
  const benchmark=4;
  const later=(rounds-1)*(interval?6:4);
  const initial=r.withBall
    ? '4 min: each minute carry for 30 s, pass through a target, then walk to retrieve. Keep moderate effort.'
    : '4 min benchmark: each minute run 40 s at steady 5–6/10 effort and walk 20 s. Log total distance including walks.';
  const follow=r.withBall
    ? interval ? (rounds-1)+' × 4 min brisk ball carries and target passes: alternate 30 s work / 30 s walk. Walk 2 min after each block.'
      : (rounds-1)+' × 4 min repeatable ball work. Alternate controlled dribbles, passes and walking retrieval.'
    : interval ? (rounds-1)+' × 4 min brisk, repeatable running (7–8/10), then walk or jog 2 min after each block. Do not sprint.'
      : (rounds-1)+' × 4 min conversational steady running. Walk whenever needed; stay at a manageable effort.';
  return [
    [warm,'Walk, jog, dynamic mobility and smooth gradual build-ups.'],
    [benchmark,initial],
    [later,follow],
    [work-benchmark-later,r.withBall?'Easy role rehearsal: '+positionSkills[r.position].tactical+'. Walk between attempts.':'Easy conversational running or walking. Do not extend the hard intervals.'],
    [cool,'Walk and log actual minutes and overall effort.']
  ];
}
