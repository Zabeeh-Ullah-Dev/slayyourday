/**
 * POST /api/ai-plan — AI study-plan generator (Google Gemini).
 * Body: { subject, goal, examDate?, minutesPerDay?, days? }
 * Returns { plan: [{day, title, tasks: [], minutes}], tip }.
 * 503 NO_AI_KEY when GEMINI_API_KEY is not set; Gemini errors are
 * passed through honestly — no plan is ever invented.
 */
const { setCors, send, readBody } = require('./_helpers');
const { generateAiPlan } = require('../server/ai-plan');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    const body = await readBody(req);
    const { status, body: out } = await generateAiPlan(body);
    return send(res, status, out);
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
