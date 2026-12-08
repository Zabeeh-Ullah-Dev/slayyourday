/**
 * Shared AI study-plan logic — used by the Vercel Serverless Function
 * (api/ai-plan.js) and the Express backend (server/index.js), so both
 * deployments generate plans the same way.
 *
 * Calls Google Gemini (gemini-3.5-flash-lite) with the API key from the
 * GEMINI_API_KEY env var. Never logs the key. Never invents a plan:
 * if there is no key, or Gemini errors, the caller gets an honest
 * error status instead of a made-up plan.
 */

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callGemini(model, apiKey, prompt, fetchFn) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  return fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 800, responseMimeType: 'application/json' },
    }),
  });
}

/** Validate/normalise the request body. Returns { ok, value } or { ok:false, error }. */
function parseRequest(body = {}) {
  const subject = String(body.subject || '').trim();
  const goal = String(body.goal || '').trim();
  if (!subject) return { ok: false, error: 'Subject is required.' };
  if (!goal) return { ok: false, error: 'What you want to learn is required.' };
  const minutesPerDay = Math.min(480, Math.max(5, Number(body.minutesPerDay) || 30));
  let days = Number(body.days);
  if (!days || days < 1) {
    if (body.examDate) {
      const exam = new Date(String(body.examDate) + 'T00:00:00');
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      days = Math.ceil((exam - today) / 86400000);
      if (!Number.isFinite(days) || days < 1) days = 7;
    } else {
      days = 7;
    }
  }
  days = Math.min(30, Math.max(1, Math.round(days)));
  return { ok: true, value: { subject, goal, examDate: body.examDate ? String(body.examDate) : '', minutesPerDay, days } };
}

/** Strip markdown fences and parse the model's JSON. Throws on bad JSON. */
function parsePlanJson(text) {
  const cleaned = String(text || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
  return JSON.parse(cleaned);
}

function validatePlan(data, days) {
  if (!data || typeof data !== 'object') throw new Error('AI returned an invalid plan.');
  if (data.not_a_study_topic) {
    const err = new Error('That does not look like a study topic. Please enter something you want to learn, e.g. React hooks or Calculus.');
    err.status = 400;
    throw err;
  }
  if (!Array.isArray(data.plan) || data.plan.length === 0) throw new Error('AI returned an empty plan.');
  const plan = data.plan.slice(0, days).map((d, i) => ({
    day: Number(d.day) || i + 1,
    title: String(d.title || `Day ${i + 1}`).slice(0, 120),
    tasks: (Array.isArray(d.tasks) ? d.tasks : []).slice(0, 5).map((t) => String(t).slice(0, 200)),
    minutes: Math.min(480, Math.max(1, Number(d.minutes) || 30)),
  }));
  return { plan, tip: String(data.tip || '').slice(0, 500) };
}

/**
 * Generate a study plan. Returns { status, body } — the caller sends it.
 * fetchFn is injected for testing (defaults to global fetch).
 */
async function generateAiPlan(body, fetchFn = fetch) {
  const parsed = parseRequest(body);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
  const { subject, goal, examDate, minutesPerDay, days } = parsed.value;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      status: 503,
      body: {
        code: 'NO_AI_KEY',
        error: 'No Gemini API key is set. Add GEMINI_API_KEY (from Google AI Studio) in Vercel Environment Variables and redeploy to use the AI study plan.',
      },
    };
  }

  const prompt = [
    'You are a study coach. Create a concise day-by-day study plan.',
    `Subject: ${subject}`,
    `Goal: ${goal}`,
    examDate ? `Exam date: ${examDate}` : 'No exam date given.',
    `Study time available: ${minutesPerDay} minutes per day, for ${days} day(s).`,
    'First, check the goal is a real study topic — something a student can actually learn or revise (a subject, a skill, a chapter, an exam topic).',
    'If it is NOT a study topic — for example a place or country, a person, a random word, gibberish, or something unrelated to studying — do NOT invent a plan for it. Reply with JSON ONLY: {"not_a_study_topic": true}',
    'If it IS a study topic, reply with JSON ONLY, no other text, in exactly this shape:',
    '{"plan": [{"day": 1, "title": "short title", "tasks": ["task 1", "task 2"], "minutes": 30}], "tip": "one short study tip"}',
    'Keep tasks concrete and specific to the subject and goal. Minutes per day should add up to about the available minutes.',
  ].join('\n');

  // Gemini's free tier often returns 503 "high demand" for a minute or two,
  // then works on the next try. Retry the same model twice, then fall back
  // to the other model once, before giving the user an honest error.
  let resp = null;
  let data = null;
  let lastStatus = 503;
  let lastDetail = '';
  const attempts = [
    { model: GEMINI_MODELS[0], waitMs: 0 },
    { model: GEMINI_MODELS[0], waitMs: 3000 },
    { model: GEMINI_MODELS[1], waitMs: 5000 },
  ];
  for (const attempt of attempts) {
    if (attempt.waitMs) await sleep(attempt.waitMs);
    try {
      resp = await callGemini(attempt.model, apiKey, prompt, fetchFn);
    } catch (e) {
      return { status: 502, body: { error: 'Could not reach the Gemini API: ' + e.message } };
    }
    try { data = await resp.json(); } catch { data = null; }
    if (resp.ok) break;
    lastStatus = resp.status;
    lastDetail = data && data.error && data.error.message ? String(data.error.message).slice(0, 200) : '';
    if (resp.status !== 503 && resp.status !== 429) break;
    resp = null;
    data = null;
  }
  if (!resp) {
    return { status: lastStatus, body: { error: `Gemini API error (${lastStatus})${lastDetail ? ': ' + lastDetail : ''}. No plan was generated.` } };
  }
  if (!resp.ok) {
    const detail = data && data.error && data.error.message ? String(data.error.message).slice(0, 200) : '';
    return { status: resp.status, body: { error: `Gemini API error (${resp.status})${detail ? ': ' + detail : ''}. No plan was generated.` } };
  }
  try {
    const text = data && data.candidates && data.candidates[0] && data.candidates[0].content
      && data.candidates[0].content.parts && data.candidates[0].content.parts[0]
      ? data.candidates[0].content.parts[0].text : '';
    if (!text) return { status: 502, body: { error: 'Gemini returned an empty response. No plan was generated.' } };
    return { status: 200, body: validatePlan(parsePlanJson(text), days) };
  } catch (e) {
    if (e.status === 400) return { status: 400, body: { error: e.message } };
    return { status: 502, body: { error: 'Gemini returned a plan that could not be read: ' + e.message } };
  }
}

module.exports = { generateAiPlan, parseRequest, parsePlanJson, validatePlan };
