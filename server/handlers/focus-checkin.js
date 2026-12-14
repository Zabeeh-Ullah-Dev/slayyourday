/**
 * POST /api/focus/checkin — log a focus session and get the AI coach's
 * reply + tomorrow's adjustment. Mirrors server.ts: asks Gemini
 * (ai-coach processFocusCheckin), applies the tomorrow adjustment to the
 * active plan in the MongoDB AppState doc, optionally marks the linked
 * goal done, and stores the session (max 40 kept).
 */
const { setCors, send, readBody, requireDb, workspaceId } = require('../../api/_helpers.js');
const { processFocusCheckin } = require('../ai-coach.js');
const {
  applyCheckinAdjustmentToTomorrow,
  dateStr,
  offsetDateStr,
  newId,
  pointsForFocusSession,
} = require('../study-logic.js');
const {
  loadAppStateMongo,
  updateAppStateMongo,
  listGoalsMongo,
  saveGoalMongo,
  checkAiQuota,
  AI_QUOTA_EXCEEDED,
} = require('../db.js');
const { loadHydrated } = require('../state.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const ws = workspaceId(req);
    const body = await readBody(req);
    const taskTitle = String(body.taskTitle || '').trim();
    const subject = String(body.subject || 'Programming').trim();
    const plannedMinutes = Math.min(180, Math.max(1, Number(body.plannedMinutes) || 25));
    const actualMinutes = Math.min(180, Math.max(1, Number(body.actualMinutes) || plannedMinutes));
    const feelingRaw = String(body.feeling || 'solid');
    const validFeelings = ['smooth', 'solid', 'tough', 'distracted'];
    const feeling = validFeelings.includes(feelingRaw) ? feelingRaw : 'solid';
    const note = String(body.note || '').trim().slice(0, 400);
    const goalId = body.goalId ? String(body.goalId) : null;
    const markGoalDone = Boolean(body.markGoalDone);
    if (!taskTitle) {
      return send(res, 400, { error: 'Task title is required to log a focus check-in.' });
    }
    const current = await loadAppStateMongo(ws);
    const now = new Date();
    const tomorrow = offsetDateStr(1, now);
    const tomorrowDay = current.activePlan?.days.find((d) => d.date === tomorrow) || null;
    if (!(await checkAiQuota(ws))) return send(res, 429, AI_QUOTA_EXCEEDED);
    const aiRes = await processFocusCheckin({
      subject,
      taskTitle,
      plannedMinutes,
      actualMinutes,
      feeling,
      note,
      activePlan: current.activePlan,
      tomorrowDay,
    });
    if (!aiRes.ok) {
      return send(res, aiRes.status, { error: aiRes.error, code: aiRes.code });
    }
    let session = null;
    await updateAppStateMongo((state) => {
      let tomorrowDiff = null;
      if (state.activePlan && aiRes.data.shouldAdjustTomorrow && aiRes.data.tomorrowTasks.length > 0) {
        const applied = applyCheckinAdjustmentToTomorrow(
          state.activePlan,
          {
            tomorrowTitle: aiRes.data.tomorrowTitle,
            tomorrowMinutes: aiRes.data.tomorrowMinutes,
            tomorrowTasks: aiRes.data.tomorrowTasks,
            rationale: aiRes.data.rationale,
          },
          now
        );
        state.activePlan = applied.updatedPlan;
        tomorrowDiff = applied.diff;
      }
      session = {
        id: newId('focus'),
        date: dateStr(now),
        timestamp: now.toISOString(),
        subject,
        taskTitle,
        goalId,
        plannedMinutes,
        actualMinutes,
        feeling,
        note,
        coachReply: aiRes.data.coachReply,
        tomorrowAdjustment: tomorrowDiff,
        bonusPoints: pointsForFocusSession(actualMinutes),
      };
      state.focusSessions.unshift(session);
      state.focusSessions = state.focusSessions.slice(0, 40);
      return session;
    }, ws);
    if (markGoalDone && goalId) {
      const goals = await listGoalsMongo(ws);
      const linked = goals.find((g) => g.id === goalId);
      if (linked && !linked.completed) {
        linked.completed = true;
        linked.completedDate = dateStr(now);
        await saveGoalMongo(linked);
      }
    }
    const hydrated = await loadHydrated(ws);
    return send(res, 201, { session, ...hydrated });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
