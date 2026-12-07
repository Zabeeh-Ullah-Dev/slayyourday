/**
 * /api/stats — GET total points, streak, today's goals, weekly chart data.
 * Uses the exact same computeStats() as the Express backend (server/lib.js).
 */
const { setCors, send, requireDb } = require('./_helpers');
const { computeStats } = require('../server/lib');
const { listGoalsMongo } = require('../server/db');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    return send(res, 200, computeStats(await listGoalsMongo()));
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
