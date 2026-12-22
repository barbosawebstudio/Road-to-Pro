# Road to Pro V8.1

A beta soccer training planner built with React, TypeScript, Express and Supabase PostgreSQL.

[Open Road to Pro](https://road-to-pro.onrender.com) · [Automated verification](https://github.com/barbosawebstudio/Road-to-Pro/actions) · [Authentication rollout](AUTH-V7-ROLLOUT.md)

## V8.1 training engine

Generate a new rules-based plan to use the latest coaching changes. Existing saved workouts and completed results keep their original prescriptions. No account reset or database migration is needed.

- Choose morning-only training to keep individual sessions at the saved morning time. The planner counts team commitments first and stops when available training days are filled.
- Follow phase-specific aerobic, speed, power, lifting and position-specific decision drills. A new match can replace a planned endurance session in the team-event preview. Confirm changes only after reviewing that preview.
- Open **Exercise details** for a timed guide. Use **Log result** for minutes, effort and optional measurements. The calendar compares first and latest results through the selected week.
- See [the engine guide](docs/V8-PERFORMANCE-ENGINE.md) for progression rules, limitations, evidence and release checks. Independent coaching review and athlete validation remain outstanding.

## V8.0 performance engine

New rules-based plans now include phase-specific strength and power, progressive acceleration and fast-running exposure, distinct aerobic and repeated-running work, targeted movement-control exercises, and a morning-only planning option. Readiness and accumulated logged hard efforts adjust the recommended dose; optional 10 m times join the existing lift, skill and running logs. Existing account data and previously saved recipes stay intact.

See [V8 engine design, evidence, limitations and release gates](docs/V8-PERFORMANCE-ENGINE.md). V8 is a software upgrade, not a professionally validated training protocol.

## V7.1 visual refresh

The visual update adds a responsive athletic sign-in showcase, personalized welcome, real weekly volume and readiness cards, training imagery, and functional navigation to existing program tools. See [visual assets and credits](VISUAL-ASSETS.md). Existing account and training APIs are unchanged. V7.1 was deployed on December 13, 2026 (commit `5a082f2`). The December 13 readability update (commit `e6891bd`) is also live: larger relative font sizes, clearer text contrast, flexible mobile layouts and larger navigation targets. Browser checks verify minimum text sizes, navigation target height and viewport fit on desktop and phone-sized Chromium. Real-device visual review remains separate.

## Platform highlights

- Email/password registration and sign-in, six-digit email verification and code-based sign-in.
- Password recovery, remember-me preference, profile editing and password creation for existing passwordless athletes.
- Private athlete calendars, REST APIs, PostgreSQL persistence, position-specific 4–12-week programs, readiness tracking and automatic schedule adjustments.
- Render deployment with GitHub Actions build and regression checks.
- Historical V7.1: 127 passing automated tests in the linked verification run: 105 unit/API/database tests and 22 desktop/phone-sized Chromium browser tests. Auth browser tests simulate the identity provider.
- Live iPhone sign-in, password creation and new-athlete registration have been tested during beta rollout. Recovery, session persistence, real-account isolation, backup restoration and broader device testing remain launch gates.

Training suggestions are configurable planning examples, not clinically validated prescriptions.

An athlete training calendar built with React, TypeScript, Express and Supabase PostgreSQL. The full program coach runs locally on your server with no model or API fee when `OPENAI_API_KEY` is empty. An optional model path remains available.

## Upgrade an existing GitHub checkout

Stop the existing development process, back up local configuration and check for uncommitted changes. Pull the reviewed main branch into your existing repository, preserving your private environment file. Run `npm ci`, `npm test`, `npm run build`, and `npm run test:browser`. V8.0 does not require a new training schema migration for existing V7.1 accounts. Do not reset or reseed existing athlete data. Review the [V7 authentication rollout guide](AUTH-V7-ROLLOUT.md) for email templates and provider settings.

## Historical upgrade from 6.6 on Mac (separate-folder installation)

Stop the previous development process with Control+C. Extract the new folder beside the previous version and open the new folder in VS Code. In Terminal → New Terminal, run the following from the new folder.

```bash
cp -n ../road-to-pro-v6.6/.env .env
npm ci
npm run dev
```

If the copy fails, check the old folder name before continuing. Leave the Supabase settings intact. For local coaching, make sure the OpenAI key line is empty before starting. Never commit your environment file. There is no new database migration for 6.6 users. Sign in at the same local URL and generate a new preview. Existing approved sessions retain their original instructions. Choose an empty week for a clean comparison.

## Customer accounts and support

Set `SUPPORT_EMAIL` to a monitored public inbox in the server environment and restart. The sign-in page and calendar show **Privacy & support**. Account holders can download their training records. The deletion link opens a request email. The operator must verify ownership through the account’s registered address and handle the request in Supabase. The private athlete table references the Auth user with cascading deletion. Check the actual identity, storage and backup retention settings before answering a deletion request. Do not ask athletes to send medical details by email.

Before accepting paying athletes, verify the hosted HTTPS authentication configuration and transactional email sender. Test recovery and repeat sign-in with outside inboxes on multiple phone browsers. With two test accounts, save a session with the first, reload, then check the second calendar and its downloaded training data. Use synthetic data to rehearse restoring the hosted backup to an isolated staging database. Confirm the support inbox receives and handles a test request. Local tests cannot verify mail delivery, backup restoration on your host or operator response.

## Preview both training modes

Under **Full Road to Pro plan**, keep your position, schedule and starting Monday the same and change only **Training focus**. Generate each preview before approving either one. Expand **View exercises, sets and rest** to see each block’s elapsed start and finish time.

- **Physical preparation only** includes strength and field conditioning. Log the main lift weight in pounds or the distance covered during the first four-minute aerobic interval when the entry is offered. Compare the same lift or running route at similar effort.
- **Physical and soccer skills** adds solo receiving, first-touch and passing work. For a center midfielder, use two gates, a wall return or a self-feed, and the optional left/right cue. Each scored session uses the same five-metre passing test with ten attempts per foot. A score of 16 or higher adds a two-touch practice constraint when recovery allows. These thresholds guide practice and do not predict trial performance.
- For both modes, the elapsed times include setup, rests and cooldown. The workload adapts to logged minutes and effort. A dated rest check-in takes priority.

## Interview walkthrough

1. Use the disposable demo below for sample data. Choose **Full Road to Pro plan**, an empty starting Monday, an advanced center midfielder, professional trials, physical preparation only, six usual training days and automatic doubles. Clear practice days and choose no regular match day. Enter **full commercial gym, track**.
2. Generate 12 weeks. Compare the first three lower-body sessions with the lighter fourth week. Uncheck a session and watch the selected minutes change. Click a weekly bar to inspect that week. Team events and workouts already on the calendar are excluded from the chart.
3. Try a second preview with **bodyweight only** or **dumbbells and bench**, a different position and three usual days. Compare the movements, intervals and number of active days. Previews do not write to the calendar.
4. Approve an example program in demo mode. Log a hard lower-body session at effort 9/10. Open the next week's comparable workout and expand **Exercise details** to compare the adjusted suggestion with the original. A dated rest check-in takes priority. The calendar keeps the original booking until you edit or cancel it.

## How the rules work

- The full planner recognizes equipment names including dumbbells, barbells with racks, benches and bands. Full gym implies standard weights and racks. Unrecognized strength equipment falls back to bodyweight. Soccer skills assume access to a ball and space. Free-text constraints are for reference only. Review every suggestion.
- Automatic scheduling counts existing commitments first, caps new work at six active days, and uses the reported frequency when available. Zero days gives an introductory day. A five- or six-day athlete can get one or two doubles respectively, subject to level, calendar and recovery checks. Unknown frequency uses the legacy schedule with up to three pairs. Manual mode uses your chosen double days. The coach requires at least three hours between paired sessions.
- Sleep under six hours or fatigue or soreness of four or five limits individual suggestions to light work. A recent very hard or shortened effort can suppress new doubles. These thresholds are transparent product heuristics, not validated medical guidance.
- For new rules-based strength and physical conditioning sessions, the latest comparable result from the previous 14 days affects the suggested sets, repetitions or interval count. Effort of eight or more or completing under 80% of planned minutes reduces work. Completing the full time at an effort of six or lower can add one rep or interval. Logged effort and minutes guide changes to physical volume. The new rules-based recipes also use optional passing scores to adjust ball practice and display the previous comparable main lift or aerobic distance where available.
- **Why this week** explains the original schedule. The selected counts update as you edit. Completed sessions and saved fixtures stay in place. Only approved items are saved. Single-week suggestions remain a separate feature.

## Run the local demo

Extract the release into its own folder. Open the folder containing `package.json`. Use Node 22.12 or newer. This release was exercised on Node 24.24.0.

```bash
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. The demo starts with disposable sample data and needs no keys or SQL. Choose **Demo week** to explore the original V5 fixtures. Restarting the demo resets its in-memory calendar. To run the compiled app locally, use `npm run build`, then `npm start`, and open **http://127.0.0.1:3001**.

## Which calendar opens

| Settings in the server’s local `.env` | Calendar |
| --- | --- |
| Supabase variables empty | Sample calendar in memory, local access only |
| Existing V5 `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) | Existing `public.plans` record in the development server on loopback. Reads use the V5 payload and approved writes use its existing `apply_calendar_plan` function. |
| URL, server secret and matching `SUPABASE_PUBLISHABLE_KEY` | Supabase email/password and code sign-in. Each athlete starts with an empty private calendar in `public.athlete_plans`. |

Production startup requires the account configuration and an HTTPS Supabase URL. Partial configurations produce a startup error. The public configuration endpoint emits only the project URL, public authentication key and workspace mode. Keep backend secrets in the server environment. The packaged `.env.example` contains the setting names.

**Using your existing training history.** Start with the keyless demo to explore the release. Your existing V5 project can then be opened locally with its current settings. Existing V5 installations with the calendar RPC need no SQL for this path. Adding accounts creates a separate place for private calendars. Importing an older plan into an account is a separate owner-approved operation. The release supplies no automatic import or reset. After you start recording readiness in the legacy calendar, use V6 for further edits to that calendar. The original V5 writer reconstructs the payload and can discard the newer readiness field.

## Try a coaching workflow

1. In **Scheduling rules**, choose morning and afternoon times, the match buffer, daily minutes and blocked days. The defaults are 4:00 AM and 1:00 PM. The Add Session form and both generators use these preferences.
2. In **Daily readiness**, record sleep, fatigue, soreness and your chosen training preference for a date. New placements respect a light or rest day. The week review lists booked sessions that now need attention.
3. In **Full Road to Pro plan**, select a role, goal, level, equipment, team commitments and a 4-, 8- or 12-week horizon. The generator supports GK, CB, fullback, wingback, CDM, CM, CAM, wide midfielder, winger, center forward, second striker and striker. A left- or right-sided player can identify their side in the AI notes.
4. Review proposed workouts and select the ones to save. Physical sessions use mornings. Technical, tactical and conditioning field work uses afternoons. Fourth-week deloads include lighter exercise instructions. **Single-week AI workouts** also supports the full position list and retains approved exercises on the calendar.
5. Add a team event or use **Reschedule a team event**. The preview shows impacts in the selected and adjacent weeks. Warnings prevent confirmation when a protected fixture overlaps or an affected workout has no legal slot. Both weeks commit together when you confirm.
6. After training, use **Log result** on a workout, practice or match. Record actual minutes and whole-session effort from 0–10, or simply mark it complete. Daily readiness shows recorded minutes, session load and measurement coverage for the selected week.

### Full programs for solo weeks

Choose **No regular match day** and clear **Recurring team practice days** when you are training alone. Generate the full program to review the week. Each week uses its saved and recurring fixtures. Unchecking the option to offer provisional events affects which fixtures you can save, while the listed commitments still guide training.

| Dated calendar | Extra field work the planner can propose |
| --- | --- |
| No team practice | One 30-minute individual technical session, preferably Tuesday afternoon |
| No match | One controlled ball-conditioning session, preferably Saturday afternoon. The intermediate template is 34 minutes and the advanced template is 40 minutes. |
| Neither | Up to both sessions, each on a separate field day |
| Match and team practice | Core program with the existing commitments |

These examples describe the rules-based planner with soccer skills enabled. Physical-only programs use running and movement work. A recovery-focused program or a fourth-week deload keeps its lighter core plan. Existing field sessions count toward the cap of three core field days plus one per missing commitment type. The planner can hold extra conditioning if two demanding field or practice days are already booked. It checks blocked days, the afternoon start time, daily minutes, readiness and neighboring weeks, and preserves the last open day. These are configurable schedule inputs and conservative program defaults. The extra sessions train individual skills and fitness. Competitive play also involves opposition, teammates and live decisions.

If you already approved a full program, the planner counts its active core sessions by training type for that week. Use **Select solo additions only** to add just the newly proposed work. Changes take effect after you approve the preview. If an old match or practice on the calendar was canceled, record its cancellation so the next preview reflects the real week. This release uses the existing V6 database schema.

If a team event is added later, its calendar preview shows which planned solo session it replaces. Confirmation records the change in history and retains completed work. If the fixture falls through, generating a new program can offer the solo work again.

### Optional model generation

Set `OPENAI_API_KEY` on the Express server and optionally override `OPENAI_MODEL` (default `gpt-4o-mini`). An empty key selects the rules-based full program and offline single-week examples. Generation sends the selected athlete inputs, a simplified schedule and recorded workload totals for the two preceding weeks to the configured OpenAI model. The application applies dated readiness preferences locally. A model response is validated before placement; a provider failure leaves the calendar unchanged.

## Private account setup for staging

For V7 registration and code-based sign-in, use the [V7 authentication rollout guide](AUTH-V7-ROLLOUT.md) in addition to the database setup below. The link flow is retained as a fallback; the live beta also sends six-digit codes.

1. Use a separate Supabase staging project. Run `supabase/athlete-accounts.sql` in its SQL editor. The migration creates the account table, a read policy and a server-only commit function. It does not contain writes to `public.plans`.
2. Enable email authentication, allow sign-ups if appropriate, and configure an email sender for the test recipients. Set the Supabase Auth **Site URL** and allowed redirect URL to the frontend origin. For a local account test use the exact origin opened in the browser, such as `http://127.0.0.1:5173`.
3. For the email flow used here, set the Magic Link **and** new-account confirmation templates to link to the frontend confirmation path. The following is the link destination, using Supabase's template variables.
   
   ```text
   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email
   ```
   
   The app verifies the one-time hash and removes it from the browser address bar. Use a single exact staging origin for this setup. [Supabase passwordless email guide](https://supabase.com/docs/guides/auth/auth-email-passwordless)
4. Set the three Supabase values from that project in the backend environment. Restart the app and sign in with a staging email. Use two separate browser profiles to verify that an event saved by one account appears only for that athlete.
5. The included `render.yaml` builds the React bundle and Node server, serves them on one origin and sets the three hosting secret prompts. Use a reviewed repository release as the deployment source. Configure Auth URLs for the resulting HTTPS origin before enabling real accounts. Enable model credentials separately when ready to test paid generation. [Render Blueprint reference](https://render.com/docs/blueprint-spec)

The deployment configuration and local integration tests are included. The live beta uses rules-based coaching; paid OpenAI generation and the remaining commercial launch gates require separate verification.

## Tests and build

```bash
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The unit and API suite exercises the scheduler, optimistic writes, authorization, model contracts, readiness and V5 compatibility. The database suite executes the actual shipped migrations against disposable PostgreSQL in PGlite, with local fixtures for Supabase roles and `auth.uid()`. Playwright launches a fresh demo server and checks both desktop and phone layouts. Its separate account workflow simulates email delivery and token exchange. To use an existing headless Chromium binary for this suite, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its absolute path.

## Engineering map

| Area | Source |
| --- | --- |
| Weekly rules, placements and adjacent-week review | `shared/scheduler.ts`, `shared/dated-schedule.ts` |
| Local scheduling, progressive exercises and training chart | `shared/local-coach.ts`, `shared/prescription.ts`, `client/src/program-volume.tsx` |
| Multiweek generation, solo training, fixture assumptions and deloads | `shared/program.ts`, `shared/solo-training.ts`, `server/src/program-planner.ts` |
| Workout suggestions, feedback and observed load | `server/src/ai-planner.ts`, `shared/readiness.ts`, `shared/performance.ts` |
| Identity, approval and versioned writes | `server/src/workspace.ts`, `server/src/app.ts`, `server/src/proposals.ts`, `server/src/store.ts` |
| Private SQL schema and policies | `supabase/athlete-accounts.sql` |
| React calendar, email flow, check-ins and results | `client/src/main.tsx`, `client/src/account.tsx`, `client/src/readiness.tsx`, `client/src/session-completion.tsx` |

The [V5 audit and roadmap](docs/AUDIT-AND-ROADMAP.md) lists findings, test evidence, interview examples and the remaining product milestones.
