/**
 * POST /api/ai/adapt-plan — adapt the active plan to yesterday's reality.
 * Mirrors server.ts: analyzes yesterday, asks Gemini (ai-coach) to rewrite
 * the upcoming days, applies the adaptation to the MongoDB AppState doc.
 */
const { setCors, send, requireDb } = require('../_helpers');
const { adaptStudyPlan } = require('../../server/ai-coach');
const { analyzeYesterdayPerformance, applyPlanAdaptation, dateStr } = require('../../server/study-logic');
const { loadAppStateMongo, updateAppStateMongo } = require('../../server/db');
const { listGoalsMongo } = require('../../server/db');
const { loadHydrated } = require('../../server/state');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const current = await loadAppStateMongo();
    if (!current.activePlan) {
      return send(res, 400, { error: 'Create a study plan first so the AI coach has a schedule to adapt.' });
    }
    const now = new Date();
    const today = dateStr(now);
    const goals = await listGoalsMongo();
    const yesterdaySummary = analyzeYesterdayPerformance(goals, current.activePlan, current.focusSessions, now);
    const aiRes = await adaptStudyPlan({
      plan: current.activePlan,
      yesterdaySummary,
      recentSessions: current.focusSessions,
      recentQuizzes: current.quizzes,
      todayDate: today,
    });
    if (!aiRes.ok) {
      return send(res, aiRes.status, { error: aiRes.error, code: aiRes.code });
    }
    await updateAppStateMongo((state) => {
      if (!state.activePlan) return null;
      state.activePlan = applyPlanAdaptation(state.activePlan, aiRes.data, yesterdaySummary, now);
      return state.activePlan;
    });
    const hydrated = await loadHydrated();
    return send(res, 200, { adaptation: aiRes.data, ...hydrated });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
