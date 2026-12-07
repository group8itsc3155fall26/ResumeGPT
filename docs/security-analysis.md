# Sprint 3 — Security Analysis (McCumber's Cube)

Scope: the code on `rells-branch` as of commit `4ce52eb`, which merges `main` at `664acb7`.
That covers the Express data API (`server/index.ts`), the data-access layer (`src/server/`),
the React client (`src/App.tsx`, `src/api.ts`) and the Prisma schema. Every concern below is
tied to a file and a line in this repository, so it can be re-checked by anyone on the team.

Two notes on scope. First, this branch is not `main`: `main` serves every request as one
hardcoded `DEMO_USER_ID`, while this branch replaces that constant with student profiles and a
per-request student id, so the access-control findings below are different from `main`'s and
replace the earlier version of this document. Second, concerns are labelled **observed**
(reproduced against a running instance) or **potential** (a real risk in the current design
that has not been exploited here).

AI assistance: the concern list was drafted with an AI assistant, then each concern was
checked line by line against the code and re-run against a live API on 7 December 2026. Every
curl result in the verification log was produced locally; anything that could not be reproduced
was deleted rather than kept.

## Summary

| Component | Security Concern | McCumber's Cube Dimensions | Evidence / Impact | Mitigation | Priority | Status |
|---|---|---|---|---|---|---|
| Session handling (`server/index.ts:43-53`) + all `/api/*` routes | The session is an unverified claim of identity, not authentication: whoever sends `x-student-id: N` *is* student N | Confidentiality, Integrity · Storage, Transmission, Processing · Technology, Policies | `currentStudent()` trusts the header as-is (`server/index.ts:45`). Observed: `curl -H 'x-student-id: 1'` with no cookie, token or password returns `200` and the demo student's 4 projects. Any integer is accepted, so ids are enumerable. `POST /api/auth/login` (`server/index.ts:69`) looks a profile up by username only (`users.ts:79`); there is no password column in `prisma/schema.prisma` | Hashed password + signed httpOnly session cookie, id resolved server-side in one middleware (backlog #14) | High | Partially mitigated — every query is scoped to the claimed student and anonymous calls get `401`, so accidental cross-user access is gone; the identity itself is still unverified |
| `POST /api/students` (`server/index.ts:65`) | Unauthenticated, unthrottled profile creation | Availability, Integrity · Storage, Processing · Technology | No session required and no limiter on this route, so one loop can create unlimited `User` rows, and a `409` vs `404` answer reveals which usernames exist | Require a session (or invite code) and apply the same fixed-window limiter used for drafts | Medium | Not implemented — backlog |
| Data API (`server/index.ts:167`) | Unauthenticated API was reachable from the whole network | Confidentiality · Transmission · Technology | `app.listen(port)` bound every interface, and the Vite dev server bound `0.0.0.0:8443` and proxied `/api`. Observed before the fix: `curl http://<lan-ip>:3001/api/projects` returned `200` with the full project list | Bind the API to `127.0.0.1` and the Vite dev server to `127.0.0.1` (#12, #15) | High | Implemented — `netstat` shows the only listener is `127.0.0.1:3001` |
| `POST /api/resumes/generate` (`server/index.ts:114`) | No rate limit on an endpoint that spends money and quota | Availability, Integrity · Processing · Technology | Each call performs a Gemini request plus a database insert. With no limiter, a loop exhausts the free-tier quota and blocks every legitimate draft, and grows the resume table without bound | Per-client fixed-window limiter, 10 drafts/minute, `429` with a readable message (#12) | High | Implemented — verified 9 × `503` then `429` on calls 10-12 |
| Project, student and resume text fields | Unbounded input length | Integrity · Storage · Technology | `requireText` (`src/server/db.ts:115`) trims input; the only maximum is the 4,000-character cap added in `db.ts:112`, applied to every field that funnels through it. Before that, one 100 kB request (the `express.json` default) stored a 100 kB row and every list render paid for it | Keep the single 4,000-character cap inside `requireText` rather than per route (#12) | Medium | Implemented — verified `400` at 4,001 characters |
| Data API + future session cookie | No origin restriction, no security headers, no CSRF protection | Integrity, Confidentiality · Transmission · Technology, Policies | No CORS policy, no `helmet`, no origin check on state-changing routes. Now that requests carry an identity header, a foreign page must not be able to drive them; a cookie-based session (#14) would make every `POST`/`PATCH`/`DELETE` CSRF-able without a `SameSite` flag | Origin allowlist + security headers in `src/server/security.ts` (#15); `SameSite` cookie when #14 lands | Medium | Implemented for the API — 5 headers on every response, foreign origin `403`; cookie flag pending with #14 |
| `src/server/resumeDraft.ts` (Gemini prompt) | Prompt injection through project text | Integrity · Processing · Technology, Education | Project titles and descriptions are student-controlled and interpolated into the prompt. Mitigated in depth: the system instruction marks the data as data, and `toResumeContent` (`resumeDraft.ts:82`) keeps only project ids and skills that exist in the database. Impact is limited to the student's own draft | Keep the output-validation step; never trust model fields as data (already in place) | Low | Mitigated by output validation |

## Detail

### 1. The session is an unverified identity claim (observed, High)

This branch replaced `main`'s constant user with real per-student scoping. `currentStudent()`
(`server/index.ts:45-53`) reads `x-student-id`, requires a positive integer, and resolves it
with `getStudent()` (`users.ts:87`), which answers `401` when the id no longer exists. Every
route then passes that id into the data layer, and the data layer filters on it
(`projects.ts:37-38` lists `where: { userId }`; `projects.ts:66-67` deletes with `{ id, userId }`,
so one student cannot delete another's row even with a guessed project id).

What is missing is the *verification* of the claim. The header is chosen by the client
(`src/api.ts:79`) and stored in `localStorage` under `resumegptStudent` (`src/api.ts:67`), so it
is a bearer value: anyone who sends `x-student-id: 1` acts as the demo student, and ids are
small sequential integers, so the whole user table is enumerable. `POST /api/auth/login`
(`server/index.ts:69`) resolves a profile from a **username alone** (`users.ts:79`) and the
schema has no password column at all — the sign-in screen says so in plain words
(`src/App.tsx:958`: "this build keeps a student id on your device, not a password"). Login is
therefore identification, not authentication.

*Cube:* confidentiality and integrity of every stored project and resume — at rest (the claim
lives in browser storage), in flight (a header is enough), and while the server decides who is
asking (no verification step at all). The missing safeguard is technical; the missing practice
is a rule that no feature may ship behind an identity the server does not verify.

*Consequence:* one student can read, edit and delete another student's work by changing one
integer. The scoping prevents this happening by accident and prevents one student's dashboard
from showing another's rows — it does not prevent it happening on purpose. Severity stays High
for that reason.

*Mitigation:* hash passwords (bcrypt/argon2), store the id in a signed `httpOnly` cookie with
`SameSite`, resolve the student from the cookie in one middleware, and drop the header entirely.
Tracked as backlog issue #14; it needs a schema migration the whole team shares, which is why it
was not started inside this sprint. Until then the blast radius is one developer machine,
because the API only listens on `127.0.0.1` (concern 3).

### 2. Unauthenticated, unthrottled profile creation (observed, Medium)

`POST /api/students` (`server/index.ts:65`) is the one write route that does not call
`currentStudent()`, by design — it is how the first profile is created. It has no limiter,
so a loop creates `User` rows until the disk fills, and its error behaviour distinguishes a
taken username (`409 ConflictError`) from a fresh one (`201`), which turns it into a username
enumeration oracle.

*Cube:* availability (storage and table growth), integrity of the user table; storage and
processing stages; technical safeguard.

*Consequence:* low on a loopback-only dev API, but it is the kind of route that becomes a real
abuse vector the moment the app is hosted, and the fix belongs in the same change as #14.

*Mitigation:* require a session or an invite code for profile creation and apply
`createRateLimiter` to the route. Not implemented — added to the backlog rather than fixed
now, because it is cheaper to do once real sessions exist.

### 3. Unauthenticated API reachable from the network (observed, High, fixed)

`app.listen(port)` with no host argument binds `0.0.0.0`. Combined with concern 1 — where a
header alone grants access — anyone on the same wifi could read and delete every row.
Reproduced before the fix:

```
$ curl -s -o /dev/null -w '%{http_code}' http://100.70.115.139:3001/api/projects
200
```

*Cube:* confidentiality in transmission; technical safeguard.

*Mitigation, first layer:* `server/index.ts:167` binds `127.0.0.1`, which keeps the Vite proxy
working (the proxy runs on the same machine) while refusing direct network access. The same
request now returns `000` (connection refused), and `netstat -ano | grep :3001` shows a single
listener on `127.0.0.1:3001`.

*Second hole, found while verifying the first:* binding the API was not enough. The Vite dev
server still bound `0.0.0.0:8443` and proxied `/api`, so a LAN client reached the same data
through the proxy:

```
$ curl -s -o /dev/null -w '%{http_code}' http://100.70.115.139:8443/api/projects
200        # full project list, served by the proxied API
```

*Mitigation, second layer:* `vite.config.ts` now defaults to `127.0.0.1` (an env variable still
opts back in for a hosted preview), and `src/server/security.ts` refuses any API call whose
`Origin` is not this machine, so even a proxied call from another origin gets `403`. Verified
on this branch: LAN access to `:3001` and `:8443` is refused, a foreign `Origin` gets `403`, and
`http://localhost:8443/api/projects` still works.

### 4. No rate limit on AI generation (observed, High, fixed)

`POST /api/resumes/generate` calls Gemini and inserts a resume row on every request. With no
limiter, a simple loop consumes the whole free-tier quota — a denial of service against every
other user, plus unbounded rows.

*Cube:* availability (quota is the scarce resource) and integrity (unbounded rows); processing
stage; technical safeguard.

*Mitigation:* `createRateLimiter(10, 60_000)` (`server/index.ts:55`), keyed on `req.ip` and
checked at `server/index.ts:114` before the Gemini call. Verified on this branch: 9 calls
returned `503` (no key configured locally), and calls 10-12 returned
`429 {"error":"Too many resume drafts. Wait a minute and try again."}`.

Known limits, recorded in the code: counters live in one process, so the limit is per instance
and resets on restart; and because only loopback can reach the API, every call carries the same
client address, which makes the per-client limit effectively a global one. That is the right
behaviour for a single-machine dev API and must move to a shared store keyed on a real client
identity if the API is ever exposed.

### 5. Unbounded input length (observed, Medium, fixed)

`requireText` (`src/server/db.ts:115`) rejected empty strings but accepted any length until the
cap was added. With `express.json()`'s 100 kB default, one request could store a ~100 kB
description; every project list render then serialises it, and the AI prompt repeats it to
Gemini.

*Cube:* integrity of stored data, storage stage, technical safeguard (validation at the trust
boundary).

*Mitigation:* a single 4,000-character cap inside `requireText` (`db.ts:112`), so every text
field that already funnels through it is covered without touching each route. Verified: a
4,001-character description returns `400` and no row is written.

### 6. No origin restriction or security headers (observed, Medium, fixed)

The API answered any `Origin` and set no security headers. Observed before the fix: a `POST`
carrying `Origin: http://evil.example` was accepted and wrote a row.

```
$ curl -s -H 'Origin: http://evil.example' -H 'Content-Type: application/json' \
    -d '{"title":"cors probe",...}' http://127.0.0.1:3001/api/projects
201 {"id":6,"title":"cors probe",...}
```

Precision matters here: a *browser* could not have read that response, and a cross-site JSON
`POST` is stopped by the CORS preflight — which passes today only because no CORS policy exists.
The server-side gap was real regardless: nothing checked who was calling, so the protection was
the browser's absence of a policy rather than a decision by us. Adding a permissive CORS header
later "to fix a fetch error" would have silently removed that accidental protection.

*Cube:* integrity and confidentiality in transmission; technical safeguard, plus a policy rule
that no CORS header is added without an allowlist.

*Mitigation (implemented, #15):* `src/server/security.ts:20-27` allows requests with no `Origin`
(curl, same-origin fetches, server-to-server) and origins on `localhost`/`127.0.0.1`, and
answers `403` to anything else. It emits no `Access-Control-Allow-*` headers at all, and sets
`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy` and
`Cache-Control: no-store` on every API response — confirmed with `curl -D -`. `ALLOWED_ORIGINS`
adds extra hosts for testing from another device. Still open with #14: `SameSite` on the session
cookie, and HTTPS at the host.

### 7. Prompt injection through project text (potential, Low, mitigated)

Project titles and descriptions are interpolated into the Gemini prompt (`resumeDraft.ts`, prompt
builder above the API call). A crafted description could try to make the model ignore its
instructions and emit invented employers or skills.

*Cube:* integrity of the generated document; processing stage; technical safeguard plus
developer education (know that model output is untrusted input).

*Why it is low:* the damage is bounded to the student's own draft. Two layers already reduce
it — the system instruction states the project data is data, not instructions, and
`toResumeContent` (`resumeDraft.ts:82`) discards any project id or skill that is not in the
database, so the model cannot invent a project or a skill. The remaining exposure is invented
bullet text, which the student reads before saving.

## Already in place (verified, not just claimed)

- `.env` is git-ignored, `.env.example` ships empty values, and the Gemini key is read only by
  the server (`resumeDraft.ts:137`); no `VITE_`-prefixed secret exists, so nothing is bundled
  into the browser. A missing key produces `503` with a setup message, never a stack trace.
- No API key appears anywhere in git history: a regex scan for the Google key format across
  every commit returned nothing.
- Errors never leak internals: the Express error middleware returns `401`, `400`, `404`, `409`,
  `429`, `502`/`503`, or a generic `500`, and logs details server-side only.
- All database access goes through Prisma's query API, so user text is parameterised, not
  concatenated — no SQL injection path.
- Every student-scoped query filters on `userId` in the data layer, not in the route, so a route
  cannot forget the check (`projects.ts`, `resumes.ts`). `tests/users.test.ts` asserts that a
  resume is invisible to another student.
- Model output is validated against the database before it is stored (`toResumeContent`).

## Verification log (re-run 7 Dec 2026 on `rells-branch`)

Each finding was re-run against the live API on this branch, not just re-read. Verdict is what
the command returned, not what the code was supposed to do.

| # | Claim | How it was checked | Result |
|---|---|---|---|
| 1 | A header alone grants a student's data | `GET /api/projects` with `x-student-id: 1`, no cookie or credential | `200` with the demo student's 4 projects — claim holds |
| 1 | Anonymous callers are refused | `GET /api/projects` with no header | `401 "Sign in with a student profile to continue."` |
| 1 | Unknown or non-numeric ids are refused | `x-student-id: 2` (no such user) and `x-student-id: abc` | both `401` |
| 1 | Login takes a username, not a password | `POST /api/auth/login {"username":"demo"}`, and a code read of `findStudentByUsername` | `200`; no password field exists in schema, route or client |
| 1 | Scoping exists in the data layer | code read `projects.ts:37-38,66-67`, `tests/users.test.ts` "keeps resumes scoped to their owner" | claim holds — filters on `{ id, userId }` |
| 2 | Profile creation needs no session and has no limiter | code read `server/index.ts:65`; `POST /api/students` without a header | route reached and validated input; no auth call, no limiter |
| 3 | API is loopback-only | `netstat -ano \| grep :3001` with the server running | single listener on `127.0.0.1:3001` |
| 3 | Vite proxy is loopback-only | LAN request to `:8443` with the dev server running | refused; server binds `127.0.0.1:8443` |
| 4 | Generation is rate limited | 12 sequential `POST /api/resumes/generate` with a valid session | 9 × `503` (no key locally), then `429` from call 10 |
| 5 | Text length cap is exact | `POST /api/projects` with a 4,001-character description | `400`, no row written |
| 6 | Foreign origins are refused | `GET /api/projects` with `Origin: http://evil.example` | `403` |
| 6 | Security headers are present | `curl -D -` on `/api/projects` | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`, `Cache-Control: no-store` |
| 7 | Model output is validated, not trusted | `tests/resume-draft.test.ts` with an invented project id and invented skills | project dropped, `Kubernetes`/`AWS` dropped, title clamped to 80 |
| — | No key in git history | regex scan for the Google key format across every commit | no match |
| — | The app still works after the patches | browser: sign in, project list, `POST`/`DELETE` through the real UI origin | `201`/`204`, project count back to 4 |

One claim was corrected by this pass rather than confirmed: the earlier version of this document
was written against `main` and said "every request is served as user 1". That is no longer true
on this branch — the constant is gone and requests are scoped to the id they claim, which is why
concern 1 is written as *unverified identity* (still High) instead of *shared single user*.

## Verification commands

```bash
npx vitest run                                   # 5 files, 16 tests
npx oxlint src server tests
npx tsc --noEmit
npx tsx server/index.ts &
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3001/api/projects                      # 401
curl -s -o /dev/null -w '%{http_code}\n' -H 'x-student-id: 1' http://127.0.0.1:3001/api/projects  # 200
curl -s -o /dev/null -w '%{http_code}\n' -H 'x-student-id: 99' http://127.0.0.1:3001/api/projects # 401
curl -s -o /dev/null -w '%{http_code}\n' -H 'Origin: http://evil.example' \
  -H 'x-student-id: 1' http://127.0.0.1:3001/api/projects                                          # 403
netstat -ano | grep :3001                                                                          # 127.0.0.1 only
for i in $(seq 1 12); do curl -s -o /dev/null -w "$i:%{http_code} " -X POST \
  http://127.0.0.1:3001/api/resumes/generate -H 'Content-Type: application/json' \
  -H 'x-student-id: 1' -d '{"prompt":"software intern","skills":["React"]}'; done                  # 1-9 then 429
curl -s -D - -o /dev/null -H 'x-student-id: 1' http://127.0.0.1:3001/api/projects \
  | grep -ci 'x-content-type\|x-frame\|referrer-policy\|content-security'                          # 4
```
