# Sprint 3 — QA and security pass

Run on `main` @ `0b348f2` (7 December 2026), local stack: SQLite + Express API on
`127.0.0.1:3001`, Vite on `127.0.0.1:8443`, seeded demo student.

Scope: the user-facing flows (login, create profile, projects, resume studio, resume library),
plus a scripted API security sweep. Not tested: a live Gemini call (no key on this machine),
multiple browsers, screen readers.

## Automated checks

| Check | Result |
|---|---|
| `pnpm test` | 5 files, 16 tests passing |
| `pnpm lint` (oxlint) | clean |
| `npx tsc -p tsconfig.json --noEmit` | clean |
| `pnpm build` | succeeds |
| `pnpm audit` | 11 advisories: 5 high, 5 moderate, 1 low (#21) |
| secret scan (working tree + full git history) | no key patterns, no `.env`/`*.db` tracked |

## Functional QA

| Flow | Result |
|---|---|
| Login validation: empty submit, `AJ!`, unknown username | messages shown, no console errors |
| Demo login → dashboard | loads, session stored, no console errors |
| Reload after login | session restored, lands on Resume |
| Resume studio: empty prompt, no skills | blocked with "Describe the role you want to target first." |
| Generate with no `GEMINI_API_KEY` | degrades to an offline draft with a clear message, nothing crashes |
| Resume library: edit title → save | saved, editor closes, library updates |
| Projects: add project, validation, search, course filter | add works; empty submit warns; search 5→1; course filter 5→2 |
| Projects: delete | deletes instantly, **no confirmation** (#16) |
| Create profile: duplicate username | `409` surfaced as "The username \"demo\" is already taken." |
| Create profile: happy path | new student created, empty state shown, lands on Resume |
| Empty state (0 projects) | "No projects found" with guidance |
| Logout | session cleared, login form shown |
| 390 px viewport | no horizontal scroll, nav and cards usable |
| Console errors across all flows | none |

## Security sweep (scripted, against the running API)

| Check | Result |
|---|---|
| `GET /api/projects` with no session header | `401` — correct |
| `x-student-id: 1` with no login | `200` — identity is a client-supplied header (#20) |
| `x-student-id: 1 OR 1=1`, `-1`, `1.5` | `401` — rejected |
| Login with username only, no password | `200` + full profile (#20) |
| Unknown username | `404` naming the missing account — enumeration (#20) |
| 12 rapid `POST /api/students` | 12 × `201` — unthrottled (#19) |
| Student A deletes B's project | `404`, B's row survives — scoping works |
| Student A patches B's resume | `404`, title unchanged — scoping works |
| 4,001-character description | `400` — cap exact |
| Prototype-polluting body (`__proto__`) | `201`, ignored, no effect observed |
| Bad `source` value | `400` |
| Foreign `Origin` | `403` |
| Localhost `Origin` | `200` |
| 11 generations in a minute | 10 × `503`, then `429` |
| Unknown `/api` route | `404` but as Express HTML (#22) |

## Findings filed

| Issue | Severity | Finding |
|---|---|---|
| #16 | Medium | Delete is instant and irreversible (projects and resumes) |
| #17 | Low | First-run tour overrides the Resume landing page |
| #18 | Low | Empty username shows the character-rule error |
| #19 | Medium | Profile creation is unauthenticated and unthrottled |
| #20 | High | Session identity is a client header; login enumerates usernames and leaks PII |
| #21 | High | Dependency advisories (vite, effect, deepmerge-ts, source-map-js) |
| #22 | Low | Unknown `/api` route returns HTML instead of JSON |

What held up: ownership scoping is correct on every data route (A cannot touch B's rows),
input validation is exact at the boundary, the origin guard and rate limiter work, secrets are
absent from history, and no flow produced a console error.
