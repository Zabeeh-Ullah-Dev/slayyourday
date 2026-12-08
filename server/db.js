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
 * If no MONGODB_URI is set, ensureDb() returns null and callers must answer
 * honestly (health: storage "none"; data endpoints: 503 NO_DATABASE).
 */
const mongoose = require('mongoose');

let cached = global.__slayyourday_mongoose;
if (!cached) {
  cached = global.__slayyourday_mongoose = { conn: null, promise: null, model: null };
}

function goalSchema() {
  // `id` is the app's own string id (base-36 timestamp, see server/lib.js).
  // It is the lookup key — NOT Mongo's _id — because Mongoose would reject
  // these ids as ObjectIds if they were used as _id.
  return new mongoose.Schema({
    id: { type: String, unique: true },
    subject: String,
    task: String,
    minutes: Number,
    completed: { type: Boolean, default: false },
    createdDate: String,
    completedDate: String,
  }, { timestamps: true });
}

function getGoalModel() {
  if (cached.model) return cached.model;
  // Reuse an already-compiled model if this process registered one before.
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

async function listGoalsMongo() {
  const Goal = getGoalModel();
  return (await Goal.find().sort({ createdDate: -1 }).lean())
    .map((g) => ({ ...g, id: g.id || g._id.toString() }));
}

async function saveGoalMongo(goal) {
  const Goal = getGoalModel();
  const doc = await Goal.findOneAndUpdate(
    { id: goal.id }, goal, { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return { ...doc.toObject(), id: doc.id || doc._id.toString() };
}

async function removeGoalMongo(id) {
  await getGoalModel().deleteOne({ id });
}

/**
 * AppState — the newer plan/focus/quiz state (activePlan, focusSessions,
 * quizzes) as ONE MongoDB document {_id: 'main'}. Goals stay in the Goal
 * collection above (the existing api/goals functions use it). The refactor's
 * server/store.ts kept this state in server/data.json, which cannot persist
 * on Vercel serverless, so the serverless functions use this instead.
 */
function appStateSchema() {
  return new mongoose.Schema({
    _id: { type: String, default: 'main' },
    activePlan: { type: mongoose.Schema.Types.Mixed, default: null },
    focusSessions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    quizzes: { type: [mongoose.Schema.Types.Mixed], default: [] },
  }, { timestamps: true });
}

function getAppStateModel() {
  if (cached.appStateModel) return cached.appStateModel;
  cached.appStateModel = mongoose.models.AppState || mongoose.model('AppState', appStateSchema());
  return cached.appStateModel;
}

async function loadAppStateMongo() {
  const doc = await getAppStateModel().findById('main').lean();
  if (!doc) return { activePlan: null, focusSessions: [], quizzes: [] };
  return {
    activePlan: doc.activePlan || null,
    focusSessions: Array.isArray(doc.focusSessions) ? doc.focusSessions : [],
    quizzes: Array.isArray(doc.quizzes) ? doc.quizzes : [],
  };
}

async function saveAppStateMongo(state) {
  const Model = getAppStateModel();
  await Model.findByIdAndUpdate(
    'main',
    {
      activePlan: state.activePlan || null,
      focusSessions: state.focusSessions || [],
      quizzes: state.quizzes || [],
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
}

/**
 * Mutate the AppState doc atomically-ish: load, run mutator, save, return
 * the mutator's result plus the new state. Goals are NOT in this doc — see
 * listGoalsMongo/saveGoalMongo/removeGoalMongo above.
 */
async function updateAppStateMongo(mutator) {
  const state = await loadAppStateMongo();
  const result = mutator(state);
  await saveAppStateMongo(state);
  return { state, result };
}

const NO_DATABASE = {
  error: 'No database configured. Add a MONGODB_URI environment variable (MongoDB Atlas) to enable the live backend — without it, this site runs in demo mode and saves goals in your browser instead.',
  code: 'NO_DATABASE',
};

module.exports = { ensureDb, getGoalModel, listGoalsMongo, saveGoalMongo, removeGoalMongo, loadAppStateMongo, saveAppStateMongo, updateAppStateMongo, NO_DATABASE };
