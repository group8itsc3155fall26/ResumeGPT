# Sprint 3 — Security Analysis (McCumber's Cube)

Scope: the code on `main` as of commit `270d604` — the Express data API (`server/index.ts`),
the data-access layer (`src/server/`), the React client (`src/App.tsx`), and the Prisma
schema. Every concern below is tied to a file and a line in this repository, so it can be
re-checked by anyone on the team. Concerns are labelled **observed** (reproduced against a
running instance) or **potential** (a real risk in the current design that has not been
exploited here).

AI assistance: the concern list was drafted with an AI assistant and then verified line by
line against the running app; the curl evidence under each concern was produced locally.

## Summary

| Component | Security Concern | McCumber's Cube Dimensions | Evidence / Impact | Mitigation | Priority | Status |
|---|---|---|---|---|---|---|
| Login + all `/api/*` routes | No authentication or authorization: every request is served as user 1 | Confidentiality, Integrity · Processing, Transmission · Technology, Policies | `server/index.ts:17` hardcodes `DEMO_USER_ID = 1`. The login form (`src/App.tsx:735-767`, `AuthPage` at 708) accepts any username with any 6-character password and never sends the password anywhere. Impact: anyone who opens the app reads, creates and deletes the same projects and resumes; "login" protects nothing | Session cookie with a hashed password, then derive the user per request (backlog #14) | High | Not implemented — partial mitigation: API bound to loopback (#12) |
| Data API (`server/index.ts`) | Unauthenticated API was reachable from the whole network | Confidentiality · Transmission · Technology | `app.listen(port)` bound every interface, and the Vite dev server binds `0.0.0.0:8443` and proxies `/api` (`vite.config.ts:34-38`). Observed: `curl http://<lan-ip>:3001/api/projects` returned `200` with the full project list | Bind the API to `127.0.0.1` and the Vite dev server to `127.0.0.1` (#12, #15) | High | Implemented — LAN refused on both :3001 and :8443 |
| `POST /api/resumes/generate` | No rate limit on an endpoint that spends money and quota | Availability, Integrity · Processing · Technology | No limiter existed on any route; each call performs a Gemini request plus a database insert. Impact: a loop of requests exhausts the free-tier quota and blocks every legitimate draft, and grows the resume table without bound | Per-client fixed-window limiter, 10 drafts/minute, `429` with a readable message (#12) | High | Implemented — verified 10×`503` then `429` |
| Project and resume text fields | Unbounded input length | Integrity · Storage · Technology | `requireText` (`src/server/db.ts:59-66`) trimmed input but had no maximum; only the role prompt was capped at 2,000 characters (`resumes.ts:47`). Impact: one 100 kB request (the `express.json` default limit) stores a 100 kB row, and every project-list render pays for it | Reject text over 4,000 characters in `requireText` (#12) | Medium | Implemented — verified `400` |
| Data API + future session cookie | No origin restriction, no security headers, no CSRF protection | Integrity, Confidentiality · Transmission · Technology, Policies | No CORS policy, no `helmet`, no origin check on state-changing routes. Not exploitable today (no cookie or credential exists to ride), but every `POST`/`DELETE` becomes CSRF-able the moment sessions land | Origin allowlist + security headers in `src/server/security.ts` (#15); SameSite cookie when #14 lands | Medium | Implemented for the API; cookie flag pending with #14 |
| `src/server/resumeDraft.ts` (Gemini prompt) | Prompt injection through project text | Integrity · Processing · Technology, Education | Project titles and descriptions are student-controlled and are interpolated into the prompt. Mitigated in depth: the system instruction marks the data as data, and `toResumeContent` (`resumeDraft.ts:82-134`) keeps only project ids and skills that exist in the database. Impact is limited to the student's own draft | Keep the output-validation step; never trust model fields as data (already in place) | Low | Mitigated by output validation |

## Detail

### 1. No authentication or authorization (observed, High)

The API has one hardcoded user. `server/index.ts:17` defines `DEMO_USER_ID = 1` and every
route passes it into the data layer, so `GET /api/projects` returns the same rows to every
caller and `DELETE /api/projects/:id` deletes them for everyone. Ownership checks do exist
inside the data layer (`deleteProject` filters on `id` **and** `userId`, `projects.ts:63`)
but they are meaningless while `userId` is a constant.

The client makes this worse rather than better: `AuthPage` collects a password, checks only
that it is six characters long, and then calls `onAuthenticated(name, …)` without sending it
anywhere (`src/App.tsx:735-767`, `AuthPage` at 708). The "session" is the string `resumegptUsername` in
`localStorage` (`src/App.tsx:378`), which any user can set by hand.

*Cube:* confidentiality and integrity of every stored project and resume; at rest (Storage),
in flight (Transmission) and while the server decides who is asking (Processing); the missing
safeguard is technical, and the missing practice is a rule that features cannot ship behind a
fake login.

*Consequence:* a single shared database is exposed to every user of the app; one person can
delete another's work. This is the sprint's highest-severity finding and it is a design gap,
not a bug in a query.

*Mitigation:* password hashing (bcrypt/argon2), a signed httpOnly session cookie, user id
resolved from the session in one middleware, `401` for anonymous requests — tracked as
backlog issue #14, and deliberately not started this sprint because it needs a schema
migration that the whole team shares. Until then the API is bound to loopback so the blast
radius is one machine.

### 2. Unauthenticated API reachable from the network (observed, High, fixed)

`app.listen(port)` with no host argument binds `0.0.0.0`. Because concern 1 means there is no
credential check, anyone on the same wifi could read and delete every row. Reproduced before
the fix:

```
$ curl -s -o /dev/null -w '%{http_code}' http://100.70.115.139:3001/api/projects
200
```

*Cube:* confidentiality in transmission; technical safeguard.

*Mitigation, first layer:* `server/index.ts` binds `127.0.0.1`, which keeps the Vite proxy
working (the proxy runs on this machine) while refusing direct network access. The same request
now returns `000` (connection refused).

*Second hole, found while verifying the first:* binding the API was not enough. The Vite dev
server still bound `0.0.0.0:8443` and proxied `/api`, so a LAN client reached the same data
through the proxy:

```
$ curl -s -o /dev/null -w '%{http_code}' http://100.70.115.139:8443/api/projects
200        # full project list, served by the proxied API
```

*Mitigation, second layer:* `vite.config.ts` now defaults to `127.0.0.1` (the
`FIGMA_DEV_SERVER_HOST` variable still opts back in for a Figma preview), and
`src/server/security.ts` refuses any API call whose `Origin` is not this machine, so even a
proxied call from another origin gets `403`. Both are verified: LAN access to `:8443` and
`:3001` now returns `000`, while `http://localhost:8443/api/projects` still returns `200`.

### 3. No rate limit on AI generation (observed, High, fixed)

`POST /api/resumes/generate` calls Gemini and inserts a resume row on every request. With no
limiter, a simple loop consumes the whole free-tier quota — a denial of service against every
other user, plus unbounded rows.

*Cube:* availability (quota is the scarce resource) and integrity (unbounded rows); processing
stage; technical safeguard.

*Mitigation:* `createRateLimiter(10, 60_000)` in `src/server/rateLimit.ts`, keyed on
`req.ip`, checked before the Gemini call. Verified: calls 1-10 returned `503` (no key
configured locally), call 11 returned `429` with "Too many resume drafts. Wait a minute and
try again."

Known limits, recorded in the code: counters live in one process, so the limit is per instance
and resets on restart; and because only loopback can reach the API, every call carries the same
client address, which makes the per-client limit effectively a global one. That is the right
behaviour for a single-machine dev API and must move to a shared store keyed on a real client
identity if the API is ever exposed.

### 4. Unbounded input length (observed, Medium, fixed)

`requireText` rejected empty strings but accepted any length. With `express.json()`'s 100 kB
default, one request could store a ~100 kB description; every project list render then
serialises it, and the AI prompt repeats it to Gemini.

*Cube:* integrity of stored data, storage stage, technical safeguard (validation at the trust
boundary).

*Mitigation:* a single 4,000-character cap inside `requireText`, so every text field that
already uses it is covered without touching each route. Verified: a 5,000-character
description returns `400 Project description must be 4,000 characters or fewer.` and no row is
written.

### 5. No origin restriction or security headers (observed, Medium, fixed)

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

*Mitigation (implemented, #15):* `src/server/security.ts` allows requests with no `Origin`
(curl, same-origin fetches, server-to-server) and origins on `localhost`/`127.0.0.1`, and
answers `403` to anything else. It emits no `Access-Control-Allow-*` headers at all, and sets
`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy` and
`Cache-Control: no-store` on every API response. `ALLOWED_ORIGINS` adds extra hosts for testing
from another device. Still open with #14: `SameSite` on the session cookie, and HTTPS at the
host.

### 6. Prompt injection through project text (potential, Low, mitigated)

Project titles and descriptions are interpolated into the Gemini prompt
(`resumeDraft.ts:153-159`). A crafted description could try to make the model ignore its
instructions and emit invented employers or skills.

*Cube:* integrity of the generated document; processing stage; technical safeguard plus
developer education (know that model output is untrusted input).

*Why it is low:* the damage is bounded to the student's own draft. Two layers already reduce
it — the system instruction states the project data is data, not instructions, and
`toResumeContent` discards any project id or skill that is not in the database, so the model
cannot invent a project or a skill. The remaining exposure is invented bullet text, which the
student reads before saving.

## Already in place (verified, not just claimed)

- `.env` is git-ignored, `.env.example` ships empty values, and the Gemini key is read only by
  the server (`resumeDraft.ts:137`); no `VITE_`-prefixed secret exists, so nothing is bundled
  into the browser.
- No API key appears anywhere in git history: a regex scan for the Google key format across
  every commit returned nothing.
- Errors never leak internals: the Express error middleware returns `400`, `502`/`503`, or a
  generic `500` and logs details server-side only (`server/index.ts:65-75`).
- All database access goes through Prisma's query API, so user text is parameterised, not
  concatenated — no SQL injection path.
- Model output is validated against the database before it is stored (`toResumeContent`).

## Verification log (re-checked 4 Dec 2026, after the patches)

Each finding was re-run against a live server, not just re-read. Verdict is what the command
returned, not what the code was supposed to do.

| # | Claim | How it was checked | Result |
|---|---|---|---|
| 1 | No authentication; every call is the demo user | `GET /api/projects` with no credential, no cookie, no header | `200` with all rows — claim holds |
| 1 | The login form never verifies a password | code read of `AuthPage.submit` + network: no auth call exists in the client | claim holds; the password is only length-checked in the browser |
| 1 | Ownership checks exist but are bypassed | probe: `deleteProject(otherUserId, id)` returns `false`, row survives; `deleteProject(1, id)` deletes | claim holds exactly |
| 2 | API was reachable on the LAN | `curl` to the machine's LAN IP on `:3001` | `000` (refused) after #12 — and `200` through `:8443` until #15, which is why both layers were needed |
| 2 | The Vite proxy exposed `/api` to the LAN | `curl http://<lan-ip>:8443/api/projects` with the dev server running | was `200` with the full list; now `000` (dev server on loopback) and `403` if reached from a foreign origin |
| 3 | No rate limit on generation | 11 sequential `POST /api/resumes/generate` | `503`×10 (no key locally), `429` on the 11th |
| 4 | Unbounded text length | `POST /api/projects` with a 4,000- and a 4,001-character description | `201` at 4,000, `400` at 4,001 — cap is exact |
| 5 | Any origin can write | `POST` with `Origin: http://evil.example` | was `201`; now `403`, while `Origin: http://localhost:8443` still returns `201` |
| 5 | No security headers | `curl -D -` on `/api/projects` | all five headers present |
| 6 | Model output is validated, not trusted | probe through `toResumeContent` with an invented project id, invented skills and a 200-character title | project `999` dropped, `Kubernetes`/`AWS` dropped, title clamped to 80 |
| — | No key in git history | regex scan for the Google key format across every commit | no match |
| — | The app still works after the patches | browser: login, project list, `POST`/`DELETE` through the real UI origin | `201`/`204`, project count back to 4 |

Two claims were corrected by this pass rather than confirmed: finding 2's fix was incomplete
(the proxy path), and finding 5 was downgraded from "potential" to "observed" because the
foreign-origin `POST` really did write a row.

## Verification commands

```bash
pnpm test                                  # 8 tests, including the limiter and the text cap
pnpm lint && npx tsc -p tsconfig.json --noEmit
npx tsx server/index.ts &
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3001/api/projects          # 200
curl -s -m 3 -o /dev/null -w '%{http_code}\n' "http://$(ipconfig getifaddr en0):3001/api/projects"  # 000
for i in $(seq 1 11); do curl -s -o /dev/null -w "$i:%{http_code} " -X POST \
  http://127.0.0.1:3001/api/resumes/generate -H 'Content-Type: application/json' \
  -d '{"prompt":"software intern","skills":["React"]}'; done                            # 1-10 then 429
curl -s -o /dev/null -w '%{http_code}\n' -H 'Origin: http://evil.example' http://127.0.0.1:3001/api/projects  # 403
curl -s -o /dev/null -w '%{http_code}\n' -H 'Origin: http://localhost:8443' http://127.0.0.1:3001/api/projects # 200
curl -s -D - -o /dev/null http://127.0.0.1:3001/api/projects | grep -ci 'x-content-type\|x-frame\|referrer-policy\|content-security'  # 4
```
