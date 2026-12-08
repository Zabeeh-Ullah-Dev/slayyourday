/**
 * Shared helpers for the Vercel Serverless Functions (api/*.js).
 * Files starting with "_" under api/ are NOT turned into routes by Vercel.
 */
const { ensureDb, NO_DATABASE } = require('../server/db.js');

function setCors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

function send(res, status, data) {
  res.status(status).json(data);
}

/** Read a JSON body — Vercel usually parses it already, but be defensive. */
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  // Raw stream (e.g. when invoked outside Vercel).
  if (typeof req.on === 'function') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8');
    if (!text) return {};
    try { return JSON.parse(text); } catch { return {}; }
  }
  return {};
}

/**
 * Ensure MongoDB is connected. If not, answer 503 NO_DATABASE and return
 * false. Serverless has no persistent filesystem, so there is deliberately
 * no file-storage fallback here — the frontend then switches to demo mode.
 */
async function requireDb(res) {
  const ok = await ensureDb();
  if (!ok) send(res, 503, NO_DATABASE);
  return ok;
}

module.exports = { setCors, send, readBody, requireDb };
