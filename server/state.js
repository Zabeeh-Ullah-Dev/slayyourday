/**
 * Shared hydrated-state helper for the Vercel Serverless Functions.
 *
 * Mirrors server.ts buildHydratedPayload(): goals come from the MongoDB Goal
 * collection, activePlan/focusSessions/quizzes from the single AppState doc,
 * stats + yesterdaySummary from the transpiled server/study-logic.js.
 * Every api function that returns state uses this so the frontend gets the
 * same shape the refactored App.jsx expects.
 */
const { computeStats, analyzeYesterdayPerformance } = require('./study-logic.js');
const { listGoalsMongo, loadAppStateMongo } = require('./db.js');

async function loadHydrated() {
  const goals = await listGoalsMongo();
  const appState = await loadAppStateMongo();
  const stats = computeStats(goals, appState.focusSessions, appState.quizzes);
  const yesterdaySummary = analyzeYesterdayPerformance(
    goals,
    appState.activePlan,
    appState.focusSessions
  );
  return {
    goals,
    stats,
    activePlan: appState.activePlan,
    yesterdaySummary,
    focusSessions: appState.focusSessions,
    quizzes: appState.quizzes,
  };
}

module.exports = { loadHydrated };
