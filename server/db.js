/**
 * SlayYourDay — MongoDB access (Mongoose), shared by the Express backend
 * and the Vercel Serverless Functions.
 *
 * Serverless rule: a new database connection per invocation is slow and can
 * exhaust MongoDB Atlas connection limits, so the connection (and the
 * compiled model) is cached on `global` and reused across warm invocations.
 *
 * This module NEVER falls back to file storage: a serverless filesystem is
 * ephemeral, so a file "database" would silently lose data between requests.
 * If no MONGODB_URI is set, ensureDb() returns false and callers must answer
 * honestly (health: storage "none"; data endpoints: 503 NO_DATABASE).
 *
 * Workspaces: every visitor gets their own anonymous workspace (an id the
 * frontend keeps in localStorage and sends as X-Workspace-Id), so judges
 * and users never see or overwrite each other's goals and plan. Requests
 * without a valid workspace id use the legacy 'main' workspace, which owns
 * the data created before workspaces existed (goals with no workspaceId).
 * A brand-new workspace is seeded with sample study data anchored to today
 * so the full coach/focus/quiz loop is visible immediately.
 */
const mongoose = require('mongoose');
const { createSeedState, dateStr } = require('./study-logic.js');

let cached = global.__slayyourday_mongoose;
if (!cached) {
  cached = global.__slayyourday_mongoose = { conn: null, promise: null, model: null };
}

function goalSchema() {
  // `id` is the app's own string id (base-36 timestamp). It is the lookup
  // key — NOT Mongo's _id — because Mongoose would reject these ids as
  // ObjectIds if they were used as _id.
  return new mongoose.Schema({
    id: { type: String, unique: true },
    workspaceId: { type: String, default: 'main', index: true },
    subject: String,
    task: String,
    minutes: Number,
    completed: { type: Boolean, default: false },
    createdDate: String,
    completedDate: String,
    sourcePlanDay: Number,
  }, { timestamps: true });
}

function getGoalModel() {
  if (cached.model) return cached.model;
  cached.model = mongoose.models.Goal || mongoose.model('Goal', goalSchema());
  return cached.model;
}

/**
 * Connect to MongoDB (cached). Returns true if connected, false if there is
 * no MONGODB_URI or the connection failed. Never throws for a missing URI.
 */
async function ensureDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) return false;
  if (cached.conn) return true;
  if (!cached.promise) {
    cached.promise = mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 5,
    }).then((m) => { cached.conn = m; return m; }).catch((err) => {
      cached.promise = null;
      throw err;
    });
  }
  try {
    await cached.promise;
    return true;
  } catch (err) {
    console.log('MongoDB unavailable (' + err.message + ')');
    return false;
  }
}

/** Mongo filter for a workspace's goals; 'main' also owns legacy goals. */
function workspaceGoalFilter(workspaceId) {
  if (workspaceId === 'main') {
    return { $or: [{ workspaceId: 'main' }, { workspaceId: { $exists: false } }, { workspaceId: null }] };
  }
  return { workspaceId };
}

async function listGoalsMongo(workspaceId = 'main') {
  const Goal = getGoalModel();
  return (await Goal.find(workspaceGoalFilter(workspaceId)).sort({ createdDate: -1 }).lean())
    .map((g) => ({ ...g, id: g.id || g._id.toString() }));
}

async function saveGoalMongo(goal) {
  const Goal = getGoalModel();
  const { _id, __v, createdAt, updatedAt, ...fields } = goal;
  if (!fields.workspaceId) fields.workspaceId = 'main';
  const doc = await Goal.findOneAndUpdate(
    { id: fields.id }, fields, { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return { ...doc.toObject(), id: doc.id || doc._id.toString() };
}

async function removeGoalMongo(id, workspaceId = 'main') {
  await getGoalModel().deleteOne({ id, ...workspaceGoalFilter(workspaceId) });
}

/**
 * AppState — plan/focus/quiz state (activePlan, focusSessions, quizzes)
 * as ONE MongoDB document per workspace, {_id: workspaceId}. Goals stay in
 * the Goal collection above. aiUsage tracks the daily AI-call quota.
 */
function appStateSchema() {
  return new mongoose.Schema({
    _id: { type: String, default: 'main' },
    activePlan: { type: mongoose.Schema.Types.Mixed, default: null },
    focusSessions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    quizzes: { type: [mongoose.Schema.Types.Mixed], default: [] },
    aiUsage: { type: mongoose.Schema.Types.Mixed, default: null },
  }, { timestamps: true });
}

function getAppStateModel() {
  if (cached.appStateModel) return cached.appStateModel;
  cached.appStateModel = mongoose.models.AppState || mongoose.model('AppState', appStateSchema());
  return cached.appStateModel;
}

async function loadAppStateMongo(workspaceId = 'main') {
  const doc = await getAppStateModel().findById(workspaceId).lean();
  if (!doc) return { activePlan: null, focusSessions: [], quizzes: [], aiUsage: null };
  return {
    activePlan: doc.activePlan || null,
    focusSessions: Array.isArray(doc.focusSessions) ? doc.focusSessions : [],
    quizzes: Array.isArray(doc.quizzes) ? doc.quizzes : [],
    aiUsage: doc.aiUsage || null,
  };
}

async function saveAppStateMongo(state, workspaceId = 'main') {
  const Model = getAppStateModel();
  await Model.findByIdAndUpdate(
    workspaceId,
    {
      activePlan: state.activePlan || null,
      focusSessions: state.focusSessions || [],
      quizzes: state.quizzes || [],
      aiUsage: state.aiUsage || null,
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
}

/**
 * Mutate a workspace's AppState doc: load, run mutator, save, return the
 * mutator's result plus the new state. Goals are NOT in this doc.
 */
async function updateAppStateMongo(mutator, workspaceId = 'main') {
  const state = await loadAppStateMongo(workspaceId);
  const result = mutator(state);
  await saveAppStateMongo(state, workspaceId);
  return { state, result };
}

/**
 * Seed a brand-new visitor workspace with sample data anchored to today
 * (goals, an active plan, a focus session) so the adaptive loop is visible
 * on first load. The AppState insert is the guard: if the doc already
 * exists, this workspace is not new and nothing is seeded. The legacy
 * 'main' workspace is never seeded.
 */
async function ensureWorkspaceSeeded(workspaceId) {
  if (!workspaceId || workspaceId === 'main') return false;
  const seed = createSeedState();
  try {
    await getAppStateModel().create({
      _id: workspaceId,
      activePlan: seed.activePlan,
      focusSessions: seed.focusSessions,
      quizzes: seed.quizzes,
      aiUsage: null,
    });
  } catch (err) {
    if (err && err.code === 11000) return false; // already exists
    throw err;
  }
  const goals = seed.goals.map((g) => ({
    ...g,
    id: `${g.id}__${workspaceId}`,
    workspaceId,
  }));
  try {
    await getGoalModel().insertMany(goals, { ordered: false });
  } catch (err) {
    // Duplicate seed goals (concurrent first requests) are harmless.
    if (!err || err.code !== 11000) throw err;
  }
  return true;
}

const AI_DAILY_LIMIT = 40;

/**
 * Daily AI-call quota per workspace, so one visitor cannot burn the whole
 * Gemini free-tier allowance. Returns true (and counts the call) when the
 * workspace is under today's limit, false when it is exhausted.
 */
async function checkAiQuota(workspaceId = 'main') {
  const { result } = await updateAppStateMongo((state) => {
    const today = dateStr();
    if (!state.aiUsage || state.aiUsage.date !== today) {
      state.aiUsage = { date: today, count: 0 };
    }
    if (state.aiUsage.count >= AI_DAILY_LIMIT) return false;
    state.aiUsage.count += 1;
    return true;
  }, workspaceId);
  return result;
}

const NO_DATABASE = {
  error: 'No database configured. Add a MONGODB_URI environment variable (MongoDB Atlas) to enable the live backend.',
  code: 'NO_DATABASE',
};

const AI_QUOTA_EXCEEDED = {
  error: 'Daily AI limit reached for this workspace. The coach, focus check-in and quiz reset tomorrow — goals, streaks and your plan still work.',
  code: 'AI_QUOTA_EXCEEDED',
};

module.exports = {
  ensureDb,
  getGoalModel,
  listGoalsMongo,
  saveGoalMongo,
  removeGoalMongo,
  loadAppStateMongo,
  saveAppStateMongo,
  updateAppStateMongo,
  ensureWorkspaceSeeded,
  checkAiQuota,
  AI_DAILY_LIMIT,
  NO_DATABASE,
  AI_QUOTA_EXCEEDED,
};
