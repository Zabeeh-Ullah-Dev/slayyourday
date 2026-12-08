/**
 * /api/stats — GET total points, streak, today's goals, weekly chart data.
 * Uses the refactored computeStats() from server/study-logic.js so focus
 * sessions and completed quizzes count toward points, like server.ts does.
 */
const { setCors, send, requireDb } = require('./_helpers');
const { computeStats } = require('../server/study-logic');
const { listGoalsMongo, loadAppStateMongo } = require('../server/db');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const appState = await loadAppStateMongo();
    return send(res, 200, computeStats(await listGoalsMongo(), appState.focusSessions, appState.quizzes));
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
