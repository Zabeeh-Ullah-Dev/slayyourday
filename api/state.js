/**
 * GET /api/state — hydrated app state for the refactored frontend.
 *
 * The refactored frontend (commit e4af5c2) loads everything from this one
 * endpoint on startup. The old api/*.js functions only covered goals/stats,
 * so /api/state did not exist on Vercel and the app showed
 * "Request failed (404)" with empty stats.
 *
 * This function answers from MongoDB (the live backend): real goals and
 * stats via the existing server/lib + server/db helpers. The newer
 * plan/focus/quiz state (activePlan, focusSessions, quizzes) is not yet
 * stored in MongoDB — the refactor keeps it in a local file (server/data.json)
 * which cannot persist on Vercel serverless — so those come back empty for
 * now instead of 404ing. That keeps the Overview working with real data
 * while the plan/focus/quiz endpoints are ported.
 */
const { setCors, send, requireDb } = require('./_helpers');
const { computeStats } = require('../server/lib');
const { listGoalsMongo } = require('../server/db');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const goals = await listGoalsMongo();
    const stats = computeStats(goals);
    return send(res, 200, {
      goals,
      stats,
      activePlan: null,
      yesterdaySummary: null,
      focusSessions: [],
      quizzes: [],
    });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
