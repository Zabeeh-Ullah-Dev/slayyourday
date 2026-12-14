/**
 * POST /api/plan/sync-today — copy today's plan tasks into today's goals.
 * Mirrors server.ts: skips tasks already present as goals today.
 * Goals are written to the MongoDB Goal collection; the plan itself is
 * unchanged, so no AppState write is needed here.
 */
const { setCors, send, requireDb, workspaceId } = require('../../api/_helpers.js');
const { dateStr, createGoal } = require('../study-logic.js');
const { loadAppStateMongo, saveGoalMongo, listGoalsMongo } = require('../db.js');
const { loadHydrated } = require('../state.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const ws = workspaceId(req);
    const today = dateStr();
    const appState = await loadAppStateMongo(ws);
    let added = 0;
    if (appState.activePlan) {
      const todayDay =
        appState.activePlan.days.find((d) => d.date === today) || appState.activePlan.days[0];
      if (todayDay) {
        const goals = await listGoalsMongo(ws);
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
            g.workspaceId = ws;
            g.completed = t.completed;
            g.completedDate = t.completed ? today : null;
            await saveGoalMongo(g);
            existingLower.add(t.text.toLowerCase());
            added += 1;
          }
        }
      }
    }
    return send(res, 200, { addedCount: added, ...(await loadHydrated(ws)) });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
