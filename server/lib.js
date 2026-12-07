/**
 * SlayYourDay — shared logic (pure, no I/O, no dependencies).
 *
 * Used by BOTH:
 *  - the Express backend (server/index.js, local dev / full deployment)
 *  - the Vercel Serverless Functions (api/*.js, live on Vercel)
 * so points, streaks and stats are calculated exactly the same way
 * everywhere. Do not duplicate this logic anywhere else.
 */
const todayStr = (d = new Date()) => d.toISOString().slice(0, 10);

const pointsFor = (g) => (g.completed ? 10 + Math.floor((g.minutes || 0) / 10) : 0);

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function computeStats(goals) {
  const today = todayStr();
  const todays = goals.filter((g) => g.createdDate === today);
  const totalPoints = goals.reduce((s, g) => s + pointsFor(g), 0);
  const completedCount = goals.filter((g) => g.completed).length;

  // Streak: consecutive days (ending today, or yesterday if nothing done today yet)
  // with at least one completed goal.
  const doneDays = new Set(
    goals.filter((g) => g.completed && g.completedDate).map((g) => g.completedDate)
  );
  let streak = 0;
  const cursor = new Date();
  if (!doneDays.has(todayStr(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (doneDays.has(todayStr(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Weekly chart: last 7 days, points earned per day.
  const weekly = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const day = todayStr(d);
    const dayGoals = goals.filter((g) => g.completedDate === day);
    weekly.push({
      date: day,
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      points: dayGoals.reduce((s, g) => s + pointsFor(g), 0),
      completed: dayGoals.length,
    });
  }
  const maxPoints = Math.max(10, ...weekly.map((w) => w.points));
  return { today, totalPoints, completedCount, totalGoals: goals.length, streak, todays, weekly, maxPoints };
}

/** Validate a goal-creation body. Returns an error string, or null if valid. */
function validateNewGoal(body) {
  const { subject, task, minutes } = body || {};
  if (!subject || !task || !minutes || Number(minutes) <= 0) {
    return 'subject, task and a minutes target (> 0) are required.';
  }
  return null;
}

function newGoal(body) {
  return {
    id: newId(),
    subject: String(body.subject).trim(),
    task: String(body.task).trim(),
    minutes: Number(body.minutes),
    completed: false,
    createdDate: todayStr(),
    completedDate: null,
  };
}

module.exports = { todayStr, pointsFor, newId, computeStats, validateNewGoal, newGoal };
