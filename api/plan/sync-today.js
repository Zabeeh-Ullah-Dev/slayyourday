/**
 * POST /api/plan/sync-today — copy today's plan tasks into today's goals.
 * Mirrors server.ts: skips tasks already present as goals today.
 * Goals are written to the MongoDB Goal collection; the plan itself is
 * unchanged, so no AppState write is needed here.
 */
const { setCors, send, requireDb } = require('../../_helpers');
const { dateStr, createGoal } = require('../../../server/study-logic');
const { loadAppStateMongo, saveGoalMongo, listGoalsMongo } = require('../../../server/db');
const { loadHydrated } = require('../../../server/state');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const today = dateStr();
    const appState = await loadAppStateMongo();
    let added = 0;
    if (appState.activePlan) {
      const todayDay =
        appState.activePlan.days.find((d) => d.date === today) || appState.activePlan.days[0];
      if (todayDay) {
        const goals = await listGoalsMongo();
        const existingLower = new Set(
          goals.filter((g) => g.createdDate === today).map((g) => g.task.toLowerCase())
        );
        const perTaskMinutes = Math.max(
          10,
          Math.round(todayDay.minutes / Math.max(1, todayDay.tasks.length))
        );
        for (const t of todayDay.tasks) {
          if (!existingLower.has(t.text.toLowerCase())) {
            const g = createGoal({
              subject: appState.activePlan.subject,
              task: t.text,
              minutes: perTaskMinutes,
              createdDate: today,
              sourcePlanDay: todayDay.day,
            });
            g.completed = t.completed;
            g.completedDate = t.completed ? today : null;
            await saveGoalMongo(g);
            existingLower.add(t.text.toLowerCase());
            added += 1;
          }
        }
      }
    }
    return send(res, 200, { addedCount: added, ...(await loadHydrated()) });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
