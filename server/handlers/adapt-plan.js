/**
 * POST /api/ai/adapt-plan — adapt the active plan to yesterday's reality.
 * Mirrors server.ts: analyzes yesterday, asks Gemini (ai-coach) to rewrite
 * the upcoming days, applies the adaptation to the MongoDB AppState doc.
 */
const { setCors, send, requireDb, workspaceId } = require('../../api/_helpers.js');
const { adaptStudyPlan } = require('../ai-coach.js');
const { analyzeYesterdayPerformance, applyPlanAdaptation, dateStr } = require('../study-logic.js');
const { loadAppStateMongo, updateAppStateMongo, checkAiQuota, AI_QUOTA_EXCEEDED } = require('../db.js');
const { listGoalsMongo } = require('../db.js');
const { loadHydrated } = require('../state.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const ws = workspaceId(req);
    const current = await loadAppStateMongo(ws);
    if (!current.activePlan) {
      return send(res, 400, { error: 'Create a study plan first so the AI coach has a schedule to adapt.' });
    }
    const now = new Date();
    const today = dateStr(now);
    const goals = await listGoalsMongo(ws);
    const yesterdaySummary = analyzeYesterdayPerformance(goals, current.activePlan, current.focusSessions, now);
    if (!(await checkAiQuota(ws))) return send(res, 429, AI_QUOTA_EXCEEDED);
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
    }, ws);
    const hydrated = await loadHydrated(ws);
    return send(res, 200, { adaptation: aiRes.data, ...hydrated });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
