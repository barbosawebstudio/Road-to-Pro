import type { WorkoutTemplate } from './program';

export function physicalFieldWorkout(
  emphasis: 'movement' | 'speed' | 'aerobic', preferredDay: number, duration: number,
  intensity: WorkoutTemplate['intensity'], rationale: string,
): WorkoutTemplate {
  const block = duration - 10;
  const drills = {
    movement: {
      title: 'Running mechanics and mobility', objective: 'Rehearse balanced strides and controlled changes of direction.',
      work: `Over ${block} min, alternate 2 min of easy jogging with 1 min of walking. Include relaxed marching and gentle lateral steps during the walking breaks.`,
    },
    speed: {
      title: 'Acceleration and deceleration', objective: 'Practise crisp first steps with a controlled finish and full recovery.',
      work: `Within ${block} min, build up progressively, then do up to 5 × 15 m accelerations on a straight, clear surface. Walk back and allow 2 min between reps. Use remaining time for relaxed movement.`,
    },
    aerobic: {
      title: 'Aerobic field conditioning', objective: 'Build repeatable running capacity at a controlled pace.',
      work: `For ${block} min, alternate 3 min of steady running and 1 min of easy walking or jogging. Keep the running pace repeatable.`,
    },
  };
  const selected = drills[emphasis];
  return { kind: 'field', title: selected.title, preferredDay, duration, intensity, objective: selected.objective, rationale,
    exercises: ['6 min progressive walk, jog and dynamic warm-up.', selected.work, '4 min easy walk and cooldown.'] };
}
