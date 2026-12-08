import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeYesterdayPerformance,
  applyCheckinAdjustmentToTomorrow,
  applyPlanAdaptation,
  buildDatedPlanDays,
  computeStats,
  computeTimerProgress,
  createGoal,
  createSeedState,
  dateStr,
  formatTimerClock,
  offsetDateStr,
  pointsForFocusSession,
  pointsForGoal,
  pointsForQuizScore,
  scoreQuizSubmission,
  validateNewGoal,
} from './study-logic';

const FIXED_NOW = new Date(2026, 11, 8, 10, 0, 0); // 2026-12-08

test('points math calculates goal, focus, and quiz points accurately', () => {
  assert.equal(pointsForGoal({ completed: false, minutes: 30 }), 0);
  assert.equal(pointsForGoal({ completed: true, minutes: 30 }), 13);
  assert.equal(pointsForGoal({ completed: true, minutes: 45 }), 14);
  assert.equal(pointsForFocusSession(25), 8);
  assert.equal(pointsForFocusSession(45), 14);
  assert.equal(pointsForQuizScore(3), 15);
  assert.equal(pointsForQuizScore(0), 0);
});

test('computeStats aggregates points, 4-day streak, and weekly bars from seed state', () => {
  const seed = createSeedState(FIXED_NOW);
  const stats = computeStats(seed.goals, seed.focusSessions, seed.quizzes, FIXED_NOW);

  assert.equal(stats.today, '2026-12-08');
  assert.equal(stats.yesterday, '2026-12-07');
  assert.equal(stats.streak, 4);
  assert.equal(stats.weekly.length, 7);
  assert.equal(stats.weekly[6].date, '2026-12-08');
  assert.ok(stats.totalPoints > 0);
});

test('analyzeYesterdayPerformance extracts completed and missed tasks and recommends reinforcement', () => {
  const seed = createSeedState(FIXED_NOW);
  const summary = analyzeYesterdayPerformance(seed.goals, seed.activePlan, seed.focusSessions, FIXED_NOW);

  assert.equal(summary.date, '2026-12-07');
  assert.equal(summary.completedTasks.length, 2);
  assert.equal(summary.missedTasks.length, 1);
  assert.equal(summary.completionRate, 67);
  assert.equal(summary.recommendedPosture, 'reinforce');
  assert.match(summary.missedTasks[0], /stale closure/i);
});

test('applyPlanAdaptation preserves yesterday and replaces today onward with history log', () => {
  const seed = createSeedState(FIXED_NOW);
  assert.ok(seed.activePlan);
  const summary = analyzeYesterdayPerformance(seed.goals, seed.activePlan, seed.focusSessions, FIXED_NOW);

  const adapted = applyPlanAdaptation(
    seed.activePlan,
    {
      coachSummary: 'Folded stale closures into today and trimmed load slightly.',
      adjustmentType: 'reinforce',
      changes: ['Added 15m stale closure drill to Day 2', 'Moved AbortController to Day 3'],
      updatedDays: [
        {
          title: 'Stale Closures + Effects Cleanup',
          minutes: 40,
          tasks: ['Fix setInterval stale closure bug', 'Build useDebounce hook'],
          adaptedNote: 'Carries over missed Day 1 closure exercise.',
        },
        {
          title: 'Refs & Async Cancellation',
          minutes: 45,
          tasks: ['AbortController in useEffect', 'Compare useRef vs useState'],
        },
      ],
    },
    summary,
    FIXED_NOW
  );

  // Day 1 (yesterday) preserved untouched
  assert.equal(adapted.days[0].date, offsetDateStr(-1, FIXED_NOW));
  assert.equal(adapted.days[0].tasks.length, 3);
  // Day 2 (today) updated
  assert.equal(adapted.days[1].date, dateStr(FIXED_NOW));
  assert.equal(adapted.days[1].title, 'Stale Closures + Effects Cleanup');
  assert.equal(adapted.days[1].minutes, 40);
  // History logged
  assert.equal(adapted.adaptationHistory.length, 1);
  assert.equal(adapted.adaptationHistory[0].missedCount, 1);
});

test('applyCheckinAdjustmentToTomorrow modifies tomorrow slot and returns diff', () => {
  const seed = createSeedState(FIXED_NOW);
  assert.ok(seed.activePlan);
  const tomorrowDate = offsetDateStr(1, FIXED_NOW);

  const { updatedPlan, diff } = applyCheckinAdjustmentToTomorrow(
    seed.activePlan,
    {
      tomorrowTitle: 'Gentle Closure & Ref Recap',
      tomorrowMinutes: 35,
      tomorrowTasks: ['Trace 2 closure timer snippets', 'Compare useRef vs useState'],
      rationale: 'Because today felt tough, tomorrow starts lighter with focused recap.',
    },
    FIXED_NOW
  );

  assert.equal(diff.previousMinutes, 45);
  assert.equal(diff.newMinutes, 35);
  assert.equal(diff.newTitle, 'Gentle Closure & Ref Recap');
  const updatedTomorrow = updatedPlan.days.find((d) => d.date === tomorrowDate);
  assert.ok(updatedTomorrow);
  assert.equal(updatedTomorrow.tasks.length, 2);
  assert.equal(updatedTomorrow.minutes, 35);
});

test('scoreQuizSubmission grades answers, awards mastery points, and extracts missed topics', () => {
  const questions = [
    { id: 'q1', question: 'Q1', options: ['A', 'B', 'C', 'D'], correctIndex: 1, explanation: 'B', topic: 'useEffect cleanup' },
    { id: 'q2', question: 'Q2', options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: 'A', topic: 'stale closures' },
    { id: 'q3', question: 'Q3', options: ['A', 'B', 'C', 'D'], correctIndex: 3, explanation: 'D', topic: 'useDebounce' },
  ];

  const scored = scoreQuizSubmission(questions, [1, 2, 3]);
  assert.equal(scored.score, 2);
  assert.equal(scored.total, 3);
  assert.equal(scored.bonusPoints, 10);
  assert.deepEqual(scored.missedTopics, ['stale closures']);
  assert.equal(scored.results[1].isCorrect, false);
});

test('timer formatting, progress math, and goal validation work cleanly', () => {
  assert.equal(formatTimerClock(1500), '25:00');
  assert.equal(formatTimerClock(65), '01:05');
  assert.equal(formatTimerClock(-5), '00:00');
  assert.equal(computeTimerProgress(750, 1500), 50);
  assert.equal(computeTimerProgress(0, 1500), 100);
  assert.ok(validateNewGoal({ subject: '', task: 'Read', minutes: 20 }));
  assert.equal(validateNewGoal({ subject: 'Math', task: 'Integrals', minutes: 25 }), null);

  const g = createGoal({ subject: 'Math', task: 'Integrals', minutes: 25, createdDate: '2026-12-08' });
  assert.equal(g.completed, false);
  assert.equal(g.minutes, 25);

  const dated = buildDatedPlanDays([{ title: 'Day One', tasks: ['Task A'], minutes: 30 }], FIXED_NOW);
  assert.equal(dated[0].date, '2026-12-08');
});
