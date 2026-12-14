/**
 * Shared hydrated-state helper for the Vercel Serverless Functions.
 *
 * Mirrors server.ts buildHydratedPayload(): goals come from the MongoDB
 * Goal collection, activePlan/focusSessions/quizzes from the workspace's
 * AppState doc, stats + yesterdaySummary from server/study-logic.js.
 * Every api function that returns state uses this so the frontend gets the
 * same shape the refactored App.jsx expects. A brand-new visitor workspace
 * is seeded with sample data first (see ensureWorkspaceSeeded in db.js).
 */
const { computeStats, analyzeYesterdayPerformance } = require('./study-logic.js');
const { listGoalsMongo, loadAppStateMongo, ensureWorkspaceSeeded } = require('./db.js');

async function loadHydrated(workspaceId = 'main') {
  await ensureWorkspaceSeeded(workspaceId);
  const goals = await listGoalsMongo(workspaceId);
  const appState = await loadAppStateMongo(workspaceId);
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
