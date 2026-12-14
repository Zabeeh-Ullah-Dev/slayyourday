/**
 * /api/goals/:id
 *   PUT    — edit a goal {subject?, task?, minutes?}
 *   DELETE — delete a goal
 */
const { setCors, send, readBody, requireDb, workspaceId } = require('../_helpers.js');
const { listGoalsMongo, saveGoalMongo, removeGoalMongo } = require('../../server/db.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (!(await requireDb(res))) return;
    const id = req.query.id;
    if (req.method === 'PUT') {
      const body = await readBody(req);
      const goals = await listGoalsMongo(workspaceId(req));
      const goal = goals.find((g) => g.id === id);
      if (!goal) return send(res, 404, { error: 'Goal not found.' });
      if (body.subject) goal.subject = String(body.subject).trim();
      if (body.task) goal.task = String(body.task).trim();
      if (body.minutes) goal.minutes = Math.min(480, Math.max(5, Number(body.minutes) || goal.minutes));
      return send(res, 200, await saveGoalMongo(goal));
    }
    if (req.method === 'DELETE') {
      await removeGoalMongo(id, workspaceId(req));
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: 'Method not allowed.' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
