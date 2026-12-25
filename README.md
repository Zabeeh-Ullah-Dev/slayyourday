# SlayYourDay — Adaptive AI Study Coach & Gamified Tracker

**Built for SLAY HACKS 2026** by [Zabeeh Ullah](https://github.com/Zabeeh-Ullah-Dev).

## Live Demo

**Live demo:** https://slayyourday.vercel.app

> Note: the live deployment currently runs in demo mode because no `MONGODB_URI` is configured in Vercel, so data is not persistent across visitors or sessions yet.

SlayYourDay turns studying into a game with an AI coach that actually
remembers yesterday. Set daily study goals, check them off for points, keep
your streak alive — and let the coach build your plan, adapt it when you
miss a day, check in after focus sessions, and quiz you on what you studied.

## The problem

Students know *what* to study, but staying consistent is hard. Long to-do
lists feel boring, plans break the first time you miss a day, and there is
no reward for showing up. SlayYourDay fixes that with tiny, clear daily
goals, instant rewards, and a plan that adjusts instead of collapsing.

## Features

Every visitor gets their own **personal workspace**: an anonymous id kept
in the browser (localStorage) scopes all goals, plan, focus sessions and
quizzes in MongoDB, so nobody sees or overwrites anyone else's data. A
first visit is seeded with sample study data anchored to today, so the
full loop is visible immediately, and a "Reset workspace" button in the
footer starts over fresh.

The app has four tabs:

1. **Overview** — today's goals, total points, current streak, today's
   progress, a 7-day points chart, and yesterday's summary. Add, edit,
   delete and filter goals by subject.
2. **AI Coach** — tell the coach your subject, what you want to learn, an
   optional exam date and your minutes per day. Google Gemini generates a
   day-by-day plan (2–14 days) that is **saved**, so it survives reloads.
   Sync today's plan tasks into today's goals with one click, tick plan
   tasks off (they stay in sync with matching goals), and ask the coach to
   **adapt the plan** based on what you actually completed or missed
   yesterday — it reinforces weak topics, eases off after a tough day, or
   pushes harder after a perfect one.
3. **Focus Timer** — run a timed study session, then check in with how it
   felt (smooth / solid / tough / distracted). The AI replies with a short
   coaching note and, when a plan is active, adjusts tomorrow's workload.
4. **Daily Quiz** — Gemini writes a 3-question multiple-choice quiz from
   what you studied today (or your most recent study material). Answer it
   for bonus points and see which topics you missed, with a one-click
   "add a review task" for each missed topic.

### Points

- Goal completed: **10 points + 1 per 10 minutes** of study
- Focus session: **5 points + 3 per 15 minutes**
- Quiz: **5 points per correct answer**
- Streak: complete at least one goal on consecutive days to grow it

## AI integration (Google Gemini)

All AI features call Gemini (`gemini-3.5-flash-lite`) with structured JSON
output and a response schema, so plans, adaptations, check-in replies and
quizzes come back in a validated shape — never free-form text that has to
be scraped. Responsible-use details:

- **Honest errors.** Without a `GEMINI_API_KEY` the API returns
  `503 {code: "NO_AI_KEY"}` and the UI shows that message. The app never
  invents a fake plan, quiz or coach reply.
- **Off-topic guard.** Asking for a plan about a place, a person or
  gibberish (e.g. goal: "Pakistan") is rejected with a friendly 400
  instead of a made-up plan.
- **Retries.** Transient Gemini 429/500/503 responses are retried with
  backoff before the user sees an error.
- **Daily AI quota.** Each workspace gets 40 AI calls per day, so one
  visitor cannot burn the whole Gemini free-tier allowance; hitting the
  limit returns an honest 429 and the rest of the app keeps working.
- The API key lives only in environment variables — never in the repo.

## Tech stack

- **Frontend:** React 19 + Vite, Lucide icons, plain CSS (weekly chart is
  CSS bars, no chart library)
- **Backend (live):** Vercel Serverless Functions in `api/` — 8 functions,
  with the coach/focus/quiz routes dispatched through one `api/actions.js`
  via `vercel.json` rewrites (Vercel Hobby allows 12 functions)
- **Backend (local):** Express 5 + TypeScript (`server.ts`) with Vite
  middleware, same API contract, file storage in `server/data.json`
- **Database (live):** MongoDB Atlas via Mongoose — goals in their own
  collection, plan/focus sessions/quizzes in one AppState document per
  visitor workspace
- **AI:** Google Gemini API (`@google/genai`)
- **Domain logic:** `server/study-logic.ts` — pure, dependency-free
  points/streak/adaptation/quiz-scoring logic with unit tests, shared by
  both backends (transpiled to `server/study-logic.js` for serverless)
- Dates use the **Asia/Karachi** timezone so "today" matches the user's
  day, not the server's UTC day

## Run it locally

```bash
npm install
npm --prefix client install
npm run dev        # Express + Vite on http://localhost:3000
```

Optional environment variables (see `.env.example`; never commit a real
`.env` — it is gitignored):

```bash
GEMINI_API_KEY=...   # enables the AI coach, focus check-in and quiz
MONGODB_URI=...      # used by the Vercel serverless backend
PORT=3000
```

Checks:

```bash
npm test           # unit tests for the study logic (node:test)
npm run lint       # tsc --noEmit
npm run build      # production build of the frontend
```

## Deploy on Vercel

1. Import the repo on [vercel.com](https://vercel.com) with the **repo
   root** as Root Directory (`vercel.json` builds `client/` and deploys
   `api/` as serverless functions).
2. Add environment variables: `MONGODB_URI` (MongoDB Atlas connection
   string, database `slayyourday`) and `GEMINI_API_KEY` (free key from
   [Google AI Studio](https://aistudio.google.com)).
3. Deploy. `GET /api/health` should return
   `{"ok":true,"storage":"mongodb"}`. Without `MONGODB_URI` the data
   endpoints honestly return `503 {code: "NO_DATABASE"}`.

## API

| Method | Endpoint | What it does |
| ------ | -------- | ------------ |
| GET | `/api/health` | Server status + active storage |
| GET | `/api/state` | Everything the UI needs: goals, stats, active plan, yesterday summary, focus sessions, quizzes |
| GET | `/api/goals` | List goals |
| POST | `/api/goals` | Add a goal — `{subject, task, minutes}` |
| PUT | `/api/goals/:id` | Edit a goal |
| PATCH | `/api/goals/:id/toggle` | Check off / un-check a goal (syncs the matching plan task) |
| DELETE | `/api/goals/:id` | Delete a goal |
| GET | `/api/stats` | Points, streak, today, weekly chart, focus/quiz totals |
| POST | `/api/ai-plan` | Generate + save an AI study plan — `{subject, goal, examDate?, minutesPerDay?, days?}` |
| POST | `/api/ai/adapt-plan` | Adapt the saved plan based on yesterday's performance |
| PATCH | `/api/plan/tasks/:taskId/toggle` | Tick a plan task (syncs the matching goal) |
| POST | `/api/plan/sync-today` | Copy today's plan tasks into today's goals |
| POST | `/api/plan/add-review-task` | Add a review task for a missed quiz topic |
| POST | `/api/focus/checkin` | Log a focus session, get an AI coach reply + tomorrow adjustment |
| POST | `/api/quiz/generate` | Generate a 3-question quiz from today's study topics |
| POST | `/api/quiz/:id/submit` | Submit answers, get score + missed topics |

## Project structure

```
slayyourday/
├── api/                      # Vercel Serverless Functions (live backend)
│   ├── health.js, state.js, stats.js, goals.js, ai-plan.js
│   ├── goals/[id].js, goals/[id]/toggle.js
│   ├── actions.js            # Dispatcher for coach/focus/quiz routes
│   └── _helpers.js           # Shared CORS / body / NO_DATABASE helpers
├── client/                   # React 19 + Vite frontend
│   └── src/
│       ├── App.jsx, App.css, api.js
│       └── components/       # Overview / AdaptiveCoach / FocusTimer / DailyQuiz
├── server/
│   ├── study-logic.ts        # Pure domain logic (+ study-logic.test.ts)
│   ├── ai-coach.ts           # Gemini plan / adapt / check-in / quiz
│   ├── study-logic.js, ai-coach.js   # Transpiled copies for serverless
│   ├── handlers/             # Coach/focus/quiz handlers behind actions.js
│   ├── db.js, state.js       # MongoDB access + hydrated state for the UI
│   └── store.ts              # Local file storage for server.ts
├── server.ts                 # Local Express + TypeScript server
└── vercel.json               # Build config + route rewrites
```

## Known limitations

- **Anonymous workspaces, no accounts yet.** Your workspace is tied to
  this browser (localStorage), so it does not follow you to another
  device, and clearing browser data starts a fresh one. Real accounts
  with cross-device sync are the first thing to add after the hackathon.
- AI features need a Gemini key; without one they report `NO_AI_KEY`
  honestly instead of faking results.

## Future ideas

- User accounts so a workspace follows the student across devices
- Reminders / notifications for study time
- Leaderboard with friends and streak badges (7 / 30 / 100 days)
- Subject-wise stats and spaced-repetition scheduling for missed topics
