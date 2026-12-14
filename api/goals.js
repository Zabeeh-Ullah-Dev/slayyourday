/**
 * /api/goals
 *   GET  — list goals (optional ?date=YYYY-MM-DD&subject=Programming)
 *   POST — add a goal {subject, task, minutes}
 */
const { setCors, send, readBody, requireDb, workspaceId } = require('./_helpers.js');
const { validateNewGoal, newGoal } = require('../server/lib.js');
const { listGoalsMongo, saveGoalMongo } = require('../server/db.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (!(await requireDb(res))) return;
    if (req.method === 'GET') {
      const goals = await listGoalsMongo(workspaceId(req));
      const { date, subject } = req.query || {};
      return send(res, 200, goals.filter(
        (g) => (!date || g.createdDate === date) && (!subject || g.subject === subject)
      ));
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      const err = validateNewGoal(body);
      if (err) return send(res, 400, { error: err });
      return send(res, 201, await saveGoalMongo({ ...newGoal(body), workspaceId: workspaceId(req) }));
    }
    return send(res, 405, { error: 'Method not allowed.' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
