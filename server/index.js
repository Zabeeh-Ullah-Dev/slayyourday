/**
 * SlayYourDay — backend
 * Express + MongoDB (Mongoose) with a file-storage fallback.
 *
 * Storage order:
 *  1. MongoDB, if MONGODB_URI is set and connects within 3s.
 *  2. Otherwise local JSON file (server/data.json) — the app works
 *     fully with no database server at all, which is how the demo runs.
 * The API is identical either way, so the frontend never cares.
 */
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;
const DATA_FILE = path.join(__dirname, 'data.json');

app.use(cors());
app.use(express.json());

// ---------- helpers ----------
const todayStr = (d = new Date()) => d.toISOString().slice(0, 10);
const pointsFor = (g) => (g.completed ? 10 + Math.floor((g.minutes || 0) / 10) : 0);

function computeStats(goals) {
  const today = todayStr();
  const todays = goals.filter((g) => g.createdDate === today);
  const totalPoints = goals.reduce((s, g) => s + pointsFor(g), 0);
  const completedCount = goals.filter((g) => g.completed).length;

  // Streak: consecutive days (ending today, or yesterday if nothing done today yet)
  // with at least one completed goal.
  const doneDays = new Set(
    goals.filter((g) => g.completed && g.completedDate).map((g) => g.completedDate)
  );
  let streak = 0;
  const cursor = new Date();
  if (!doneDays.has(todayStr(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (doneDays.has(todayStr(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Weekly chart: last 7 days, points earned per day.
  const weekly = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const day = todayStr(d);
    const dayGoals = goals.filter((g) => g.completedDate === day);
    weekly.push({
      date: day,
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      points: dayGoals.reduce((s, g) => s + pointsFor(g), 0),
      completed: dayGoals.length,
    });
  }
  const maxPoints = Math.max(10, ...weekly.map((w) => w.points));
  return { today, totalPoints, completedCount, totalGoals: goals.length, streak, todays, weekly, maxPoints };
}

// ---------- storage: MongoDB if available, else file ----------
let useMongo = false;
let GoalModel = null;
const mongoose = require('mongoose');

async function initStorage() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('No MONGODB_URI set — using local file storage (server/data.json).');
    return;
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
    const schema = new mongoose.Schema({
      subject: String, task: String, minutes: Number,
      completed: { type: Boolean, default: false },
      createdDate: String, completedDate: String,
    }, { timestamps: true });
    GoalModel = mongoose.model('Goal', schema);
    useMongo = true;
    console.log('Connected to MongoDB.');
  } catch (err) {
    console.log('MongoDB unavailable (' + err.message + ') — using local file storage.');
  }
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
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

async function listGoals() {
  if (useMongo) return (await GoalModel.find().sort({ createdDate: -1 }).lean())
    .map((g) => ({ ...g, id: g._id.toString() }));
  return readFileGoals();
}
async function saveGoal(goal) {
  if (useMongo) {
    const doc = await GoalModel.findByIdAndUpdate(goal.id, goal, { new: true, upsert: true });
    return { ...doc.toObject(), id: doc._id.toString() };
  }
  const goals = readFileGoals();
  const i = goals.findIndex((g) => g.id === goal.id);
  if (i >= 0) goals[i] = goal; else goals.unshift(goal);
  writeFileGoals(goals);
  return goal;
}
async function removeGoal(id) {
  if (useMongo) { await GoalModel.findByIdAndDelete(id); return; }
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
  const { subject, task, minutes } = req.body;
  if (!subject || !task || !minutes || Number(minutes) <= 0) {
    return res.status(400).json({ error: 'subject, task and a minutes target (> 0) are required.' });
  }
  const goal = {
    id: newId(), subject: String(subject).trim(), task: String(task).trim(),
    minutes: Number(minutes), completed: false, createdDate: todayStr(), completedDate: null,
  };
  res.status(201).json(await saveGoal(goal));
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

app.get('/', (req, res) => res.json({ name: 'SlayYourDay API', storage: useMongo ? 'mongodb' : 'file' }));

initStorage().then(() => {
  app.listen(PORT, () => console.log(`SlayYourDay API running on http://localhost:${PORT} (storage: ${useMongo ? 'mongodb' : 'file'})`));
});
