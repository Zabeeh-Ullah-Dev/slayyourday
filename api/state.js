/**
 * GET /api/state — hydrated app state for the refactored frontend.
 * Goals from the MongoDB Goal collection, activePlan/focusSessions/quizzes
 * from the single AppState doc, stats + yesterdaySummary computed by
 * server/study-logic.js. Same shape as server.ts buildHydratedPayload().
 */
const { setCors, send, requireDb, workspaceId } = require('./_helpers.js');
const { loadHydrated } = require('../server/state.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    return send(res, 200, await loadHydrated(workspaceId(req)));
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
