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
| Data API (`server/index.ts`) | Unauthenticated API was reachable from the whole network | Confidentiality · Transmission · Technology | `app.listen(port)` bound every interface, and the Vite dev server binds `0.0.0.0:8443` and proxies `/api` (`vite.config.ts:34-38`). Observed: `curl http://<lan-ip>:3001/api/projects` returned `200` with the full project list | Bind the API to `127.0.0.1` (#12) | High | Implemented — LAN request now refused |
| `POST /api/resumes/generate` | No rate limit on an endpoint that spends money and quota | Availability, Integrity · Processing · Technology | No limiter existed on any route; each call performs a Gemini request plus a database insert. Impact: a loop of requests exhausts the free-tier quota and blocks every legitimate draft, and grows the resume table without bound | Per-client fixed-window limiter, 10 drafts/minute, `429` with a readable message (#12) | High | Implemented — verified 10×`503` then `429` |
| Project and resume text fields | Unbounded input length | Integrity · Storage · Technology | `requireText` (`src/server/db.ts:59-66`) trimmed input but had no maximum; only the role prompt was capped at 2,000 characters (`resumes.ts:47`). Impact: one 100 kB request (the `express.json` default limit) stores a 100 kB row, and every project-list render pays for it | Reject text over 4,000 characters in `requireText` (#12) | Medium | Implemented — verified `400` |
| Data API + future session cookie | No origin restriction, no security headers, no CSRF protection | Integrity, Confidentiality · Transmission · Technology, Policies | No CORS policy, no `helmet`, no origin check on state-changing routes. Not exploitable today (no cookie or credential exists to ride), but every `POST`/`DELETE` becomes CSRF-able the moment sessions land | Restrict CORS to the app origin, add security headers, SameSite cookie (backlog #15) | Medium | Backlog |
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

*Mitigation:* `server/index.ts` now binds `127.0.0.1`, which keeps the Vite proxy working
(the proxy runs on this machine) while refusing direct network access. After the change the
same request returns `000` (connection refused) and the listener is `127.0.0.1:3001`.

Residual risk: `vite.config.ts` still binds the dev server to `0.0.0.0:8443` for the Figma
preview workflow, and its proxy forwards `/api` from the LAN. That path is backlog #15.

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

Known limit, recorded in the code: counters live in one process, so the limit is per instance
and resets on restart; that is correct for a single dev API and must move to a shared store if
the app is ever run on more than one server.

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

### 5. No origin restriction or security headers (potential, Medium, backlog)

The API answers any `Origin`, sets no security headers, and has no CSRF token. Today there is
nothing to steal — no cookie, no credential — so this is a latent risk, not an open door. It
becomes a real one the moment #14 introduces a session cookie: a malicious page could then
submit `POST /api/projects` or `DELETE /api/resumes/1` in the student's browser.

*Cube:* integrity and confidentiality in transmission; technical (CORS, `helmet`, SameSite)
and policy (review every new state-changing route) safeguards.

*Mitigation:* backlog #15 — restrict CORS to the app origin, add `helmet`, use
`SameSite=Lax` cookies, and require HTTPS at the host.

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
```
