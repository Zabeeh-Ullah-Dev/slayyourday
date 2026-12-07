/**
 * /api/goals/:id/toggle — PATCH: check off / un-check a goal.
 * Completing a goal awards 10 points + 1 per 10 minutes (server/lib.js).
 */
const { setCors, send, requireDb } = require('../../_helpers');
const { todayStr } = require('../../../server/lib');
const { listGoalsMongo, saveGoalMongo } = require('../../../server/db');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'PATCH') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const id = req.query.id;
    const goals = await listGoalsMongo();
    const goal = goals.find((g) => g.id === id);
    if (!goal) return send(res, 404, { error: 'Goal not found.' });
    goal.completed = !goal.completed;
    goal.completedDate = goal.completed ? todayStr() : null;
    return send(res, 200, await saveGoalMongo(goal));
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
