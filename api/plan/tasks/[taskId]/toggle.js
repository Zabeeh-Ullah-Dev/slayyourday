/**
 * PATCH /api/plan/tasks/:taskId/toggle — toggle a plan task done/not done.
 * Mirrors server.ts, including mirroring the matching goal (same date +
 * same task text, case-insensitive) in the MongoDB Goal collection.
 */
const { setCors, send, requireDb } = require('../../_helpers');
const { dateStr } = require('../../../server/study-logic');
const { updateAppStateMongo, listGoalsMongo, saveGoalMongo } = require('../../../server/db');
const { loadHydrated } = require('../../../server/state');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'PATCH') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const taskId = req.query.taskId;
    let toggled = null;
    let toggledDay = null;
    const { result } = await updateAppStateMongo((state) => {
      if (!state.activePlan) return null;
      for (const day of state.activePlan.days) {
        const task = day.tasks.find((t) => t.id === taskId);
        if (task) {
          task.completed = !task.completed;
          toggled = task;
          toggledDay = day;
          return task;
        }
      }
      return null;
    });
    if (!result) return send(res, 404, { error: 'Plan task not found.' });
    // Mirror the matching goal, as server.ts does.
    const goals = await listGoalsMongo();
    const lower = toggled.text.toLowerCase();
    const matching = goals.find(
      (g) => g.createdDate === toggledDay.date && g.task.toLowerCase() === lower
    );
    if (matching) {
      matching.completed = toggled.completed;
      matching.completedDate = toggled.completed ? dateStr() : null;
      await saveGoalMongo(matching);
    }
    const hydrated = await loadHydrated();
    return send(res, 200, { task: result, ...hydrated });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
