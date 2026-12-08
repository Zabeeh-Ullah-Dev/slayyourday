/**
 * POST/PATCH dispatcher for the newer coach/focus/quiz endpoints.
 *
 * Vercel's Hobby plan allows at most 12 Serverless Functions per
 * deployment, and the port added 7 new route files (14 total), which made
 * the deployment fail with "No more than 12 Serverless Functions can be
 * added to a Deployment on the Hobby plan". So these 7 endpoints live in
 * server/handlers/ and are served by this ONE function instead, with
 * vercel.json rewrites mapping each path here with a ?route=... query
 * param (plus taskId / id for the dynamic routes).
 *
 * Total functions now: health, goals, goals/[id], goals/[id]/toggle,
 * stats, ai-plan, state, actions = 8.
 */
const { setCors, send } = require('./_helpers.js');

const HANDLERS = {
  'adapt-plan': require('../server/handlers/adapt-plan.js'),
  'plan-task-toggle': require('../server/handlers/plan-task-toggle.js'),
  'plan-sync-today': require('../server/handlers/plan-sync-today.js'),
  'plan-add-review-task': require('../server/handlers/plan-add-review-task.js'),
  'focus-checkin': require('../server/handlers/focus-checkin.js'),
  'quiz-generate': require('../server/handlers/quiz-generate.js'),
  'quiz-submit': require('../server/handlers/quiz-submit.js'),
};

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  try {
    const route = req.query && req.query.route;
    const handler = HANDLERS[route];
    if (!handler) return send(res, 404, { error: 'Unknown action.' });
    return handler(req, res);
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error: ' + e.message });
  }
};
