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

const NO_DATABASE = {
  error: 'No database configured. Add a MONGODB_URI environment variable (MongoDB Atlas) to enable the live backend — without it, this site runs in demo mode and saves goals in your browser instead.',
  code: 'NO_DATABASE',
};

module.exports = { ensureDb, getGoalModel, listGoalsMongo, saveGoalMongo, removeGoalMongo, NO_DATABASE };
