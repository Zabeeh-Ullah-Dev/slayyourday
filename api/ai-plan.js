/**
 * POST /api/ai-plan — generate an adaptive study plan with Gemini.
 * Uses server/ai-coach.js generateStudyPlan (model gemini-3.5-flash-lite,
 * with the off-topic guard built in), saves it as the active plan in the
 * MongoDB AppState doc, and returns the hydrated payload the frontend
 * expects ({ plan, tip, ...state }).
 */
const { setCors, send, readBody, requireDb, workspaceId } = require('./_helpers.js');
const { generateStudyPlan } = require('../server/ai-coach.js');
const { buildDatedPlanDays, dateStr, newId } = require('../server/study-logic.js');
const { updateAppStateMongo, checkAiQuota, AI_QUOTA_EXCEEDED } = require('../server/db.js');
const { loadHydrated } = require('../server/state.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const body = await readBody(req);
    const ws = workspaceId(req);
    if (!(await checkAiQuota(ws))) return send(res, 429, AI_QUOTA_EXCEEDED);
    const aiRes = await generateStudyPlan(body || {});
    if (!aiRes.ok) {
      return send(res, aiRes.status, { error: aiRes.error, code: aiRes.code });
    }
    const today = new Date();
    const subject = String(body.subject || 'Programming').trim();
    const goal = String(body.goal || '').trim();
    const examDate = body.examDate ? String(body.examDate) : '';
    const minutesPerDay = Math.min(480, Math.max(10, Number(body.minutesPerDay) || 35));
    const newPlan = {
      id: newId('plan'),
      subject,
      goal,
      examDate,
      minutesPerDay,
      createdDate: dateStr(today),
      tip: aiRes.data.tip,
      coachNote: aiRes.data.coachNote || aiRes.data.tip,
      days: buildDatedPlanDays(aiRes.data.plan, today),
      adaptationHistory: [],
    };
    await updateAppStateMongo((state) => { state.activePlan = newPlan; }, ws);
    const hydrated = await loadHydrated(ws);
    return send(res, 200, { plan: aiRes.data.plan, tip: aiRes.data.tip, ...hydrated });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
