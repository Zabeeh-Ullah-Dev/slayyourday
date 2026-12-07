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

## Tech stack

- **Frontend:** React 18 + Vite (no extra chart library — the weekly chart is
  plain CSS bars)
- **Backend:** Node.js + Express, REST API in `server/index.js`
- **Database:** MongoDB via Mongoose **when available**. If no `MONGODB_URI`
  is set, or MongoDB can't be reached, the server automatically falls back to
  local JSON file storage (`server/data.json`) — the app works fully with
  just `npm install` and `npm run dev`, no database server needed.
- **Vercel demo mode:** the frontend also works as a standalone static site —
  if no backend is detected it saves goals in the browser with localStorage,
  so the live Vercel demo needs no server or database at all.

## Deploy it live on Vercel 🚀 (no backend needed)

1. Push this folder to GitHub (see below).
2. On [vercel.com](https://vercel.com) click **Add New → Project → Import**
   the repo.
3. Leave the **Root Directory as the repo root** — `vercel.json` already sets
   the build command (`npm --prefix client install && npm --prefix client run build`),
   the output directory (`client/dist`) and the Vite framework preset.
4. **No environment variables are needed** for the demo. Click **Deploy**.
5. Open your `*.vercel.app` URL — add a goal, check it off, and watch the
   points and streak update. (Goals live in that browser's localStorage, so
   they are per-device in demo mode.)

> Alternative: set the Vercel **Root Directory to `client`** instead — the
> `client/vercel.json` then applies and the same Vite build runs.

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

| Method | Endpoint | What it does |
| ------ | -------- | ------------ |
| GET | `/api/health` | Server status + active storage |
| GET | `/api/goals?date=YYYY-MM-DD&subject=Programming` | List goals (optional filters) |
| POST | `/api/goals` | Add a goal — `{subject, task, minutes}` |
| PUT | `/api/goals/:id` | Edit a goal |
| PATCH | `/api/goals/:id/toggle` | Check off / un-check a goal (awards points, updates streak) |
| DELETE | `/api/goals/:id` | Delete a goal |
| GET | `/api/stats` | Total points, streak, today's goals, weekly chart data |

## Project structure

```
slayyourday/
├── client/                 # React + Vite frontend
│   ├── src/App.jsx         # Dashboard, goals, weekly chart, localStorage fallback
│   └── src/App.css         # All styling (responsive, mobile-friendly)
├── server/
│   ├── index.js            # Express API + MongoDB/file storage
│   └── data.json           # Local goals data (created on first run)
├── screenshots/
│   └── dashboard.png       # Dashboard screenshot
├── vercel.json             # Vercel config (builds client/ as a static site)
└── README.md
```

## Screenshots

![SlayYourDay dashboard](screenshots/dashboard.png)

## Future ideas

- Reminders / notifications for study time
- Leaderboard with friends
- Badges for 7-day, 30-day and 100-day streaks
- Subject-wise stats and focus timer
