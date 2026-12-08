# ResumeGPT

Career-building web app for college students. ResumeGPT pulls your coursework,
turns it into evidence-backed project descriptions and skills, and keeps a
resume library that grows with you instead of being rebuilt at graduation.

React 19 + Vite + TypeScript frontend, Express data API, SQLite via Prisma.

> **Milestone scope:** Canvas is **mocked** (`src/data/canvasCatalog.ts`). There
> are no live Canvas API calls yet, but profiles, projects, resumes and bullets
> are real and persisted.

## Quickstart

Requirements: Node 20+, pnpm (`npm i -g pnpm`, or use `npx pnpm@10`).

```bash
git clone git@github.com:group8itsc3155fall26/ResumeGPT.git
cd ResumeGPT
npx pnpm@10 install
cp .env.example .env             # placeholders only; real values stay local
                                 # then add your Gemini key: see "Gemini API key" below
npx prisma generate              # the client is not built by install
npx prisma migrate deploy        # builds your local dev.db from committed migrations
npx tsx --env-file=.env prisma/seed.ts   # demo student, 4 projects, 2 resumes
npx tsx server/index.ts          # data API on http://127.0.0.1:3001
npx vite                         # UI on http://localhost:8443 (second terminal)
```

Open http://localhost:8443. Verify the API: `curl -H "x-student-id: 1" http://localhost:3001/api/projects`
returns a JSON array. Full details and the team verification table: **docs/database-setup.md**.

> The resume generator needs `GEMINI_API_KEY` in your local `.env`; without it
> `POST /api/resumes/generate` answers `503`.

On the login screen, **Continue as Demo Student** signs you in with one click
(creates the demo profile on a fresh database).

## What works now

- **Student profiles** — `username`, name, major, college (defaults to UNC
  Charlotte), class standing, and graduation year. Every project and resume is
  scoped to the signed-in student.
- **Project library** — add personal projects or import from the mock Canvas
  catalog; search and filter by course, semester, and skill.
- **Canvas import (mocked)** — pick a course (ITSC 3155, ITSC 2214, ITSC 3160),
  choose assignments, and they land in the library tagged `CANVAS SYNC`.
- **Resume studio** — describe a target role, choose skills, and generate a draft.
  Every bullet carries a **source badge** (`Source: ITSC 3155 — Team Sprint
  Project`) and can be edited or removed before it is saved. Saved resumes can be
  reopened, edited, and deleted.
- **Resume export** — **Export** on any saved resume opens the browser's print
  dialog; choose *Save as PDF*. The printed sheet carries your name, major,
  college, class standing, the skills list and one section per project (AI
  drafts), or the bullet list with source badges (hand-built resumes).

## Scripts

| Command        | What it does                           |
| -------------- | -------------------------------------- |
| `pnpm dev`     | Vite dev server (proxies /api → :3001) |
| `pnpm server`  | Express data API on :3001              |
| `pnpm test`    | Vitest data-layer tests                |
| `pnpm lint`    | oxlint over src/, server/, tests/      |
| `pnpm build`   | Production build                       |
| `pnpm db:seed` | Reload demo data                       |

## API

Every `/api` route except the auth ones requires the prototype session header
`x-student-id: <id>`, and only ever reads or writes that student's rows.

| Method | Route                 | Purpose                          |
| ------ | --------------------- | -------------------------------- |
| POST   | `/api/students`       | Create a student profile         |
| POST   | `/api/auth/login`     | Look up a profile by username    |
| POST   | `/api/auth/demo`      | Create/return the demo student   |
| GET    | `/api/me`             | Current student profile          |
| GET    | `/api/projects`       | List projects                    |
| POST   | `/api/projects`       | Create a project                 |
| DELETE | `/api/projects/:id`   | Delete a project                 |
| GET    | `/api/resumes`        | List resumes with bullets        |
| POST   | `/api/resumes`        | Create a resume                  |
| PATCH  | `/api/resumes/:id`    | Update title and/or bullets      |
| DELETE | `/api/resumes/:id`    | Delete a resume                  |

## Security

The Sprint 3 analysis (McCumber's Cube, six concerns with evidence) is in
**docs/security-analysis.md**; the sprint write-up is **docs/sprint-3.md**.

In place now:

- The data API listens on `127.0.0.1`, and so does the Vite dev server. Open
  http://localhost:8443 as usual; another device on the network can no longer read your
  projects, not even through the dev server's `/api` proxy.
- The API refuses calls from a foreign `Origin` (`403`) and sends `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy` and `Cache-Control: no-store`.
- Text fields are capped at 4,000 characters; longer input is rejected with `400`.
- `POST /api/resumes/generate` allows 10 drafts per client per minute, then returns `429`.

Testing from a phone or another machine? Start the API, then set
`ALLOWED_ORIGINS="http://<your-ip>:8443"` in `.env` and start the dev server with
`FIGMA_DEV_SERVER_HOST=0.0.0.0 pnpm dev`. Both are opt-in; the defaults stay closed.

Still open (issue #14): there is **no authentication**. Requests are scoped to the student id
sent in `x-student-id`, and that header is chosen by the browser — the sign-in screen has no
password field at all, so anyone who sends another student's id acts as that student. Real
sessions (hashed password + signed cookie) are the top backlog item. Do not put anything
sensitive in the database until #14 lands.

## Repository layout

```
src/            React app (App.tsx, api client, mock Canvas catalog, bullet generator)
src/server/     Data-access layer (Prisma queries + validation)
server/         Express API
prisma/         schema.prisma, migrations/, seed.ts (dev.db is local, git-ignored)
docs/           database-setup.md, ai-design-review.md, security-analysis.md,
                sprint-3.md, sprint-3-burndown.svg, qa-sprint3.md
docs/uml/       class-diagram.puml/.svg, sequence-diagram.puml/.svg
tests/          Vitest suites (shared prisma/test.db, built once in global-setup)
```

## Rules

- Never commit `.env`, `*.db`, or keys (including `GEMINI_API_KEY`); `.gitignore` enforces this.
- Schema changes go through `npx prisma migrate dev --name <change>` so the
  committed migration folder stays the single source of truth for everyone.
- The session header is a prototype convenience, not authentication.

## One-paste setup prompt for an AI assistant

If you'd rather have Copilot/another model do the setup, paste this:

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
