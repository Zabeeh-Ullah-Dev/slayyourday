/**
 * POST /api/quiz/:id/submit — score a quiz submission. Mirrors server.ts:
 * deterministic scoring via study-logic scoreQuizSubmission, stored in the
 * MongoDB AppState doc.
 */
const { setCors, send, readBody, requireDb, workspaceId } = require('../../api/_helpers.js');
const { scoreQuizSubmission } = require('../study-logic.js');
const { updateAppStateMongo } = require('../db.js');
const { loadHydrated } = require('../state.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    if (!(await requireDb(res))) return;
    const ws = workspaceId(req);
    const body = await readBody(req);
    const answers = Array.isArray(body?.answers) ? body.answers.map((a) => Number(a)) : [];
    const quizId = req.query.id;
    const { result } = await updateAppStateMongo((state) => {
      const quiz = state.quizzes.find((q) => q.id === quizId);
      if (!quiz) return null;
      const scored = scoreQuizSubmission(quiz.questions, answers);
      quiz.answers = answers;
      quiz.score = scored.score;
      quiz.total = scored.total;
      quiz.bonusPoints = scored.bonusPoints;
      quiz.missedTopics = scored.missedTopics;
      quiz.completed = true;
      return { quiz, scored };
    }, ws);
    if (!result) return send(res, 404, { error: 'Quiz not found.' });
    const hydrated = await loadHydrated(ws);
    return send(res, 200, { quiz: result.quiz, scored: result.scored, ...hydrated });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
