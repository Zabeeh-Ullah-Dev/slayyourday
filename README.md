# SlayYourDay 🔥 — Gamified Study Tracker

**Built for SLAY HACKS 2026** by Zabeeh Ullah — a beginner-friendly web app that
turns studying into a game: set a daily study goal, check it off, earn points,
and keep your streak alive.

## The problem

Students know *what* to study, but staying consistent is hard. Long to-do lists
feel boring, and there is no reward for showing up every day. SlayYourDay fixes
that with tiny, clear daily goals and instant rewards.

## How it works

1. **Add a daily study goal** — pick a subject (Math, Programming, English,
   Science, Other), write the task, and set a minutes target.
2. **Check it off** when you finish — you earn **10 points + 1 point per
   10 minutes** of study.
3. **Keep the streak** — complete at least one goal on consecutive days and
   your 🔥 streak grows. Miss a day and it restarts. That's the game.
4. **Watch the dashboard** — today's goals, total points, current streak,
   progress bar, and a weekly points chart (last 7 days).
5. **Manage goals** — edit or delete any goal, and filter today's list by subject.
6. **AI study plan** — tell the AI coach your subject, what you want to learn,
   your exam date (optional) and minutes per day, and it generates a day-by-day
   study plan with a tip, using Google Gemini. See "AI study plan (Gemini)"
   below.

## Tech stack

- **Frontend:** React 18 + Vite (no extra chart library — the weekly chart is
  plain CSS bars)
- **Backend (local):** Node.js + Express, REST API in `server/index.js`
- **Backend (live on Vercel):** Vercel Serverless Functions in `api/` — the
  same endpoints, reusing the exact same logic (`server/lib.js` for points /
  streaks / stats, `server/db.js` for MongoDB)
- **Database:** MongoDB via Mongoose **when available**. If no `MONGODB_URI`
  is set, or MongoDB can't be reached, the Express server automatically falls
  back to local JSON file storage (`server/data.json`) — the app works fully
  with just `npm install` and `npm run dev`, no database server needed.
  On Vercel there is no persistent filesystem, so the serverless API does
  **not** use file storage: without a database it honestly reports
  `storage: "none"` on `/api/health` and returns `503 NO_DATABASE` for data
  endpoints, and the frontend switches to demo mode (below).
- **Demo mode:** if no backend / no database is detected, the frontend saves
  goals in the browser with localStorage, so the site always works — it just
  doesn't sync across devices in demo mode.

## Deploy it live on Vercel 🚀 (frontend + serverless backend)

1. Push this folder to GitHub (see below).
2. On [vercel.com](https://vercel.com) click **Add New → Project → Import**
   the repo.
3. Leave the **Root Directory as the repo root** — `vercel.json` already sets
   the build command (`npm --prefix client install && npm --prefix client run build`),
   the output directory (`client/dist`) and the Vite framework preset.
   ⚠️ Do **not** set the Root Directory to `client` — the `api/` serverless
   functions live at the repo root and would be skipped.
4. Click **Deploy**. Without any env vars the site works in demo mode
   (goals in localStorage, per browser).
5. Open your `*.vercel.app` URL — add a goal, check it off, and watch the
   points and streak update.

### Turn on the persistent live backend (MongoDB Atlas, free tier)

Demo mode is fine for a quick look, but goals only live in one browser. For
a real shared backend:

1. Create a free cluster on [MongoDB Atlas](https://www.mongodb.com/atlas)
   (free M0 tier): **Create → Shared (M0) → pick a region → Create**.
2. In Atlas: **Database Access → Add New Database User** (username +
   password, read/write on any database), then **Network Access → Add IP
   Address → Allow Access from Anywhere (`0.0.0.0/0`)** — Vercel's IPs
   change, so Atlas needs this for the serverless functions to connect.
3. **Database → Connect → Drivers → copy the connection string** — it looks
   like `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/slayyourday?retryWrites=true&w=majority`
   (replace `<username>` / `<password>`, keep the database name
   `slayyourday`).
4. In Vercel: **Project → Settings → Environment Variables → add
   `MONGODB_URI` = that connection string** (Production + Preview), then
   **Deployments → Redeploy** so the new variable is picked up.
5. Open the site — the demo banner should be gone, and goals now persist in
   MongoDB for every device. Check it with `GET https://<your-app>.vercel.app/api/health`
   → `"storage": "mongodb"`.

> What Zabeeh still needs to do himself: create the Atlas account/cluster
> and paste the `MONGODB_URI` into Vercel — the code is ready, but the
> database credentials are his. Without them the site still works, in demo mode.

### AI study plan (Google Gemini, free tier)

The "AI study plan" section calls `POST /api/ai-plan`, which asks Google
Gemini (`gemini-3.5-flash-lite`) to build a day-by-day study plan from your subject,
goal, exam date and minutes per day, and returns it as JSON
`{ plan: [{day, title, tasks: [], minutes}], tip }`. The plan is shown on the
page only — it is not saved to the database.

To turn it on:

1. Get a free API key at [Google AI Studio](https://aistudio.google.com)
   (**Get API Key → Create API Key** — the free tier is enough for this).
2. In Vercel: **Project → Settings → Environment Variables → add
   `GEMINI_API_KEY` = that key** (Production + Preview), then
   **Deployments → Redeploy**.
3. Locally, run with `GEMINI_API_KEY="your-key" npm run dev` (or put it in
   a local `.env` file — never commit `.env` to GitHub; it is gitignored).

Without a key the endpoint honestly returns `503 {code: "NO_AI_KEY"}` and the
button shows that message — it never invents a fake plan. If Gemini itself
errors, its status is passed through honestly.

## How to run it locally

```bash
# 1. Install dependencies (from the project root)
npm run install-all

# 2. Start the backend (http://localhost:5000) and frontend (http://localhost:5173)
npm run dev
```

Then open **http://localhost:5173** in your browser. With the backend running,
the app uses the Express API (MongoDB if `MONGODB_URI` is set, otherwise the
local JSON file in `server/data.json`).

To run each part separately:

```bash
npm --prefix server start          # backend only, http://localhost:5000
npm --prefix client run dev        # frontend only, http://localhost:5173
npm --prefix client run build      # production build of the frontend
```

### Using MongoDB (optional)

```bash
MONGODB_URI="mongodb://localhost:27017/slayyourday" npm --prefix server start
```

The API is identical either way — the frontend never needs to know which
storage is in use. Check `GET http://localhost:5000/api/health` to see the
active storage (`"mongodb"` or `"file"`).

## Push to GitHub

```bash
git init
git add .
git commit -m "SlayYourDay — gamified study tracker for SLAY HACKS 2026"
git branch -M main
git remote add origin https://github.com/Zabeeh-Ullah-Dev/slayyourday.git
git push -u origin main
```

(`node_modules/`, `dist/` and `server/data.json` are already gitignored.)

## API

Same endpoints on every deployment — Express locally, Vercel Serverless
Functions live. `GET /api/health` reports the active storage:
`"mongodb"`, `"file"` (Express only) or `"none"` (serverless, no database —
demo mode). Data endpoints return `503 {code: "NO_DATABASE"}` on Vercel
when no `MONGODB_URI` is set.

| Method | Endpoint | What it does |
| ------ | -------- | ------------ |
| GET | `/api/health` | Server status + active storage |
| GET | `/api/goals?date=YYYY-MM-DD&subject=Programming` | List goals (optional filters) |
| POST | `/api/goals` | Add a goal — `{subject, task, minutes}` |
| PUT | `/api/goals/:id` | Edit a goal |
| PATCH | `/api/goals/:id/toggle` | Check off / un-check a goal (awards points, updates streak) |
| DELETE | `/api/goals/:id` | Delete a goal |
| GET | `/api/stats` | Total points, streak, today's goals, weekly chart data |
| POST | `/api/ai-plan` | AI study plan — `{subject, goal, examDate?, minutesPerDay?, days?}` → `{plan: [{day, title, tasks: [], minutes}], tip}`; `503 NO_AI_KEY` when `GEMINI_API_KEY` is not set |

## Project structure

```
slayyourday/
├── api/                    # Vercel Serverless Functions (live backend)
│   ├── health.js           # GET /api/health
│   ├── goals.js            # GET/POST /api/goals
│   ├── goals/[id].js       # PUT/DELETE /api/goals/:id
│   ├── goals/[id]/toggle.js# PATCH /api/goals/:id/toggle
│   ├── stats.js            # GET /api/stats
│   ├── ai-plan.js          # POST /api/ai-plan (Gemini study-plan generator)
│   └── _helpers.js         # Shared CORS / body / NO_DATABASE helpers (not a route)
├── client/                 # React + Vite frontend
│   ├── src/App.jsx         # Dashboard, goals, weekly chart, AI study plan, localStorage fallback
│   └── src/App.css         # All styling (responsive, mobile-friendly)
├── server/
│   ├── lib.js              # Shared points/streak/stats logic (Express + serverless)
│   ├── db.js               # Shared MongoDB access (cached Mongoose connection)
│   ├── index.js            # Express API + MongoDB/file storage (local dev)
│   └── data.json           # Local goals data (created on first run)
├── screenshots/
│   └── dashboard.png       # Dashboard screenshot
├── vercel.json             # Vercel config (builds client/, deploys api/ as functions)
└── README.md
```

## Screenshots

![SlayYourDay dashboard](screenshots/dashboard.png)

## Future ideas

- Reminders / notifications for study time
- Leaderboard with friends
- Badges for 7-day, 30-day and 100-day streaks
- Subject-wise stats and focus timer
