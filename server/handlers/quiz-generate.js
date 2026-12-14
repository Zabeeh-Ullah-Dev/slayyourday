/**
 * POST /api/quiz/generate — generate a 3-question AI quiz from today's
 * studied topics. Mirrors server.ts: topics come from custom topics, else
 * today's completed goals + today's plan tasks; stores the quiz in the
 * MongoDB AppState doc (max 25 kept).
 */
const { setCors, send, readBody, requireDb, workspaceId } = require('../../api/_helpers.js');
const { generateDailyQuiz } = require('../ai-coach.js');
const { dateStr, newId } = require('../study-logic.js');
const { loadAppStateMongo, updateAppStateMongo, listGoalsMongo, checkAiQuota, AI_QUOTA_EXCEEDED } = require('../db.js');
const { loadHydrated } = require('../state.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const ws = workspaceId(req);
    const body = await readBody(req);
    const current = await loadAppStateMongo(ws);
    const today = dateStr();
    const customTopics = Array.isArray(body?.topics)
      ? body.topics.map((t) => String(t).trim()).filter(Boolean)
      : [];
    const goals = await listGoalsMongo(ws);
    const completedToday = goals
      .filter((g) => g.createdDate === today && g.completed)
      .map((g) => g.task);
    const allToday = goals.filter((g) => g.createdDate === today).map((g) => g.task);
    const planToday =
      current.activePlan?.days.find((d) => d.date === today)?.tasks.map((t) => t.text) || [];
    let sourceTopics = Array.from(
      new Set(
        customTopics.length > 0
          ? customTopics
          : completedToday.length > 0
            ? [...completedToday, ...planToday.slice(0, 2)]
            : [...allToday, ...planToday]
      )
    ).slice(0, 5);
    if (sourceTopics.length === 0) {
      // No goals or plan tasks dated today (e.g. the plan has ended).
      // Fall back to the most recent study material instead of erroring:
      // the last plan day's tasks, then the newest goals, then the plan goal.
      const planDays = current.activePlan?.days || [];
      const lastPlanDay = planDays[planDays.length - 1];
      const recentGoalTasks = [...goals]
        .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || '')))
        .map((g) => g.task);
      sourceTopics = Array.from(
        new Set([
          ...(lastPlanDay?.tasks.map((t) => t.text) || []),
          ...recentGoalTasks,
          ...(current.activePlan?.goal ? [current.activePlan.goal] : []),
        ])
      ).slice(0, 5);
    }
    const subject =
      String(body?.subject || '').trim() ||
      current.activePlan?.subject ||
      goals.find((g) => g.createdDate === today)?.subject ||
      'Programming';
    if (!(await checkAiQuota(ws))) return send(res, 429, AI_QUOTA_EXCEEDED);
    const aiRes = await generateDailyQuiz({
      subject,
      topics: sourceTopics,
      planGoal: current.activePlan?.goal,
    });
    if (!aiRes.ok) {
      return send(res, aiRes.status, { error: aiRes.error, code: aiRes.code });
    }
    const now = new Date();
    const quiz = {
      id: newId('quiz'),
      date: dateStr(now),
      timestamp: now.toISOString(),
      subject,
      sourceTopics,
      questions: aiRes.questions,
      answers: [],
      score: 0,
      total: aiRes.questions.length,
      bonusPoints: 0,
      missedTopics: [],
      completed: false,
    };
    await updateAppStateMongo((state) => {
      state.quizzes.unshift(quiz);
      state.quizzes = state.quizzes.slice(0, 25);
    }, ws);
    const hydrated = await loadHydrated(ws);
    return send(res, 201, { quiz, ...hydrated });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
