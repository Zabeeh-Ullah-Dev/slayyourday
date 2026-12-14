/**
 * /api/goals/:id/toggle — PATCH: check off / un-check a goal.
 * Completing a goal awards 10 points + 1 per 10 minutes (server/lib.js).
 */
const { setCors, send, requireDb, workspaceId } = require('../../_helpers.js');
const { todayStr } = require('../../../server/lib.js');
const { listGoalsMongo, saveGoalMongo, updateAppStateMongo } = require('../../../server/db.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'PATCH') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const id = req.query.id;
    const ws = workspaceId(req);
    const goals = await listGoalsMongo(ws);
    const goal = goals.find((g) => g.id === id);
    if (!goal) return send(res, 404, { error: 'Goal not found.' });
    goal.completed = !goal.completed;
    goal.completedDate = goal.completed ? todayStr() : null;
    const saved = await saveGoalMongo(goal);
    // Sync the matching active plan task, as server.ts does.
    await updateAppStateMongo((state) => {
      if (!state.activePlan) return;
      const lower = goal.task.toLowerCase();
      for (const day of state.activePlan.days) {
        for (const task of day.tasks) {
          if (task.text.toLowerCase() === lower) task.completed = goal.completed;
        }
      }
    }, ws);
    return send(res, 200, saved);
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
