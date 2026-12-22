# V8.1 performance engine

The local planner records revision 1 of the V8 recipe on newly generated workouts. Older recipes and the optional model-generated plan path remain separate. Saving a new plan leaves existing bookings in place. Use a free week to preview a complete replacement cycle.

## How the planner adapts

- With six mornings, no team events and a soccer focus, a typical week contains lower-body strength, passing decisions, speed, upper-body strength, endurance and balance. A full morning schedule stops optional cover. Real calendar conflicts remain visible. Every fourth week is lighter.
- The endurance session builds from steady running to sustained intervals, then intermittent work and a lower-volume sharpening phase. The second high-intensity day requires recent exposure, an eligible outfield profile, at least five usual days, a suitable goal, room around hard efforts and no team commitments that week. The scheduler checks the full calendar before upgrading the session. New matches replace eligible endurance sessions through the normal approval preview.
- The guide holds back after two hard efforts in three days, a hard effort yesterday, a hard or short comparable log, or a nearby match for lower-body and running sessions. Rest and light check-ins take priority. After two full manageable sessions with the same lift and load, the third week of a block can suggest the smallest available increase if technique allows. The athlete chooses the load.
- Controlled checks cover a first 10 m time, a first standing broad jump measured to the back heel, a four-minute running distance including walks, and 20 target passes. Jump and working weight can be recorded together. New progress summaries group results by position, measurement and lift through the displayed week. Compare only similar surfaces, methods, equipment and effort. These checks cannot establish match readiness.
- Check the six-morning regression, late match preview, effort and readiness responses, server-side measurement validation, and desktop and phone-sized reload tests with `npm test`, `npm run build` and `npm run test:browser`.

## V8.0 background

V8 upgrades newly generated rules-based 4-, 8- and 12-week plans. It keeps the original calendar, athlete data, account workflows and legacy saved prescriptions. No database migration or paid model is required. Existing saved recipes are not silently rewritten. The separate optional model-generated exercise path is not equivalent to the structured V8 rules-based recipes.

## What changed

- Foundation, build, match-specific and sharpen phases now change actual prescriptions rather than just phase labels. Lower-body sessions develop squat, hinge, unilateral strength, calf work, trunk control and progressively varied landing/jump drills. Upper-body sessions combine pressing, pulling, scapular work and supplemental lower-body/trunk work. Sharpening limits sets and fast repetitions. Fourth-week deloads remain.
- A movement-control session includes hamstring bridge walkouts, hip adduction, calf/ankle, single-leg balance and trunk work. These are general injury-risk-management exercises, not a rehabilitation protocol or a promise of prevention.
- Running separates progressive acceleration, relaxed fast strides, deceleration, changes of direction, repeated short runs and aerobic intervals. Advanced fast stride, lateral hops and repeated-run blocks require reported recent exposure, sufficient frequency and non-introductory playing level; unfamiliar athletes are given basic progressive drills. A high playing level is not a medical clearance.
- Role-specific field practice still supports twelve playing positions, the 20-pass accuracy check, and feedback-driven changes. Later phases vary the practice constraint without changing the benchmark.
- A consistent four-minute running benchmark and optional first 10 m timing complement existing weight, skill and session-effort logs. Compare only the same surface, start method, timing method and effort; hand timing is noisy. No normative trial threshold is inferred.
- Two logged hard efforts (RPE ≥8) across the preceding three dates hold progression and suppress new doubles at week start. Previous comparable hard/short sessions and dated light/rest check-ins still affect the guide. These are conservative scheduling heuristics, not a validated injury prediction model.
- Morning-only mode uses the saved physical start time for all new individual sessions and disables doubles. The calendar leaves existing team commitments intact, maintains unavailable-hour and match checks, and uses the morning slot when relocating an affected V8 workout. The rules-based coach prioritizes strength, field speed and endurance for limited single-session availability.

All exercise instructions include elapsed time and rest. Repetitions are upper limits in the time budget, not a requirement to rush through the block. Stop or switch to easy movement when technique or recovery deteriorates; seek qualified evaluation for new pain, swelling, giving way or other concerning symptoms. The platform cannot independently assess field surface, movement technique, medical clearance, or readiness.

## Evidence and boundaries

The design was informed by modalities supported in soccer training research; durations, thresholds, and combinations are product heuristics, not a directly tested protocol.

- [Strength and other interventions for soccer sprint/jump outcomes (systematic review and network meta-analysis)](https://pmc.ncbi.nlm.nih.gov/articles/PMC13274447/): conventional strength was useful for acceleration and jump outcomes; evidence for longer sprints was uncertain.
- [Field-based repeated sprint training in soccer (systematic review and meta-analysis)](https://pmc.ncbi.nlm.nih.gov/articles/PMC13070835/): repeat-sprint, short sprint, change-of-direction and high-intensity-running benefits do not imply improved aerobic capacity, so the program separately includes aerobic work.
- [FIFA 11+ effects on performance and biomechanical measures (systematic review)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10105015/): supports attention to balance, trunk control and neuromuscular training. Road to Pro does not claim to implement the FIFA 11+ protocol.
- [Oslo Sports Trauma Research Center adductor-strength research](https://ostrc.no/en/projects/including-the-copenhagen-adduction-exercise-in-the-fifa-11-provides-missing-eccentric-hip-adduction-strength-effect-in-male-soccer-players/): supports including targeted adductor work, not equivalence between the research intervention and this application's simpler exercise.

## Release gates

1. Run the full unit/API/database suite, production build and desktop/phone Chromium UI tests. The tests cover software behavior, not sporting outcomes.
2. Generate a new program in a disposable demo week: advanced CM, 6 usual days, morning only, no team commitments; verify strength, prehab, speed, endurance, and skill. Try an unfamiliar/intermediate profile and readiness check-ins. Check the sprint log and inspect the next comparable workout.
3. After deployment, test a new athlete account, reload, save and recover data with separate test accounts; verify actual email flows and mobile UI. Do not modify or reset production storage.
4. Have a qualified soccer S&C coach independently review training content, dosage and progressions. Validate feasibility and training response prospectively with consenting athletes. Include team training and match minutes, actual sprint exposure, available time and recovery. Record adverse events and modify as appropriate.

Still outstanding for V8.0: dedicated standardized jump/Yo-Yo testing, automated external performance sensor import, clinical/coach validation, and prospective athlete outcomes. This release cannot substantiate an elite performance rating or professional contract guarantee.
