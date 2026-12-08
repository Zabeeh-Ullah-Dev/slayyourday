/**
 * POST /api/quiz/generate — generate a 3-question AI quiz from today's
 * studied topics. Mirrors server.ts: topics come from custom topics, else
 * today's completed goals + today's plan tasks; stores the quiz in the
 * MongoDB AppState doc (max 25 kept).
 */
const { setCors, send, readBody, requireDb } = require('../_helpers');
const { generateDailyQuiz } = require('../../server/ai-coach');
const { dateStr, newId } = require('../../server/study-logic');
const { loadAppStateMongo, updateAppStateMongo, listGoalsMongo } = require('../../server/db');
const { loadHydrated } = require('../../server/state');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const body = await readBody(req);
    const current = await loadAppStateMongo();
    const today = dateStr();
    const customTopics = Array.isArray(body?.topics)
      ? body.topics.map((t) => String(t).trim()).filter(Boolean)
      : [];
    const goals = await listGoalsMongo();
    const completedToday = goals
      .filter((g) => g.createdDate === today && g.completed)
      .map((g) => g.task);
    const allToday = goals.filter((g) => g.createdDate === today).map((g) => g.task);
    const planToday =
      current.activePlan?.days.find((d) => d.date === today)?.tasks.map((t) => t.text) || [];
    const sourceTopics = Array.from(
      new Set(
        customTopics.length > 0
          ? customTopics
          : completedToday.length > 0
            ? [...completedToday, ...planToday.slice(0, 2)]
            : [...allToday, ...planToday]
      )
    ).slice(0, 5);
    const subject =
      String(body?.subject || '').trim() ||
      current.activePlan?.subject ||
      goals.find((g) => g.createdDate === today)?.subject ||
      'Programming';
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
    });
    const hydrated = await loadHydrated();
    return send(res, 201, { quiz, ...hydrated });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
