/**
 * Pure domain logic for SlayYourDay — points, streaks, adaptive coaching
 * analysis, Pomodoro timer math, plan mutation, quiz scoring, and seed state.
 * Zero I/O and zero external imports so it runs identically on server and tests.
 */

export const SUBJECTS = ['Math', 'Programming', 'English', 'Science', 'Other'] as const;
export type Subject = (typeof SUBJECTS)[number] | string;

export interface Goal {
  id: string;
  subject: string;
  task: string;
  minutes: number;
  completed: boolean;
  createdDate: string;
  completedDate: string | null;
  sourcePlanDay?: number;
}

export interface PlanTask {
  id: string;
  text: string;
  completed: boolean;
  minutes?: number;
}

export interface PlanDay {
  day: number;
  date: string;
  title: string;
  tasks: PlanTask[];
  minutes: number;
  adaptedNote?: string;
}

export type AdjustmentType = 'lighten' | 'reinforce' | 'accelerate' | 'steady';

export interface AdaptationRecord {
  id: string;
  date: string;
  timestamp: string;
  adjustmentType: AdjustmentType;
  summary: string;
  changes: string[];
  completedCount: number;
  missedCount: number;
}

export interface StudyPlan {
  id: string;
  subject: string;
  goal: string;
  examDate: string;
  minutesPerDay: number;
  createdDate: string;
  tip: string;
  coachNote: string;
  days: PlanDay[];
  adaptationHistory: AdaptationRecord[];
}

export type CheckinFeeling = 'smooth' | 'solid' | 'tough' | 'distracted';

export interface TomorrowAdjustment {
  previousTitle: string;
  previousMinutes: number;
  newTitle: string;
  newMinutes: number;
  newTasks: string[];
  rationale: string;
}

export interface FocusSession {
  id: string;
  date: string;
  timestamp: string;
  subject: string;
  taskTitle: string;
  goalId?: string | null;
  plannedMinutes: number;
  actualMinutes: number;
  feeling: CheckinFeeling;
  note: string;
  coachReply: string;
  tomorrowAdjustment: TomorrowAdjustment | null;
  bonusPoints: number;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
}

export interface QuizRecord {
  id: string;
  date: string;
  timestamp: string;
  subject: string;
  sourceTopics: string[];
  questions: QuizQuestion[];
  answers: number[];
  score: number;
  total: number;
  bonusPoints: number;
  missedTopics: string[];
  completed: boolean;
}

export interface AppState {
  goals: Goal[];
  activePlan: StudyPlan | null;
  focusSessions: FocusSession[];
  quizzes: QuizRecord[];
}

export interface YesterdaySummary {
  date: string;
  completedTasks: string[];
  missedTasks: string[];
  totalCount: number;
  completionRate: number;
  recommendedPosture: AdjustmentType;
  recentToughSessions: string[];
}

export interface WeeklyBar {
  date: string;
  label: string;
  points: number;
  completed: number;
}

export interface Stats {
  today: string;
  yesterday: string;
  totalPoints: number;
  completedCount: number;
  totalGoals: number;
  streak: number;
  todays: Goal[];
  weekly: WeeklyBar[];
  maxPoints: number;
  focusMinutesToday: number;
  focusSessionsCount: number;
  quizzesCompleted: number;
  averageQuizScore: number;
}

// The app's "today" is the user's day in Pakistan, not the server's day.
// Vercel functions run in UTC, so plain local-time dates lagged a day
// between midnight and 5am PKT.
const APP_TIME_ZONE = 'Asia/Karachi';

export function dateStr(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function offsetDateStr(daysOffset: number, base: Date = new Date()): string {
  const [year, month, day] = dateStr(base).split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + daysOffset));
  return d.toISOString().slice(0, 10);
}

export function newId(prefix = ''): string {
  const raw = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  return prefix ? `${prefix}_${raw}` : raw;
}

export function pointsForGoal(g: Pick<Goal, 'completed' | 'minutes'>): number {
  return g.completed ? 10 + Math.floor((g.minutes || 0) / 10) : 0;
}

export function pointsForFocusSession(actualMinutes: number): number {
  const mins = Math.max(1, Math.round(actualMinutes || 0));
  return 5 + Math.floor(mins / 15) * 3;
}

export function pointsForQuizScore(score: number): number {
  return Math.max(0, Math.round(score)) * 5;
}

export function computeStats(
  goals: Goal[],
  focusSessions: FocusSession[] = [],
  quizzes: QuizRecord[] = [],
  now: Date = new Date()
): Stats {
  const today = dateStr(now);
  const yesterday = offsetDateStr(-1, now);
  const todays = goals.filter((g) => g.createdDate === today);

  const goalPoints = goals.reduce((sum, g) => sum + pointsForGoal(g), 0);
  const focusPoints = focusSessions.reduce((sum, s) => sum + (s.bonusPoints || 0), 0);
  const quizPoints = quizzes
    .filter((q) => q.completed)
    .reduce((sum, q) => sum + (q.bonusPoints || 0), 0);
  const totalPoints = goalPoints + focusPoints + quizPoints;

  const completedCount = goals.filter((g) => g.completed).length;

  const doneDays = new Set<string>();
  for (const g of goals) {
    if (g.completed && g.completedDate) doneDays.add(g.completedDate);
  }
  for (const s of focusSessions) {
    if (s.date) doneDays.add(s.date);
  }

  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!doneDays.has(dateStr(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (doneDays.has(dateStr(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const weekly: WeeklyBar[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() - i);
    const day = dateStr(d);
    const dayGoals = goals.filter((g) => g.completedDate === day);
    const dayFocus = focusSessions.filter((s) => s.date === day);
    const dayQuizzes = quizzes.filter((q) => q.completed && q.date === day);
    const pts =
      dayGoals.reduce((sum, g) => sum + pointsForGoal(g), 0) +
      dayFocus.reduce((sum, s) => sum + (s.bonusPoints || 0), 0) +
      dayQuizzes.reduce((sum, q) => sum + (q.bonusPoints || 0), 0);

    weekly.push({
      date: day,
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      points: pts,
      completed: dayGoals.length + dayFocus.length,
    });
  }

  const maxPoints = Math.max(10, ...weekly.map((w) => w.points));
  const focusMinutesToday = focusSessions
    .filter((s) => s.date === today)
    .reduce((sum, s) => sum + (s.actualMinutes || 0), 0);

  const finishedQuizzes = quizzes.filter((q) => q.completed && q.total > 0);
  const averageQuizScore = finishedQuizzes.length
    ? Math.round(
        (finishedQuizzes.reduce((sum, q) => sum + q.score / q.total, 0) /
          finishedQuizzes.length) *
          100
      )
    : 0;

  return {
    today,
    yesterday,
    totalPoints,
    completedCount,
    totalGoals: goals.length,
    streak,
    todays,
    weekly,
    maxPoints,
    focusMinutesToday,
    focusSessionsCount: focusSessions.length,
    quizzesCompleted: finishedQuizzes.length,
    averageQuizScore,
  };
}

export function validateNewGoal(body: Partial<Goal> | null | undefined): string | null {
  const { subject, task, minutes } = body || {};
  if (!subject || !String(subject).trim() || !task || !String(task).trim() || !minutes || Number(minutes) <= 0) {
    return 'Subject, task, and a minutes target (> 0) are required.';
  }
  return null;
}

export function createGoal(body: { subject: string; task: string; minutes: number; createdDate?: string; sourcePlanDay?: number }): Goal {
  return {
    id: newId('goal'),
    subject: String(body.subject).trim(),
    task: String(body.task).trim(),
    minutes: Math.min(480, Math.max(5, Number(body.minutes) || 25)),
    completed: false,
    createdDate: body.createdDate || dateStr(),
    completedDate: null,
    ...(body.sourcePlanDay ? { sourcePlanDay: body.sourcePlanDay } : {}),
  };
}

/**
 * Inspects yesterday's goals, active study plan tasks, and recent check-ins to
 * produce a structured coaching brief for plan adaptation.
 */
export function analyzeYesterdayPerformance(
  goals: Goal[],
  activePlan: StudyPlan | null,
  focusSessions: FocusSession[] = [],
  now: Date = new Date()
): YesterdaySummary {
  const yesterday = offsetDateStr(-1, now);
  const completedSet = new Set<string>();
  const missedSet = new Set<string>();

  for (const g of goals) {
    if (g.createdDate === yesterday) {
      if (g.completed) completedSet.add(g.task);
      else missedSet.add(g.task);
    }
  }

  if (activePlan) {
    const yesterdayPlanDay = activePlan.days.find((d) => d.date === yesterday);
    if (yesterdayPlanDay) {
      for (const t of yesterdayPlanDay.tasks) {
        if (t.completed) completedSet.add(t.text);
        else if (!completedSet.has(t.text)) missedSet.add(t.text);
      }
    }
  }

  const completedTasks = Array.from(completedSet);
  const missedTasks = Array.from(missedSet).filter((t) => !completedSet.has(t));
  const totalCount = completedTasks.length + missedTasks.length;
  const completionRate = totalCount > 0 ? Math.round((completedTasks.length / totalCount) * 100) : 100;

  const recentToughSessions = focusSessions
    .filter((s) => (s.feeling === 'tough' || s.feeling === 'distracted') && (s.date === yesterday || s.date === dateStr(now)))
    .map((s) => `${s.taskTitle}${s.note ? ` (${s.note})` : ''}`);

  let recommendedPosture: AdjustmentType = 'steady';
  if (totalCount === 0) {
    recommendedPosture = 'steady';
  } else if (completionRate < 50 || recentToughSessions.length >= 2) {
    recommendedPosture = 'lighten';
  } else if (missedTasks.length > 0 || recentToughSessions.length === 1) {
    recommendedPosture = 'reinforce';
  } else if (completionRate === 100 && completedTasks.length >= 2) {
    recommendedPosture = 'accelerate';
  }

  return {
    date: yesterday,
    completedTasks,
    missedTasks,
    totalCount,
    completionRate,
    recommendedPosture,
    recentToughSessions,
  };
}

/**
 * Normalizes a raw AI-generated day list into dated PlanDay entries anchored to startDate.
 */
export function buildDatedPlanDays(
  rawDays: Array<{ day?: number; title?: string; tasks?: string[]; minutes?: number; adaptedNote?: string }>,
  startDate: Date = new Date()
): PlanDay[] {
  return rawDays.map((d, index) => ({
    day: Number(d.day) || index + 1,
    date: offsetDateStr(index, startDate),
    title: String(d.title || `Day ${index + 1}`).slice(0, 120),
    minutes: Math.min(480, Math.max(5, Number(d.minutes) || 30)),
    tasks: (Array.isArray(d.tasks) ? d.tasks : [])
      .slice(0, 6)
      .map((text, ti) => ({
        id: newId(`pt${index}_${ti}`),
        text: String(text).trim().slice(0, 200),
        completed: false,
      }))
      .filter((t) => t.text.length > 0),
    ...(d.adaptedNote ? { adaptedNote: String(d.adaptedNote).slice(0, 220) } : {}),
  }));
}

/**
 * Merges adapted upcoming days into the active study plan while preserving past
 * days intact and recording an audit entry in adaptationHistory.
 */
export function applyPlanAdaptation(
  plan: StudyPlan,
  adaptation: {
    coachSummary: string;
    adjustmentType: AdjustmentType;
    changes: string[];
    updatedDays: Array<{ day?: number; title: string; tasks: string[]; minutes: number; adaptedNote?: string }>;
  },
  summary: YesterdaySummary,
  now: Date = new Date()
): StudyPlan {
  const today = dateStr(now);
  const pastDays = plan.days.filter((d) => d.date < today);
  const startDayNum = pastDays.length + 1;

  const newUpcomingDays: PlanDay[] = adaptation.updatedDays.map((d, idx) => ({
    day: startDayNum + idx,
    date: offsetDateStr(idx, now),
    title: String(d.title || `Day ${startDayNum + idx}`).slice(0, 120),
    minutes: Math.min(480, Math.max(5, Number(d.minutes) || plan.minutesPerDay)),
    tasks: (Array.isArray(d.tasks) ? d.tasks : [])
      .slice(0, 6)
      .map((t, ti) => ({
        id: newId(`adp${idx}_${ti}`),
        text: String(t).trim().slice(0, 200),
        completed: false,
      }))
      .filter((t) => t.text.length > 0),
    adaptedNote: d.adaptedNote ? String(d.adaptedNote).slice(0, 220) : undefined,
  }));

  const record: AdaptationRecord = {
    id: newId('adapt'),
    date: today,
    timestamp: now.toISOString(),
    adjustmentType: adaptation.adjustmentType,
    summary: adaptation.coachSummary.slice(0, 400),
    changes: adaptation.changes.slice(0, 5).map((c) => String(c).slice(0, 220)),
    completedCount: summary.completedTasks.length,
    missedCount: summary.missedTasks.length,
  };

  return {
    ...plan,
    coachNote: adaptation.coachSummary.slice(0, 400),
    days: [...pastDays, ...newUpcomingDays],
    adaptationHistory: [record, ...(plan.adaptationHistory || [])].slice(0, 10),
  };
}

/**
 * Applies a post-focus-session AI check-in adjustment directly to tomorrow's
 * slot in the active study plan.
 */
export function applyCheckinAdjustmentToTomorrow(
  plan: StudyPlan,
  adjustment: {
    tomorrowTitle: string;
    tomorrowMinutes: number;
    tomorrowTasks: string[];
    rationale: string;
  },
  now: Date = new Date()
): { updatedPlan: StudyPlan; diff: TomorrowAdjustment } {
  const tomorrow = offsetDateStr(1, now);
  const existingIdx = plan.days.findIndex((d) => d.date === tomorrow);
  const existingDay = existingIdx >= 0 ? plan.days[existingIdx] : null;

  const cleanTasks = adjustment.tomorrowTasks
    .map((t) => String(t).trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 6);

  const newMinutes = Math.min(480, Math.max(10, Number(adjustment.tomorrowMinutes) || plan.minutesPerDay));
  const newTitle = String(adjustment.tomorrowTitle || existingDay?.title || 'Adapted Review Day').slice(0, 120);

  const updatedDay: PlanDay = {
    day: existingDay ? existingDay.day : plan.days.length + 1,
    date: tomorrow,
    title: newTitle,
    minutes: newMinutes,
    tasks: cleanTasks.map((text, idx) => ({
      id: newId(`tmr${idx}`),
      text,
      completed: false,
    })),
    adaptedNote: adjustment.rationale.slice(0, 220),
  };

  const nextDays = [...plan.days];
  if (existingIdx >= 0) {
    nextDays[existingIdx] = updatedDay;
  } else {
    nextDays.push(updatedDay);
  }

  const diff: TomorrowAdjustment = {
    previousTitle: existingDay?.title || 'Unscheduled',
    previousMinutes: existingDay?.minutes || plan.minutesPerDay,
    newTitle,
    newMinutes,
    newTasks: cleanTasks,
    rationale: adjustment.rationale.slice(0, 320),
  };

  return {
    updatedPlan: {
      ...plan,
      coachNote: adjustment.rationale.slice(0, 400),
      days: nextDays,
    },
    diff,
  };
}

/**
 * Scores a 3-question quiz submission deterministically and identifies weak topics.
 */
export function scoreQuizSubmission(
  questions: QuizQuestion[],
  answers: number[]
): {
  score: number;
  total: number;
  bonusPoints: number;
  missedTopics: string[];
  results: Array<{ questionId: string; selectedIndex: number; correctIndex: number; isCorrect: boolean }>;
} {
  let score = 0;
  const missedSet = new Set<string>();
  const results = questions.map((q, idx) => {
    const selectedIndex = typeof answers[idx] === 'number' ? answers[idx] : -1;
    const isCorrect = selectedIndex === q.correctIndex;
    if (isCorrect) {
      score += 1;
    } else if (q.topic) {
      missedSet.add(q.topic);
    }
    return {
      questionId: q.id,
      selectedIndex,
      correctIndex: q.correctIndex,
      isCorrect,
    };
  });

  return {
    score,
    total: questions.length,
    bonusPoints: pointsForQuizScore(score),
    missedTopics: Array.from(missedSet),
    results,
  };
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeTimerProgress(remainingSeconds: number, totalSeconds: number): number {
  if (totalSeconds <= 0) return 0;
  const elapsed = Math.max(0, Math.min(totalSeconds, totalSeconds - remainingSeconds));
  return Math.round((elapsed / totalSeconds) * 100);
}

/**
 * Deterministic initial seed state anchored to `now` so first-time users immediately
 * experience the full adaptive coaching, focus check-in, and quiz loop.
 */
export function createSeedState(now: Date = new Date()): AppState {
  const today = dateStr(now);
  const yesterday = offsetDateStr(-1, now);
  const twoDaysAgo = offsetDateStr(-2, now);
  const threeDaysAgo = offsetDateStr(-3, now);
  const tomorrow = offsetDateStr(1, now);
  const inTwoDays = offsetDateStr(2, now);
  const inThreeDays = offsetDateStr(3, now);

  const goals: Goal[] = [
    {
      id: 'goal_seed_t1',
      subject: 'Programming',
      task: 'Practice useEffect dependency arrays & cleanup functions',
      minutes: 25,
      completed: true,
      createdDate: today,
      completedDate: today,
      sourcePlanDay: 2,
    },
    {
      id: 'goal_seed_t2',
      subject: 'Programming',
      task: 'Build a reusable custom useDebounce hook in TypeScript',
      minutes: 30,
      completed: false,
      createdDate: today,
      completedDate: null,
      sourcePlanDay: 2,
    },
    {
      id: 'goal_seed_t3',
      subject: 'Math',
      task: 'Solve 5 chain rule & implicit differentiation problems',
      minutes: 20,
      completed: false,
      createdDate: today,
      completedDate: null,
    },
    // Yesterday: 2 completed, 1 missed -> triggers real adaptive coaching immediately
    {
      id: 'goal_seed_y1',
      subject: 'Programming',
      task: 'Review useState functional updates & batching rules',
      minutes: 25,
      completed: true,
      createdDate: yesterday,
      completedDate: yesterday,
      sourcePlanDay: 1,
    },
    {
      id: 'goal_seed_y2',
      subject: 'Programming',
      task: 'Refactor controlled form state into a typed reducer',
      minutes: 20,
      completed: true,
      createdDate: yesterday,
      completedDate: yesterday,
      sourcePlanDay: 1,
    },
    {
      id: 'goal_seed_y3',
      subject: 'Programming',
      task: 'Debug stale closure pitfalls inside setInterval timers',
      minutes: 20,
      completed: false,
      createdDate: yesterday,
      completedDate: null,
      sourcePlanDay: 1,
    },
    // 2 days ago
    {
      id: 'goal_seed_d2_1',
      subject: 'Math',
      task: 'Derive product and quotient rule examples',
      minutes: 30,
      completed: true,
      createdDate: twoDaysAgo,
      completedDate: twoDaysAgo,
    },
    // 3 days ago
    {
      id: 'goal_seed_d3_1',
      subject: 'English',
      task: 'Outline analytical essay thesis & evidence paragraphs',
      minutes: 35,
      completed: true,
      createdDate: threeDaysAgo,
      completedDate: threeDaysAgo,
    },
  ];

  const activePlan: StudyPlan = {
    id: 'plan_seed_react',
    subject: 'Programming',
    goal: 'Master React Hooks & TypeScript state patterns for technical interviews',
    examDate: offsetDateStr(10, now),
    minutesPerDay: 45,
    createdDate: yesterday,
    tip: 'Keep sessions under 30 minutes and end each block by writing one minimal example from memory.',
    coachNote:
      'You finished 2 of 3 tasks yesterday and skipped stale closures. Adapt today to fold a 15-minute closure drill into your warm-up.',
    days: [
      {
        day: 1,
        date: yesterday,
        title: 'State Mechanics & Stale Closures',
        minutes: 45,
        tasks: [
          { id: 'pt_y1', text: 'Review useState functional updates & batching rules', completed: true },
          { id: 'pt_y2', text: 'Refactor controlled form state into a typed reducer', completed: true },
          { id: 'pt_y3', text: 'Debug stale closure pitfalls inside setInterval timers', completed: false },
        ],
      },
      {
        day: 2,
        date: today,
        title: 'Effects, Cleanup & Custom Hooks',
        minutes: 45,
        tasks: [
          { id: 'pt_t1', text: 'Practice useEffect dependency arrays & cleanup functions', completed: true },
          { id: 'pt_t2', text: 'Build a reusable custom useDebounce hook in TypeScript', completed: false },
          { id: 'pt_t3', text: 'Write AbortController cancellation for async fetch hooks', completed: false },
        ],
      },
      {
        day: 3,
        date: tomorrow,
        title: 'Performance: Memoization & Refs',
        minutes: 45,
        tasks: [
          { id: 'pt_tm1', text: 'Compare useRef vs useState across re-render cycles', completed: false },
          { id: 'pt_tm2', text: 'Profile expensive list filtering with useMemo and useCallback', completed: false },
          { id: 'pt_tm3', text: 'Implement an imperative focus handle without unnecessary renders', completed: false },
        ],
      },
      {
        day: 4,
        date: inTwoDays,
        title: 'Context & Composable State Architecture',
        minutes: 45,
        tasks: [
          { id: 'pt_d4_1', text: 'Split read/dispatch contexts to prevent subtree re-renders', completed: false },
          { id: 'pt_d4_2', text: 'Build a typed compound Tabs component with keyboard nav', completed: false },
        ],
      },
      {
        day: 5,
        date: inThreeDays,
        title: 'Timed Mock Interview & Synthesis',
        minutes: 50,
        tasks: [
          { id: 'pt_d5_1', text: 'Build an autocomplete search box with race-condition guards in 30 min', completed: false },
          { id: 'pt_d5_2', text: 'Review weak topics from weekly quiz log', completed: false },
        ],
      },
    ],
    adaptationHistory: [],
  };

  const focusSessions: FocusSession[] = [
    {
      id: 'focus_seed_1',
      date: yesterday,
      timestamp: new Date(now.getTime() - 86400000).toISOString(),
      subject: 'Programming',
      taskTitle: 'Review useState functional updates & batching rules',
      goalId: 'goal_seed_y1',
      plannedMinutes: 25,
      actualMinutes: 25,
      feeling: 'solid',
      note: 'Batching made sense quickly, ran out of time before setInterval closures.',
      coachReply: 'Good pace on state batching. We can carry the short closure exercise forward so you do not rush it.',
      tomorrowAdjustment: null,
      bonusPoints: pointsForFocusSession(25),
    },
  ];

  const quizzes: QuizRecord[] = [];

  return { goals, activePlan, focusSessions, quizzes };
}
