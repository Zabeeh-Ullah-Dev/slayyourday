/**
 * POST /api/plan/add-review-task — add a targeted review task for a quiz
 * topic to tomorrow's plan day (or, with no active plan, as a goal today).
 * Mirrors server.ts.
 */
const { setCors, send, readBody, requireDb, workspaceId } = require('../../api/_helpers.js');
const { offsetDateStr, dateStr, createGoal, newId } = require('../study-logic.js');
const { updateAppStateMongo, saveGoalMongo } = require('../db.js');
const { loadHydrated } = require('../state.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const ws = workspaceId(req);
    const body = await readBody(req);
    const topic = String(body?.topic || '').trim();
    const subject = String(body?.subject || 'Programming').trim();
    if (!topic) return send(res, 400, { error: 'Topic is required.' });
    const tomorrow = offsetDateStr(1);
    let addedGoal = null;
    await updateAppStateMongo((state) => {
      const reviewText = `Quick review & 2 practice examples: ${topic}`;
      if (state.activePlan) {
        const tomorrowDay = state.activePlan.days.find((d) => d.date === tomorrow);
        if (tomorrowDay) {
          const exists = tomorrowDay.tasks.some((t) =>
            t.text.toLowerCase().includes(topic.toLowerCase())
          );
          if (!exists) {
            tomorrowDay.tasks.unshift({ id: newId('rev'), text: reviewText, completed: false });
            tomorrowDay.minutes = Math.min(480, tomorrowDay.minutes + 10);
            tomorrowDay.adaptedNote = `Added targeted review for "${topic}" from your daily quiz.`;
          }
        }
      } else {
        addedGoal = createGoal({ subject, task: reviewText, minutes: 15, createdDate: dateStr() });
      }
    }, ws);
    if (addedGoal) await saveGoalMongo({ ...addedGoal, workspaceId: ws });
    return send(res, 200, await loadHydrated(ws));
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
