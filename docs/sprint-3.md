# Sprint 3 — Implementation, Security, and Sprint Progress

Window: 15 November – 7 December 2026. Releases: `v0.2.0-sprint2` (previous) and
`v0.3.0-sprint3` (this sprint).
Full security analysis: [security-analysis.md](security-analysis.md) — written against this
branch, re-verified 8 December 2026 on `main` at `5e0a330`.
QA and security pass: [qa-sprint3.md](qa-sprint3.md).
Backlog and progress evidence: GitHub issues #5, #6, #11–#15 on the `Sprint 3` milestone, the
[project board](https://github.com/orgs/group8itsc3155fall26/projects/1), and §7–§8 below.

Submissions: [repository](https://github.com/group8itsc3155fall26/ResumeGPT) ·
[release v0.3.0-sprint3](https://github.com/group8itsc3155fall26/ResumeGPT/releases/tag/v0.3.0-sprint3) ·
[project board](https://github.com/orgs/group8itsc3155fall26/projects/1) · this document.

## Deliverables map

| Rubric deliverable | Pts | Evidence | Issues |
|---|---|---|---|
| 1. Security analysis (McCumber's Cube) | 20 | `docs/security-analysis.md`: seven concerns, dimensions, severity, mitigation + status, verification log | #11 |
| 2. Implementation progress | 40 | Scoped sessions, API hardening, walkthrough merge, resume export, Canvas removal, tests + live curl (§1), setup verified on a clean clone (§1a), per-member contributions (§8) | #12, #15, #23 |
| 3. Sprint management | 20 | Burndown from real close dates; backlog and priorities; [project board](https://github.com/orgs/group8itsc3155fall26/projects/1) with 17 issues in Done and Todo columns | #13 |
| 4. Sprint documentation | 20 | This document | #13 |

AI assistance is disclosed at the end of this document, as the course requires.

## 1. Implementation progress

| Work | Evidence | Status |
|---|---|---|
| First-time user walkthrough (Luke) | PR #10, commit `54beda0`, closes #5 | Merged 17 Nov |
| Resume tab is the landing page after login | `9ced170`, closes #6 | Done |
| API hardening: loopback bind, 4,000-character text cap, 10 drafts/minute limit | `0a85635`, closes #12 | Done, verified with curl |
| `tsc --noEmit` back to green (pre-existing widening bug in `Walkthrough.tsx`) | `270d604` | Done |
| Security analysis (McCumber's Cube, 7 concerns) | `docs/security-analysis.md`, closes #11 | Done, re-verified on this branch |
| Origin allowlist, security headers, dev server bound to loopback | `src/server/security.ts`, `vite.config.ts`, closes #15 | Done, verified with curl |
| Student profiles, per-student scoping, persisted resume bullets with source badges | `92e3b42`, `22d4d68`; `src/server/users.ts`, `src/api.ts`, `src/lib/resumeBullets.ts` | Done, covered by `tests/users.test.ts` |
| Student-profiles migration rebuilt so it applies to an existing `dev.db` | `0b348f2`, `prisma/migrations/20261116090000_student_profiles_and_traceable_bullets/` | Done, verified on a database at the previous migration |
| Sprint 3 QA pass: 14 user flows, scripted security sweep, seven findings filed | `f5b5569`, `docs/qa-sprint3.md` | Done, findings are #16–#22 |
| Resume export to PDF (print sheet, Export action in the resume library) | `0e68620`, `src/App.tsx`, `src/index.css` | Done, verified by rendering the print output |
| Resume library and save fixes: draft appears without a reload, Export prints the saved edits, skill selection resets | `1e27c7a`, `src/App.tsx` | Done, merged from `fix-resume-library-and-skills` |
| Canvas extension and mock coursework import removed; seed is self-directed projects only | `1702edc`, closes #23 | Done, code and docs |
| Coursework wording dropped from the app, and unknown `/api` paths answer JSON | `056cbed`, closes #22 | Done, after the tag |
| `main` merged into this branch (walkthrough, security patches, Sprint 3 docs) | `4ce52eb` | Done, all checks green |
| Real authentication (passwords, session cookie) | issue #14 | Backlog, highest priority |
| HTTPS at the host, SameSite session cookie | part of issue #14 | Backlog |

Tests: `npx vitest run` → **5 files, 16 tests passing** (6 before this sprint; the limiter, the
text cap, the origin check, profile creation and resume ownership are covered by new tests).
`npx oxlint src server tests` clean, `npx tsc --noEmit` clean, `npx vite build` succeeds.

Re-run 8 December 2026 on `main` at `1702edc`, after the export sheet and the merge of
`fix-resume-library-and-skills`: same results, 16/16, no failures. `npx prisma migrate status`
reports the schema up to date with all three migrations applied.

Verified against a running API, not just in tests:

```
GET  /api/projects                          → 401 without a session (was 200 for everyone)
GET  /api/projects (x-student-id: 1)        → 200, that student's 4 projects
GET  /api/projects (x-student-id: 99)       → 401, stale session refused
GET  /api/projects (Origin: evil.example)   → 403
GET  http://<lan-ip>:3001/…                 → connection refused (was 200 before the bind change)
POST /api/projects (4,001 chars)            → 400 "Project description must be 4,000 characters or fewer."
POST /api/resumes/generate ×12              → 9 × 503 (no key locally), then 429 "Too many resume drafts…"
POST → GET → DELETE project                 → 201, listed, 204; count back to the 4 seed rows
```

Resume export was verified against the running app, not just by reading the code: the print output
was rendered headlessly (`Page.printToPDF`, which applies the same `@media print` rules the print
dialog uses) for both resume shapes — an AI draft with a skills list and two project sections, and a
hand-built resume with three bullets — and produced one page each with the student's name, major,
college, class standing, the skills/projects, and no app chrome (nav, buttons, walkthrough overlay).
Two defects were found and fixed while doing it: the walkthrough portal printed over the resume, and
the shell's `min-height: 100vh` plus `zoom` pushed an empty second page. Export has no unit test —
the repo has no component-test harness — so the rendered print output above is the evidence.

Work in progress at the close: none. Nothing was half-merged or left behind a flag. #23 (Canvas
removal) was still outstanding when the tag was first cut and landed the same day (`1702edc`); #14
authentication was never started, and §4a records it as a limitation rather than as a partial
feature.

## 1a. Setup and running it

Verified on a fresh clone of `main` at `5e0a330` on 8 December 2026: migrations applied to an
empty database, the seed created 4 projects and 2 resumes, tests ran 5 files / 16 passing, lint and
`tsc` were clean, the build succeeded, and every check below returned the status code stated. The
export sheet and the Canvas removal (`0e68620`, `1702edc`) landed after that run; the seed still
creates 4 self-directed projects and 2 resumes, and §1 re-runs the checks on the merged `main`.

Prerequisites: Node 20.6+ (the API reads `.env` with `process.loadEnvFile`), pnpm 10, git. No
database server — the database is the file `prisma/dev.db`.

```bash
git clone git@github.com:group8itsc3155fall26/ResumeGPT.git
cd ResumeGPT
pnpm install
cp .env.example .env                     # placeholders are enough; no API key needed to run
npx prisma generate                      # required on a fresh clone - install does not build the client
npx prisma migrate deploy                # the three committed migrations
npx tsx --env-file=.env prisma/seed.ts   # demo student, 4 projects, 2 resumes
npx tsx server/index.ts                  # terminal 1 - data API on http://127.0.0.1:3001
pnpm dev                                 # terminal 2 - UI on http://localhost:8443
```

Open http://localhost:8443 and press **Continue as Demo Student** (it creates the demo profile on a
fresh database). The Resume tab is the landing page after sign-in.

Verify the install:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3001/api/projects                      # 401 - no session
curl -s -H 'x-student-id: 1' http://127.0.0.1:3001/api/projects | head -c 120                     # JSON array of 4 projects
curl -s -o /dev/null -w '%{http_code}\n' -H 'x-student-id: 1' http://localhost:8443/api/projects  # 200 - through the dev proxy
pnpm test && pnpm lint && npx tsc --noEmit && pnpm build                                         # 16 tests, clean, clean, built
```

Notes and the failures seen in practice:

| Symptom | Cause and fix |
|---|---|
| `does not provide an export named 'PrismaClient'` | `npx prisma generate` was skipped — run it between install and seed |
| `Environment variable not found: DATABASE_URL` | `tsx` does not read `.env` — keep `--env-file=.env`, or use `pnpm db:seed` |
| `502` from `/api` in the UI | the API is not running, or not on 3001; the Vite proxy target is fixed to that port |
| `EADDRINUSE :3001` | an older clone's server is still up — `lsof -nP -iTCP:3001 -sTCP:LISTEN`, then kill it |
| Empty project list | the seed did not run — `npx tsx --env-file=.env prisma/seed.ts` |

No `GEMINI_API_KEY` is required: `POST /api/resumes/generate` answers `503` without one and the UI
falls back to a deterministic offline draft and says so. Windows users run the same commands in Git
Bash or WSL; the commands assume a POSIX shell.

Re-ran this block on 8 December 2026 against `main` at `5e0a330`: same codes. A valid generation
payload with no key answers `503` ("add GEMINI_API_KEY to the .env file"), and the 11th generation
call inside a minute answers `429`. The Vite proxy path answers the same as the API directly
(`401` / `200` / `403` for no session, student 1, foreign origin).

### One-paste setup prompt for an AI assistant

Jarrelle wrote this for the README ("One-paste setup prompt for an AI assistant") so a teammate, or
a grader, can hand the whole setup to any coding assistant instead of typing eight commands. It is
repeated here because it is part of the onboarding deliverable, and it is kept identical to the
README — both carry the `prisma generate` step and the `--env-file` flag that the first version
lacked, and the verification curl carries the session header, because without it the API answers
`401` by design.

```
I'm setting up the ResumeGPT project at this repo root (React 19 + Vite +
TypeScript, pnpm, SQLite via Prisma, Express data API). Do exactly this and
nothing else:
1. Run `pnpm install`.
2. If .env does not exist, copy .env.example to .env (placeholders are fine
   for SQLite: DATABASE_URL="file:./dev.db").
3. Run `npx prisma generate`, then `npx prisma migrate dev` to build my local database from the committed
   migrations in prisma/migrations/. Do not edit prisma/schema.prisma.
4. Run `npx tsx --env-file=.env prisma/seed.ts` to load sample data.
5. Start `npx tsx server/index.ts` (API on :3001) in the background.
6. Verify: `curl -H 'x-student-id: 1' http://localhost:3001/api/projects`
   returns a JSON array (without that header the API answers 401, which is
   expected). Also run `pnpm test` and `pnpm lint` — both must pass.
7. Do not create, request, or paste a Gemini API key. Tell me to add my own
   GEMINI_API_KEY to .env (see the README's "Gemini API key" section) and
   restart the API.
Report each command's exit code. Do not commit or push anything, do not
create new files, and do not modify docs/ or prisma/.
```

## 2. Technical challenges

**The seed script silently depended on the shell.** `npx tsx prisma/seed.ts` fails with
`Environment variable not found: DATABASE_URL`, because Prisma's CLI loads `.env` and `tsx`
does not. The README told teammates to run exactly that command. Fixed in the README:
`npx tsx --env-file=.env prisma/seed.ts`.

**A 20-day-old API process made verification lie.** After binding the API to `127.0.0.1`, a
LAN request still returned `200`. `lsof -iTCP:3001` showed a second listener on `*:3001` — an
old server started from a different clone (`~/group8/ResumeGPT`) that had never been stopped.
Both processes were happy because one held the wildcard IPv6 address. The lesson is recorded
here because it will bite again: check the listener, not just the response code, before
trusting a curl result.

**`tsc` was already red.** `getTooltipLayout` built its candidate list as
`const positions: TooltipPosition[] = [...].filter(...)`; the array literal widened to
`string[]`, so the annotation failed. Fixed by typing the literal and filtering afterwards.

**The rate limiter is per process.** Counters live in a `Map` in one Node process, so the limit
resets on restart and does not apply across instances. That is correct for a single dev API;
the upgrade path is a comment in `src/server/rateLimit.ts`.

**Merging two sprints of work in one evening.** This branch added student profiles and scoped
sessions while `main` was adding the walkthrough and the security patches, so the merge hit five
conflicting files. Two of them mattered: `main`'s walkthrough targets element ids that did not
exist on this branch's app shell, and `main`'s API still passed the constant demo user into every
route. The conflicts were resolved by porting the walkthrough hooks and anchors onto this
branch's shell and by keeping scoped sessions everywhere, then re-running `tsc`, the tests, the
linter and the build before committing the merge.

## 3. Engineering decisions

- **Bind to loopback instead of building auth in this sprint.** The security analysis ranks
  missing authentication as the top concern, but a real fix needs a password column and a
  shared migration — not something to land days before the sprint ends. Binding to `127.0.0.1`
  removes the *network* exposure in one line while the Vite proxy keeps working, and #14 keeps
  the real fix on the board.
- **A 12-line limiter instead of `express-rate-limit`.** One endpoint needs one fixed window;
  adding a dependency for that would outlive its usefulness. The known limit (single instance)
  is written in the code where the next person will read it.
- **One cap inside `requireText`, not five caps in five routes.** Every text field already
  funnels through that function, so the trust boundary stays in one place.
- **Validate the model's output against the database rather than trusting its schema.** This
  is what keeps prompt injection low-severity: Gemini cannot introduce a project id or a skill
  that the student does not already have.
- **A student id in a header, not a password, for the prototype session.** The alternative was
  either keeping `main`'s single shared user (which makes every access-control question
  unanswerable) or half-building authentication days before the deadline. The header gives real
  per-student scoping in one middleware while leaving identity unverified — a gap this document
  and the security analysis both name explicitly rather than hide, and the reason #14 stays the
  top backlog item.

## 4. Sprint reflection

What went well: the security pass found a hole that was real and reproducible — an
unauthenticated API answering `200` to the whole wifi — and closed it with a one-line change
that was verified from a second host. Two new tests cover logic that used to be untested.

What needs improvement: almost all Sprint 3 work landed on the last day, which is exactly what
the burndown chart now shows; scrum evidence (issues, assignments) was created at the same
time as the code instead of before it. Teammate commits cluster in the first three days — Zeke's
Gemini work and sign-up fields, Jarrelle's profiles and scoping, Luke's walkthrough — and then
nothing lands until 4 December, so the contribution graph has a three-week hole in the middle.

What we learned: McCumber's Cube is useful as a checklist that forces "where" (storage,
transmission, processing) to be answered separately from "what" (confidentiality, integrity,
availability); the LAN exposure was only visible once we asked about transmission. And a
worker's self-report is not evidence — every claim above has a command behind it.

## 4a. Known limitations and how each one gets fixed

Everything below is a real limitation of the tagged code, not a future feature; each row names the
change that closes it.

| Limitation | Impact | Fix | Issue |
|---|---|---|---|
| No authentication — whoever sends `x-student-id: N` acts as student N | Anyone can read or change any student's data | Add `passwordHash` (Node's `crypto.scrypt`, no new dependency), verify it on login, issue a signed `httpOnly` `SameSite=Strict` cookie, resolve the student from that cookie, delete the header; HTTPS at the host ships in the same change | #14 |
| Login reveals whether a username exists and returns profile PII | User enumeration | One generic "Invalid username or password" for both branches, hash-compare even when the username is unknown, return the profile only after a successful verify | #20 |
| Profile creation is unauthenticated and unthrottled | Anyone can create profiles | Require a session or invite code and run the existing `createRateLimiter` on `POST /api/students` | #19 |
| Deletes are instant and irreversible | A mis-click destroys a saved resume | Confirm step in the UI plus `deletedAt` on `Project` and `Resume`, with every query filtering `deletedAt: null` | #16 |
| The first-run tour overrides the Resume landing page | Users land on the tour instead of their work | Store `tourSeen` on the student and auto-start the tour only while it is unset | #17 |
| Unknown `/api` routes return Express HTML (reproduced 8 Dec: `Cannot GET /api/…`) | A JSON client receives HTML and fails to parse it | A JSON 404 handler mounted after the routes plus a JSON error handler; fixed on `main` in `056cbed`, so this tag still has the HTML page | #22 |
| The rate limiter keeps counters in one process and, on loopback, sees one client address | Limits reset on restart and do not apply across instances | Move the counters into a shared store (a SQLite table is enough at this scale) keyed on the session id once #14 lands; one process is the correct scope until then | — |
| 11 dependency advisories (5 high, 5 moderate, 1 low) | Supply-chain exposure | `pnpm update` the flagged packages (`vite` 8.0.5 and the transitive ones), re-run test / lint / `tsc` / build, and enable Dependabot | #21 |
| The contribution graph for 15 Nov – 7 Dec is thin | 5 rubric points at risk | §8 lists each member's commits and PRs with links; @amart218-art still has no in-window commit, which is the gap §8 states | — |

## 5. Next steps

Sprint 3 is the last sprint in the course, so this is not a plan for a later sprint: it is what
remains undone in the delivered app, in priority order, and it is what §4a records as limitations.

1. #14 — replace the demo user with password hashing and a session cookie (unblocks every
   other access-control question, and the SameSite flag that goes with it).
2. #1 — new-project form: dropdown for project type so school details are optional.
3. #26 — project dates: the add-project form has no start or end date and hardcodes `Fall 2026`,
   so the project card and the exported resume show no date range.
4. #4 — shareable project links (needs an unguessable token, not a sequential id).
5. Keep the burndown honest: close issues when the work lands, not when the sprint ends.

## 6. Verification after the release

Every finding was re-run against a live server after the tag was cut, which changed two of them.

**The loopback bind was not enough.** With the API on `127.0.0.1`, the Vite dev server still
bound `0.0.0.0:8443` and proxied `/api`, so a LAN client still got `200` and the full project
list. The fix is two-part: the dev server now defaults to `127.0.0.1`, and the API refuses any
foreign `Origin` with `403`, so the proxy path is closed even if someone re-opens the host.

**The origin finding was worse than "potential".** A `POST` carrying `Origin: http://evil.example`
was accepted and wrote a row — the server never checked. A browser would have blocked reading the
response and a cross-site JSON `POST` would have failed its preflight, but that protection came
from the *absence* of a CORS policy, not from a decision in our code. Both are now explicit:
no `Access-Control-Allow-*` headers are ever emitted, and a foreign origin gets `403`.

Re-checked on this branch and confirmed as written: there is still no authentication — whoever
sends `x-student-id: N` acts as student N, and login resolves a profile from a username with no
password anywhere in the schema; anonymous calls get `401` and unknown ids get `401`; the
ownership filters in the data layer now do real work because the id is per request;
the 4,000-character cap is exact at the boundary; the 10th draft in a minute is rejected; model
output is validated against the database; and no key exists in git history. The full table is in
`docs/security-analysis.md` ("Verification log").

What this did not test: a live Gemini call (no key on this machine), so prompt injection is
verified at the output boundary and by unit test only, not end to end against the model.

## 7. Sprint backlog and priorities

Sprint 3 work, by column. The [project board](https://github.com/orgs/group8itsc3155fall26/projects/1)
carries the same work in its Status field: **Done** (#5, #6, #11, #12, #13, #15, #22, #23) and
**Todo**, which is this table's Backlog column (#1, #4, #14, #16–#21). The board is
linked to the repository and holds 17 issues (8 Done, 9 Todo); its default view is a table, and a
board layout is one click in the UI because the Projects v2 API does not expose view creation. #26
was filed on 8 December, after that snapshot, so it is in the table but not on the board.

| Column | Issue | Work | Owner |
|---|---|---|---|
| Done | #5 | First-time user walkthrough (PR #10) | Luke |
| Done | #6 | Resume tab is the landing page | Austin |
| Done | #11 | Security analysis (McCumber's Cube) | Austin |
| Done | #12 | API hardening: loopback bind, text cap, draft limit | Austin |
| Done | #13 | Sprint documentation and burndown | Austin |
| Done | #15 | Origin allowlist and security headers | Austin |
| Backlog | #14 | Real authentication: password hash, session cookie | Austin |
| Backlog | #19 | Profile creation is unauthenticated and unthrottled | Austin |
| Backlog | #20 | Login enumerates usernames and returns profile PII | Austin |
| Backlog | #16 | Delete is instant and irreversible | Austin |
| Backlog | #17 | First-run tour overrides the Resume landing page | Austin |
| Backlog | #18 | Empty username shows the character-rule error | Austin |
| Backlog | #21 | Dependency advisories (vite and transitive) | Austin |
| Backlog | #26 | Projects have no place to enter dates | unassigned |
| Done | #22 | Unknown `/api` route returns HTML — fixed on `main` after the tag (`056cbed`) | Austin |
| Done | #23 | Remove the Canvas extension and the mock coursework import | Zeke |

Priority order, and why: **#14 first** — it is the only item that turns the identity header into a
real session, and it unblocks the `SameSite` cookie and the limiter keyed on a session id.
**Then #19 and #20**, both authentication-adjacent and cheap once #14 exists. **Then #16–#18**,
UX and data-loss fixes. **Then #21**, supply chain. **#22 and #23 landed on
8 December** (`1702edc`, `056cbed`), so both are in Done. Sprint 3 is the last sprint in the course, so everything
below Done is recorded as a limitation of the delivered app rather than as work for a later sprint.

The `Sprint 3` milestone is open only for #14, which stays the highest-priority backlog item: there
is no later sprint to carry it into, so it is a known limitation of what was delivered. Issues
#16–#22 were filed on 7 December by the QA pass, not planned at the start, which is why they sit in
the backlog rather than in the burndown. An assignee on a backlog row means the person who filed it
and will pick it up — nothing below Done is in progress.

## 8. Individual contributions

Commits inside the window (15 Nov – 7 Dec), by GitHub account. `git shortlog -sne --since=2026-11-15`
and the repository graph produce this table.

| Member | Commits in window | What landed | Issue refs |
|---|---|---|---|
| Austin Froelich (@ajfroelich) | 10: `0a85635` `9ced170` `270d604` `4ee0292` `f037efa` `7484f77` `ca16a30` `664acb7` `0b348f2` `f5b5569` | API hardening (bind, cap, limiter), Resume landing, `tsc` fix, McCumber analysis, origin/proxy fix, burndown, migration fix, QA pass | #6, #11, #12, #13, #15 |
| Jarrelle Moten (@jmoten2) | 5: `92e3b42` `be27a95` `22d4d68` `4ce52eb` `d0c9fa9` | Student profiles and per-student scoping, persisted resume bullets with source badges, Gemini drafting integration, `main` merge, doc alignment | #3 |
| Zeke (@zeke75895) | 6: `001bd0b` `9467429` `c96fd30` `480a0d8` `b5801a6` `28ed15f` | Gemini resume generation, case-insensitive skills, sign-up fields (name, major, graduation year), hero layout, README key setup | none referenced |
| Luke Johnson (@Luke-Johnson-dev) | 2: `54beda0` `d6de255`, plus PR #10 | First-run walkthrough and bug fixes, merged 17 Nov | #5 |
| @amart218-art | none | One README edit (`cea056f`, 14 Nov) before the window opened | none |

Work that left no commit: the QA pass on 7 December (14 flows plus a scripted security sweep,
written up in `docs/qa-sprint3.md`), the migration check against a database at the previous
migration, and the demo walkthrough. PR #10 has no recorded review; the walkthrough was reviewed
in conversation and merged by its author, which the repository shows and this document does not
pretend otherwise.

Gaps, stated rather than hidden: @amart218-art has no commit or reviewed PR inside the window, so
the first requirement — every member with a commit or reviewed PR in the sprint — is not met by all
five members. Zeke's and Jarrelle's commits carry no `Closes #N` trailer; the issue links in the
table come from the pull request and the sprint notes, not from the commit messages. Austin's last
two commits (`198f413`, `5e0a330`) are dated 8 December, after the window closed, and are the
rubric-to-issue mapping and the setup fixes. Zeke also added `1e27c7a` (resume library and save
fixes) and `1702edc` (Canvas removal, #23) on 8 December, after the window.

## Burndown

Scope: the seven issues worked in this window (#5, #6, #11, #12, #13, #14, #15). Open backlog
items from earlier sprints (#1, #4) were not planned and are excluded.

![Sprint 3 burndown](sprint-3-burndown.svg)

| Date | Closed that day | Remaining |
|---|---|---|
| 15 Nov (start) | — | 7 |
| 17 Nov | #5 walkthrough merged | 6 |
| 4 Dec | #6, #11, #12, #13, #15 | 1 (#14 not done; still open) |
| 7 Dec | — (branch merged with `main`; no issues closed) | 1 (#14) |

The flat middle is the honest part: no issues were closed between 17 November and 4 December.
The same is true of 5–7 December, which went into merging `main` into this branch and re-running
every check; the chart ends flat at 1 because #14 is still open. The scrum-mapping work — board,
backlog table, contribution table — was done on 8 December, after the window closed, so it is not
part of this scope. #23 closed on 8 December as well, outside this scope, so it is not in the chart
either.

## AI assistance

The security analysis and this document were drafted with an AI assistant and then checked
against the repository and a running instance. Every code change in the sprint was verified
with the commands quoted above; anything not reproducible was removed rather than kept.

What the assistant did: drafted the concern list, suggested the loopback bind and the origin
allowlist, and wrote the first version of these documents. What we did: chose the SQLite schema
and its migrations, decided to scope every query by `userId` instead of keeping one demo user,
built the profile and resume flows, wrote the tests, and re-ran every command in this document
ourselves on this branch. Where the first draft was wrong, it was corrected rather than kept —
the version of the analysis written against `main` claimed every request was served as user 1,
which stopped being true once the demo-user constant was removed.
