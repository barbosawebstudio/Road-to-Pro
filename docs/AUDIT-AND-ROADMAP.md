# Road to Pro • V5 audit and V6 development roadmap

**November 24, 2026.** V6 extends the existing React, Express, Supabase and OpenAI application. The first milestone protects the athlete's calendar, verifies scheduling and closes the feedback loop between a prescribed workout and what the athlete actually did.

## November 25 follow-up on solo training

An empty-calendar comparison reproduced a gap in V6. An advanced center mid received six individual sessions with two practices and a match. Clearing all three commitments still produced the same six individual sessions.

V6.1 checks for each missing commitment after placing the core program and checking the dated calendar. Keeping that decision in the scheduler makes both the offline and model-generated paths follow the same rule. In the original comparison, the solo week now offers eight individual sessions with Sunday open. Tests cover all four combinations of team commitments, deloads, readiness, adjacent-week recovery and the return of a team fixture. The selective approval flow also handles a player who already saved the earlier six sessions.

## Audit and resolution

V5 source was taken from `road-to-pro-ai-v5.zip`. Its SHA-256 was `2a59dfe172fcf5b36195551c181150edccb365bfa38c5ee618ec24542c7085a6`. The original 22 tests passed and the V5 production frontend build succeeded on Node 24.22.3 before modifications. The input included sample fixtures and no database export.

| Priority | Finding in V5 | Delivered in V6 |
| --- | --- | --- |
| Critical | API routes accessed the shared `demo` record through a privileged key. Any caller reaching the configured server shared that athlete's calendar. | Supabase email sign-in, token verification in Express, row-level security for reads, server-only versioned writes and owner-bound approvals. Legacy and demo modes only listen on loopback. Production requires accounts. |
| High | Running the seed again replaced the previous plan. A routine one-week save reconstructed the payload, dropping unrecognized fields. Concurrent memory writes could both use the same old version. | The seed and its generator use insert-once behavior. One store preserves payload fields and checks the version at the write itself. The original plans table remains separate. |
| High | Sunday training and a Monday match were evaluated in separate weeks. Generated candidates and moved fixtures could extend past midnight. A directly added fixture could leave a hard workout inside the match buffer. | Shared placement checks include adjacent dates and clock limits. Adding or moving a fixture can produce a two-week or three-week preview. One approval commits all affected weeks and history. |
| High | Single-week approval accepted workout content from the browser and lost its exercise instructions on save. Only CM and CB were available. | The server retains each proposal and accepts selected IDs for that athlete and calendar version. Objectives, exercises and rationale survive approval. Both generators cover 12 roles. |
| Medium | Turning off provisional fixtures also removed the recurring commitments from placement. Fixed exercises could still prescribe the original volume in a deload week. | Recurring commitments guide placement separately from the decision to save placeholders. A real fixture or cancellation takes precedence for its type in that week. Deloads carry a lighter exercise prescription and a time budget. |
| Medium | Workouts used hard-coded form times. Tapping Today on the current week could clear the calendar without causing another fetch. Team practices could only be canceled in the UI. | Forms follow current preferences, week changes cancel obsolete requests, and both matches and practices support previewed rescheduling. The phone layout shows a daily agenda with labeled navigation. |
| Medium | The dependency versions were unlocked, and the resolved V5 development test stack had reported advisories. | A tested lockfile, upgraded Vitest and a compiled Node entry point support reproducible installs. The full dependency audit reported zero known advisories at verification. |

## What the athlete can do

- Choose a 4-, 8- or 12-week program or a single week for CM, CB, GK, fullback, wingback, CDM, CAM, wide midfielder, winger, center forward, second striker or striker. Offline templates and optional model-generated proposals identify their source.
- Use 4 AM for strength, controlled plyometrics, core and preventive work and 1 PM for technical, tactical, speed or conditioning field sessions. Both times are configurable. The template uses scheduled team commitments to find space for individual training.
- Record sleep, fatigue and soreness. Choose usual training, low intensity or rest on that date. The app uses the explicit preference to govern new placements and flags existing bookings that merit review.
- Record actual minutes and session effort on completion, including practices and matches. The week review shows completed sessions, measured minutes, total session load and how many completed sessions supplied data. A historical completion with no measurements contributes only to the completion count.

## Verification

| Layer | Check performed |
| --- | --- |
| Baseline | All 22 original V5 tests and the V5 build passed before changes. |
| V6 unit, integration and database | 51 passing Vitest tests in 10 files. Coverage includes month/year boundaries, impossible slots, two-week approvals, deduplicated selections, missing feedback, stale versions, competing saves, role separation, all 36 position/length combinations and actual SQL migration behavior. |
| Browser | Four Chromium tests across a 1440 × 960 desktop and 390 × 844 phone viewport. They exercise adding a session, daily feedback, moving training around a practice, logging a result, approving both generator types and reviewing history. A simulated email provider covers sign-in, token use and sign-out. |
| Build and dependencies | TypeScript checks for server and client, production Vite assets, compiled Node server, reproducible npm install and full npm dependency audit. Fonts ship with the application. |
| External services | Email and model contracts use test doubles. The SQL tests run in embedded PostgreSQL with Supabase role fixtures. Real hosted Auth delivery, PostgREST and a paid model call still need a staging run. No live training records were accessed for this audit. |

## Engineering decisions for interviews

**Why split the model from the scheduler?** The model proposes a session's objective, exercises and rationale. The TypeScript engine decides which date satisfies the athlete's availability, team fixtures, workload rules and explicit readiness preference. This lets us test an edge case such as a Sunday sprint before a Monday match with no model call.

**How does approval protect the athlete's data?** A preview belongs to an athlete and a specific calendar version. Approval sends the preview ID and selected workout IDs. The server looks up the original content and commits the selected changes, history and version together. Two requests based on version 8 cannot both become version 9. The second writer receives a conflict and must review fresh data.

**How did you add accounts without moving the original plan?** A new table keys private plans to Supabase Auth user IDs. Authenticated reads use the athlete's token and a PostgreSQL owner policy. Server-only writes use the verified identity, never an owner ID from the request body. A new athlete's first read returns an empty calendar. The first approved write creates the row. The original V5 calendar remains accessible through its separate local mode. [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Server token verification](https://supabase.com/docs/reference/javascript/auth-getuser)

**What evidence informed the coaching features?** Research on athlete monitoring supports collecting subjective responses over time. Soccer research also supports tracking session load as actual minutes multiplied by whole-session perceived exertion. For example, 75 minutes at 6/10 records 450 arbitrary units. The display reports sample coverage. The athlete chooses their readiness preference. Match buffers, the template duration increments and the fourth-week deload are programming defaults that still need individual coaching review. [Saw et al., athlete self-report review](https://pubmed.ncbi.nlm.nih.gov/26423706/) · [Impellizzeri et al., soccer session RPE](https://pubmed.ncbi.nlm.nih.gov/15179175/) · [Soccer plyometric training review](https://pubmed.ncbi.nlm.nih.gov/31810063/)

**What would change at scale?** A single versioned JSON calendar per athlete makes multiweek edits atomic and keeps the V5 data shape easy to explain. It also means that simultaneous edits to unrelated weeks can conflict, and long histories increase response size. Preview caches and model-use limits currently live in one process. Normalize week and session records and add a shared expiring preview store when usage warrants it.

## Next milestones, in order

| Milestone | Deliverable | Acceptance check |
| --- | --- | --- |
| 1. Staging release | Deploy this source to a separate HTTPS host and staging Supabase project. Configure email, redirection, database access and optional model credentials. | Two real test accounts complete the whole flow. One cannot read or approve the other’s plan. An actual generated CM and CB session survives a reload, with exercises and audit history. Exercise backup and restore using synthetic records. |
| 2. Adaptive coaching | Save an athlete profile with primary/secondary role, dominant foot, equipment, availability, training history and goals. Suggest week-to-week progressions or substitutions using measured work and readiness history. | A CM preparing for trials and a CB returning from a congested fixture week receive meaningfully different, explained proposals. Missing measurements remain visible. A player can decline any adjustment. |
| 3. Soccer performance | Add repeatable field benchmarks and within-athlete trends for speed, endurance, technical accuracy and match minutes. Review role-specific exercise doses with a qualified soccer performance practitioner. Add true fixture transfers between calendar weeks. | A coach can trace a prescription to its inputs, view planned versus observed trends, and inspect every changed date before saving. |
| 4. Nutrition and recovery | Add food preferences, allergies and pre/post-session fueling and recovery suggestions, with source attribution. | A two-session training day, match day and rest day each receive appropriate timing and options. Advice distinguishes measured athlete inputs from assumptions. [UEFA football nutrition statement](https://pubmed.ncbi.nlm.nih.gov/33097528/) |
| 5. Public portfolio release | Add a synthetic demonstration athlete, monitoring, cost controls at the provider, account support, deletion/export and a recorded interview walkthrough. Introduce shared infrastructure if deploying more than one instance. | A visitor can use the demo without exposing personal records. Recovery from an expired preview, service interruption and concurrent browser edit is documented and tested in staging. |

**Current scope.** Each affected workout is moved within its own week. The engine chooses the nearest valid day with a deterministic tie-break and flags unresolved conflicts. It does not search every possible calendar permutation. Offline templates use role, level and goal with simple equipment options. Free-text notes and equipment are sent to the optional model. A production rollout or legacy import is a separate owner decision.
