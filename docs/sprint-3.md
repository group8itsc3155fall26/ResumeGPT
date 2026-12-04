# Sprint 3 — Implementation, Security, and Sprint Progress

Window: 15 November – 4 December 2026. Previous release: `v0.2.0-sprint2`.
Full security analysis: [security-analysis.md](security-analysis.md).
Backlog and progress evidence: GitHub issues #5, #6, #11–#15 on the `Sprint 3` milestone.

## 1. Implementation progress

| Work | Evidence | Status |
|---|---|---|
| First-time user walkthrough (Luke) | PR #10, commit `54beda0`, closes #5 | Merged 17 Nov |
| Resume tab is the landing page after login | `9ced170`, closes #6 | Done |
| API hardening: loopback bind, 4,000-character text cap, 10 drafts/minute limit | `0a85635`, closes #12 | Done, verified with curl |
| `tsc --noEmit` back to green (pre-existing widening bug in `Walkthrough.tsx`) | `270d604` | Done |
| Security analysis (McCumber's Cube, 6 concerns) | `docs/security-analysis.md`, closes #11 | Done |
| Origin allowlist, security headers, dev server bound to loopback | `src/server/security.ts`, `vite.config.ts`, closes #15 | Done, verified with curl |
| Real authentication and per-user sessions | issue #14 | Backlog, highest priority |
| HTTPS at the host, SameSite session cookie | part of issue #14 | Backlog |

Tests: `pnpm test` → **4 files, 11 tests passing** (6 before this sprint; the limiter, the text
cap and the origin check are covered by new tests). `pnpm lint` clean, `npx tsc -p tsconfig.json --noEmit`
clean, `pnpm build` succeeds.

Verified against a running API, not just in tests:

```
GET  /api/projects            → 200, 4 seeded projects
GET  http://<lan-ip>:3001/…   → connection refused   (was 200 before the bind change)
POST /api/projects (5k chars) → 400 "Project description must be 4,000 characters or fewer."
POST /api/resumes/generate ×11→ 10 × 503 (no key locally), then 429 "Too many resume drafts…"
POST → GET → DELETE project   → 201, listed, 204; count back to the 4 seed rows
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

## 4. Sprint reflection

What went well: the security pass found a hole that was real and reproducible — an
unauthenticated API answering `200` to the whole wifi — and closed it with a one-line change
that was verified from a second host. Two new tests cover logic that used to be untested.

What needs improvement: almost all Sprint 3 work landed on the last day, which is exactly what
the burndown chart now shows; scrum evidence (issues, assignments) was created at the same
time as the code instead of before it. No teammate commits landed in this window beyond the
walkthrough merge, so the contribution graph for the sprint is thin.

What we learned: McCumber's Cube is useful as a checklist that forces "where" (storage,
transmission, processing) to be answered separately from "what" (confidentiality, integrity,
availability); the LAN exposure was only visible once we asked about transmission. And a
worker's self-report is not evidence — every claim above has a command behind it.

## 5. Next steps

1. #14 — replace the demo user with password hashing and a session cookie (unblocks every
   other access-control question, and the SameSite flag that goes with it).
2. #1 — new-project form: dropdown for project type so school details are optional.
3. #4 — shareable project links (needs an unguessable token, not a sequential id).
4. Keep the burndown honest: close issues when the work lands, not when the sprint ends.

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

Re-checked and confirmed as written: no authentication (any caller is the demo user), the login
form never verifies a password, ownership filters exist in the data layer but are bypassed by
the constant user id, the 4,000-character cap is exact at the boundary, the 11th draft in a
minute is rejected, model output is validated against the database, and no key exists in git
history. The full table is in `docs/security-analysis.md` ("Verification log").

What this did not test: a live Gemini call (no key on this machine), so prompt injection is
verified at the output boundary and by unit test only, not end to end against the model.

## Burndown

Scope: the seven issues worked in this window (#5, #6, #11, #12, #13, #14, #15). Open backlog
items from earlier sprints (#1, #4) were not planned and are excluded.

![Sprint 3 burndown](sprint-3-burndown.svg)

| Date | Closed that day | Remaining |
|---|---|---|
| 15 Nov (start) | — | 7 |
| 17 Nov | #5 walkthrough merged | 6 |
| 4 Dec | #6, #11, #12, #13, #15 | 1 (#14 carried to the next sprint) |

The flat middle is the honest part: no issues were closed between 17 November and 4 December.

## AI assistance

The security analysis and this document were drafted with an AI assistant and then checked
against the repository and a running instance. Every code change in the sprint was verified
with the commands quoted above; anything not reproducible was removed rather than kept.
