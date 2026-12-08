/**
 * GET /api/health — always answers 200 so the frontend can tell whether a
 * live backend exists. storage is "mongodb" when connected, "none" when no
 * MONGODB_URI is set (demo mode — goals live in the browser instead).
 */
const { setCors, send } = require('./_helpers.js');
const { ensureDb } = require('../server/db.js');

module.exports = async (req, res) => {
  if (setCors(req, res)) return;
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
  const connected = await ensureDb();
  send(res, 200, {
    ok: true,
    storage: connected ? 'mongodb' : 'none',
    ...(connected ? {} : {
      message: 'No MONGODB_URI set. Add one in Vercel (Project → Settings → Environment Variables) to enable the persistent live backend; without it the site runs in demo mode.',
    }),
  });
};
