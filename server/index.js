/**
 * SlayYourDay — backend (Express, local dev / full deployment)
 *
 * Storage order:
 *  1. MongoDB, if MONGODB_URI is set and connects.
 *  2. Otherwise local JSON file (server/data.json) — the app works
 *     fully with no database server at all, which is how the local demo runs.
 * The API is identical either way, so the frontend never cares.
 *
 * Points/streak/stats logic lives in server/lib.js and the MongoDB code in
 * server/db.js — both are shared with the Vercel Serverless Functions
 * (api/*.js), so every deployment calculates the same numbers.
 * NOTE: the file fallback is local-only. On Vercel (serverless) there is no
 * persistent filesystem, so api/*.js do NOT use it — they answer 503
 * NO_DATABASE instead. See api/health.js.
 */
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { todayStr, computeStats, validateNewGoal, newGoal } = require('./lib.js');
const { generateAiPlan } = require('./ai-plan.js');
const { ensureDb, listGoalsMongo, saveGoalMongo, removeGoalMongo } = require('./db.js');

const app = express();
const PORT = process.env.PORT || 5000;
const DATA_FILE = path.join(__dirname, 'data.json');

app.use(cors());
app.use(express.json());

// ---------- storage: MongoDB if available, else file ----------
let useMongo = false;

async function initStorage() {
  useMongo = await ensureDb();
  if (useMongo) console.log('Connected to MongoDB.');
  else console.log('MongoDB unavailable or not configured — using local file storage (server/data.json).');
}

function readFileGoals() {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')).goals || [];
  } catch { return []; }
}
function writeFileGoals(goals) {
  fs.writeFileSync(DATA_FILE, JSON.stringify({ goals }, null, 2));
}

async function listGoals() {
  if (useMongo) return listGoalsMongo();
  return readFileGoals();
}
async function saveGoal(goal) {
  if (useMongo) return saveGoalMongo(goal);
  const goals = readFileGoals();
  const i = goals.findIndex((g) => g.id === goal.id);
  if (i >= 0) goals[i] = goal; else goals.unshift(goal);
  writeFileGoals(goals);
  return goal;
}
async function removeGoal(id) {
  if (useMongo) { await removeGoalMongo(id); return; }
  writeFileGoals(readFileGoals().filter((g) => g.id !== id));
}

// ---------- routes ----------
app.get('/api/health', (req, res) => res.json({ ok: true, storage: useMongo ? 'mongodb' : 'file' }));

app.get('/api/goals', async (req, res) => {
  const goals = await listGoals();
  const { date, subject } = req.query;
  res.json(goals.filter((g) => (!date || g.createdDate === date) && (!subject || g.subject === subject)));
});

app.post('/api/goals', async (req, res) => {
  const err = validateNewGoal(req.body);
  if (err) return res.status(400).json({ error: err });
  res.status(201).json(await saveGoal(newGoal(req.body)));
});

app.put('/api/goals/:id', async (req, res) => {
  const goals = await listGoals();
  const goal = goals.find((g) => g.id === req.params.id);
  if (!goal) return res.status(404).json({ error: 'Goal not found.' });
  if (req.body.subject) goal.subject = String(req.body.subject).trim();
  if (req.body.task) goal.task = String(req.body.task).trim();
  if (req.body.minutes) goal.minutes = Number(req.body.minutes);
  res.json(await saveGoal(goal));
});

app.patch('/api/goals/:id/toggle', async (req, res) => {
  const goals = await listGoals();
  const goal = goals.find((g) => g.id === req.params.id);
  if (!goal) return res.status(404).json({ error: 'Goal not found.' });
  goal.completed = !goal.completed;
  goal.completedDate = goal.completed ? todayStr() : null;
  res.json(await saveGoal(goal));
});

app.delete('/api/goals/:id', async (req, res) => {
  await removeGoal(req.params.id);
  res.json({ ok: true });
});

app.get('/api/stats', async (req, res) => res.json(computeStats(await listGoals())));

app.post('/api/ai-plan', async (req, res) => {
  const { status, body } = await generateAiPlan(req.body);
  res.status(status).json(body);
});

app.get('/', (req, res) => res.json({ name: 'SlayYourDay API', storage: useMongo ? 'mongodb' : 'file' }));

initStorage().then(() => {
  app.listen(PORT, () => console.log(`SlayYourDay API running on http://localhost:${PORT} (storage: ${useMongo ? 'mongodb' : 'file'})`));
});
