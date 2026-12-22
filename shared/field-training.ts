import type { Block, Dose } from './elite-blocks';
import type { Recipe } from './prescription';
import type { Position } from './positions';

const decisions:Record<Position,string>={
  CM:'Left means a free half-turn. Receive across your body and break the line. Right means pressure. Bounce a short pass, move 3 m and switch off the return.',
  CB:'Left means the striker screens midfield. Open wide and play outside. Right means the striker presses wide. Step inside and split the line with a firm pass.',
  CDM:'Left means turn out and find the far outlet. Right means a runner is tight behind you. Set the ball back, move off the screen and receive again.',
  CAM:'Left means space between the lines. Turn and slip a pass behind. Right means a defender follows. Set back, spin around the marker and receive again.',
  ST:'Left means run across the front marker to finish. Right means check short, lay off and attack the far gate after the return.',
  CF:'Left means hold off the marker and set back to a support runner. Right means roll off the marker into the channel and finish low.',
  SS:'Left means support the forward for a bounce pass. Right means curve behind the marker and finish after a delayed run.',
  WINGER:'Left means the defender shows the line. Carry wide and cut back. Right means the inside lane opens. Cut inside and find the far gate.',
  FULLBACK:'Left means overlap for the return and play a low cross. Right means tuck inside the wide marker, receive and switch play.',
  WB:'Left means attack outside and cross early. Right means run inside the winger for a low cutback. Recover to the starting line each time.',
  WM:'Left means receive on the touchline and combine inside. Right means check inside and switch wide to the overlapping runner.',
  GK:'Left means a short outlet is free. Set and roll to the near gate. Right means pressure. Move the ball off line and pass to the far gate.'
};

export function decisionBlocks(minutes:number,r:Recipe,challenge:string,role:string,dose:Dose):Block[] {
  const phase=r.phaseIndex??0;
  const warm=Math.min(8,Math.floor(minutes/5)), cool=Math.min(5,Math.floor(minutes/7));
  const test=Math.min(8,Math.floor(minutes/4));
  const work=minutes-warm-cool-test, first=Math.ceil(work*.4), game=Math.floor((work-first)/2);
  const rest=dose==='reduce' || phase===3 || r.lane!=='receive'?'30 s practice, 60 s walk.':'60 s practice, 30 s walk.';
  const setup='Set two 1 m gates 5 m away. Warm up on both feet. Use a wall, partner or self-roll for feeds and returns. Keep the cue screen outside your path.';
  const cue=phase===0?'Choose the cue before the feed. Say your decision aloud.':
    phase===1?'Check the cue as the feed travels. Move to a new angle after the pass.':
    phase===2?'Ask for a late call or check the arrow on the return. Call the outlet before your first touch.':
    'Choose a clean first touch and an accurate finish. Reset fully after each play.';
  return [
    [warm,setup],
    [Math.ceil(first/2),role+' '+rest],
    [Math.floor(first/2),'Repeat on the other side. '+challenge+' '+rest],
    [game,'Use the gate cue or a partner’s call. '+cue+' '+rest],
    [work-first-game,decisions[r.position]+' '+rest],
    [test,'Accuracy check. From 5 m, pass through a 1 m gate 10 times with each foot. Score 1 when it goes through untouched. Log the total out of 20. Keep the setup fixed.'],
    [cool,'Walk, then log your score and overall effort. '+(r.position==='CM'?'Recall when you could turn and when you had to play back.':'Recall which cue changed your decision.')]
  ];
}

// The four-minute check always uses the same protocol, even on a soccer day.
// All rests, including recovery after the final interval, fit inside the clock.
export function enduranceBlocks(minutes:number,r:Recipe,dose:Dose,hard:boolean):Block[] {
  const warm=Math.min(10,Math.floor(minutes/4)), cool=Math.min(5,Math.floor(minutes/6));
  const work=minutes-warm-cool, phase=r.phaseIndex??0;
  const start:Block=[warm,'Walk, jog, mobilize hips and ankles, then make three smooth build-ups on a clear, level route.'];
  const finish:Block=[cool,'Walk and record actual minutes and overall effort. Stop for pain, swelling, instability or loss of control.'];
  if (dose==='reduce') return [start,[work,'Alternate 2 min easy movement and 1 min walking. Keep a conversational pace. Skip testing and fast intervals.'],finish];
  if (r.position==='GK') {
    const repeat=Math.min(phase===3?2:phase===0?3:4,Math.floor(work/4));
    return [start,[4*repeat,repeat+' × 4 min. Each minute shuffle 3 m, set and recover to center for 15 s, then walk 45 s. Alternate sides and stay controlled.'],
      [work-4*repeat,r.withBall?'Self-roll, gather, scan and distribute to alternating targets. Walk back and reset fully.':'Rehearse angle adjustments at walking pace, resetting after each few steps.'],finish];
  }
  const check:Block=[4,'4 min benchmark. On the same route run 40 s at 5–6/10 and walk 20 s each minute. Record total meters including walks. Keep the effort consistent.'];
  const intense=hard && r.experienced && (phase===1 || phase===2);
  const intermittent=intense && phase===2;
  const cycle=intense?6:5;
  const weekStep=r.cycle??0;
  const target=phase===3?2:Math.min(intense?3:4,2+Math.max(0,weekStep)+Number(dose==='progress'));
  const rounds=Math.min(target,Math.floor((work-4)/cycle));
  const drill=intermittent?'4 min alternating 15 s fast controlled running (7–8/10) and 15 s easy jogging. Walk 2 min after each set. No all-out sprints.':
    intense?'4 min strong, even running (7–8/10) and 2 min walking per round. Hold the same pace across rounds. Ease off if form fades.':
    phase===2?'4 min alternating 30 s steady running and 30 s easy jogging, then walk 1 min. Keep effort at 5–6/10.':
    phase===1?'4 min alternating 45 s steady running and 15 s easy jogging, then walk 1 min. Stay at 5–6/10.':
    phase===3?'4 min relaxed running and 1 min walking. Stay fresh and finish with energy left.':
    '4 min conversational running and 1 min walking. Keep your pace even. Walk sooner if needed.';
  const remaining=work-4-rounds*cycle;
  const skill=r.withBall ? Math.min(8,remaining) : 0;
  return [start,check,[rounds*cycle,rounds+' × '+drill],
    [remaining-skill,'Easy conversational jog or walk. Do not add extra hard intervals.'],
    [skill,'Walk through each option. '+decisions[r.position]],finish];
}
