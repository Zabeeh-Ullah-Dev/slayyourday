import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  analyzeYesterdayPerformance,
  applyCheckinAdjustmentToTomorrow,
  applyPlanAdaptation,
  buildDatedPlanDays,
  CheckinFeeling,
  computeStats,
  createGoal,
  dateStr,
  FocusSession,
  newId,
  offsetDateStr,
  pointsForFocusSession,
  QuizRecord,
  scoreQuizSubmission,
  StudyPlan,
  validateNewGoal,
} from './server/study-logic';
import { loadState, updateState } from './server/store';
import {
  adaptStudyPlan,
  generateDailyQuiz,
  generateStudyPlan,
  processFocusCheckin,
} from './server/ai-coach';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

function buildHydratedPayload() {
  const state = loadState();
  const stats = computeStats(state.goals, state.focusSessions, state.quizzes);
  const yesterdaySummary = analyzeYesterdayPerformance(
    state.goals,
    state.activePlan,
    state.focusSessions
  );
  return {
    ...state,
    stats,
    yesterdaySummary,
  };
}

async function startServer() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // ---------- Health & Hydrated State ----------
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storage: 'file',
      aiReady: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json(buildHydratedPayload());
  });

  app.get('/api/stats', (_req, res) => {
    const state = loadState();
    res.json(computeStats(state.goals, state.focusSessions, state.quizzes));
  });

  // ---------- Goals CRUD ----------
  app.get('/api/goals', (req, res) => {
    const { goals } = loadState();
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const subject = typeof req.query.subject === 'string' ? req.query.subject : '';
    res.json(
      goals.filter(
        (g) => (!date || g.createdDate === date) && (!subject || g.subject === subject)
      )
    );
  });

  app.post('/api/goals', (req, res) => {
    const err = validateNewGoal(req.body);
    if (err) return res.status(400).json({ error: err });
    const { result: goal } = updateState((state) => {
      const created = createGoal(req.body);
      state.goals.unshift(created);
      return created;
    });
    res.status(201).json(goal);
  });

  app.put('/api/goals/:id', (req, res) => {
    const { result } = updateState((state) => {
      const goal = state.goals.find((g) => g.id === req.params.id);
      if (!goal) return null;
      if (req.body.subject) goal.subject = String(req.body.subject).trim();
      if (req.body.task) goal.task = String(req.body.task).trim();
      if (req.body.minutes) goal.minutes = Math.min(480, Math.max(5, Number(req.body.minutes)));
      return goal;
    });
    if (!result) return res.status(404).json({ error: 'Goal not found.' });
    res.json(result);
  });

  app.patch('/api/goals/:id/toggle', (req, res) => {
    const { result } = updateState((state) => {
      const goal = state.goals.find((g) => g.id === req.params.id);
      if (!goal) return null;
      goal.completed = !goal.completed;
      goal.completedDate = goal.completed ? dateStr() : null;

      // Sync matching active plan task if text matches
      if (state.activePlan) {
        const lower = goal.task.toLowerCase();
        for (const day of state.activePlan.days) {
          for (const task of day.tasks) {
            if (task.text.toLowerCase() === lower) {
              task.completed = goal.completed;
            }
          }
        }
      }
      return goal;
    });
    if (!result) return res.status(404).json({ error: 'Goal not found.' });
    res.json(result);
  });

  app.delete('/api/goals/:id', (req, res) => {
    updateState((state) => {
      state.goals = state.goals.filter((g) => g.id !== req.params.id);
    });
    res.json({ ok: true });
  });

  // ---------- Feature 1: AI Study Plan + Adaptive Coach ----------
  app.post('/api/ai-plan', async (req, res) => {
    const aiRes = await generateStudyPlan(req.body || {});
    if (!aiRes.ok) {
      return res.status(aiRes.status).json({ error: aiRes.error, code: aiRes.code });
    }

    const today = new Date();
    const subject = String(req.body.subject || 'Programming').trim();
    const goal = String(req.body.goal || '').trim();
    const examDate = req.body.examDate ? String(req.body.examDate) : '';
    const minutesPerDay = Math.min(480, Math.max(10, Number(req.body.minutesPerDay) || 35));

    const newPlan: StudyPlan = {
      id: newId('plan'),
      subject,
      goal,
      examDate,
      minutesPerDay,
      createdDate: dateStr(today),
      tip: aiRes.data.tip,
      coachNote: aiRes.data.coachNote || aiRes.data.tip,
      days: buildDatedPlanDays(aiRes.data.plan, today),
      adaptationHistory: [],
    };

    updateState((state) => {
      state.activePlan = newPlan;
    });

    res.json({
      plan: aiRes.data.plan,
      tip: aiRes.data.tip,
      ...buildHydratedPayload(),
    });
  });

  app.post('/api/ai/adapt-plan', async (_req, res) => {
    const current = loadState();
    if (!current.activePlan) {
      return res.status(400).json({ error: 'Create a study plan first so the AI coach has a schedule to adapt.' });
    }

    const now = new Date();
    const today = dateStr(now);
    const yesterdaySummary = analyzeYesterdayPerformance(
      current.goals,
      current.activePlan,
      current.focusSessions,
      now
    );

    const aiRes = await adaptStudyPlan({
      plan: current.activePlan,
      yesterdaySummary,
      recentSessions: current.focusSessions,
      recentQuizzes: current.quizzes,
      todayDate: today,
    });

    if (!aiRes.ok) {
      return res.status(aiRes.status).json({ error: aiRes.error, code: aiRes.code });
    }

    const { result: adaptedPlan } = updateState((state) => {
      if (!state.activePlan) return null;
      const updated = applyPlanAdaptation(state.activePlan, aiRes.data, yesterdaySummary, now);
      state.activePlan = updated;
      return updated;
    });

    res.json({
      adaptation: aiRes.data,
      ...buildHydratedPayload(),
    });
  });

  app.patch('/api/plan/tasks/:taskId/toggle', (req, res) => {
    const { result } = updateState((state) => {
      if (!state.activePlan) return null;
      for (const day of state.activePlan.days) {
        const task = day.tasks.find((t) => t.id === req.params.taskId);
        if (task) {
          task.completed = !task.completed;
          // Mirror matching goal if present
          const lower = task.text.toLowerCase();
          const matchingGoal = state.goals.find(
            (g) => g.createdDate === day.date && g.task.toLowerCase() === lower
          );
          if (matchingGoal) {
            matchingGoal.completed = task.completed;
            matchingGoal.completedDate = task.completed ? dateStr() : null;
          }
          return task;
        }
      }
      return null;
    });

    if (!result) return res.status(404).json({ error: 'Plan task not found.' });
    res.json({ task: result, ...buildHydratedPayload() });
  });

  app.post('/api/plan/sync-today', (_req, res) => {
    const today = dateStr();
    const { result: addedCount } = updateState((state) => {
      if (!state.activePlan) return 0;
      const todayDay =
        state.activePlan.days.find((d) => d.date === today) || state.activePlan.days[0];
      if (!todayDay) return 0;

      const existingLower = new Set(
        state.goals.filter((g) => g.createdDate === today).map((g) => g.task.toLowerCase())
      );
      const perTaskMinutes = Math.max(
        10,
        Math.round(todayDay.minutes / Math.max(1, todayDay.tasks.length))
      );

      let added = 0;
      for (const t of todayDay.tasks) {
        if (!existingLower.has(t.text.toLowerCase())) {
          const g = createGoal({
            subject: state.activePlan.subject,
            task: t.text,
            minutes: perTaskMinutes,
            createdDate: today,
            sourcePlanDay: todayDay.day,
          });
          g.completed = t.completed;
          g.completedDate = t.completed ? today : null;
          state.goals.unshift(g);
          existingLower.add(t.text.toLowerCase());
          added += 1;
        }
      }
      return added;
    });

    res.json({ addedCount, ...buildHydratedPayload() });
  });

  app.post('/api/plan/add-review-task', (req, res) => {
    const topic = String(req.body?.topic || '').trim();
    const subject = String(req.body?.subject || 'Programming').trim();
    if (!topic) return res.status(400).json({ error: 'Topic is required.' });

    const tomorrow = offsetDateStr(1);
    updateState((state) => {
      const reviewText = `Quick review & 2 practice examples: ${topic}`;
      if (state.activePlan) {
        const tomorrowDay = state.activePlan.days.find((d) => d.date === tomorrow);
        if (tomorrowDay) {
          const exists = tomorrowDay.tasks.some((t) =>
            t.text.toLowerCase().includes(topic.toLowerCase())
          );
          if (!exists) {
            tomorrowDay.tasks.unshift({
              id: newId('rev'),
              text: reviewText,
              completed: false,
            });
            tomorrowDay.minutes = Math.min(480, tomorrowDay.minutes + 10);
            tomorrowDay.adaptedNote = `Added targeted review for "${topic}" from your daily quiz.`;
          }
        }
      } else {
        state.goals.unshift(
          createGoal({
            subject,
            task: reviewText,
            minutes: 15,
            createdDate: dateStr(),
          })
        );
      }
    });

    res.json(buildHydratedPayload());
  });

  // ---------- Feature 2: Focus Timer + AI Check-In ----------
  app.post('/api/focus/checkin', async (req, res) => {
    const body = req.body || {};
    const taskTitle = String(body.taskTitle || '').trim();
    const subject = String(body.subject || 'Programming').trim();
    const plannedMinutes = Math.min(180, Math.max(1, Number(body.plannedMinutes) || 25));
    const actualMinutes = Math.min(180, Math.max(1, Number(body.actualMinutes) || plannedMinutes));
    const feelingRaw = String(body.feeling || 'solid') as CheckinFeeling;
    const validFeelings: CheckinFeeling[] = ['smooth', 'solid', 'tough', 'distracted'];
    const feeling: CheckinFeeling = validFeelings.includes(feelingRaw) ? feelingRaw : 'solid';
    const note = String(body.note || '').trim().slice(0, 400);
    const goalId = body.goalId ? String(body.goalId) : null;
    const markGoalDone = Boolean(body.markGoalDone);

    if (!taskTitle) {
      return res.status(400).json({ error: 'Task title is required to log a focus check-in.' });
    }

    const current = loadState();
    const now = new Date();
    const tomorrow = offsetDateStr(1, now);
    const tomorrowDay = current.activePlan?.days.find((d) => d.date === tomorrow) || null;

    const aiRes = await processFocusCheckin({
      subject,
      taskTitle,
      plannedMinutes,
      actualMinutes,
      feeling,
      note,
      activePlan: current.activePlan,
      tomorrowDay,
    });

    if (!aiRes.ok) {
      return res.status(aiRes.status).json({ error: aiRes.error, code: aiRes.code });
    }

    const { result: session } = updateState((state) => {
      let tomorrowDiff = null;
      if (state.activePlan && aiRes.data.shouldAdjustTomorrow && aiRes.data.tomorrowTasks.length > 0) {
        const applied = applyCheckinAdjustmentToTomorrow(
          state.activePlan,
          {
            tomorrowTitle: aiRes.data.tomorrowTitle,
            tomorrowMinutes: aiRes.data.tomorrowMinutes,
            tomorrowTasks: aiRes.data.tomorrowTasks,
            rationale: aiRes.data.rationale,
          },
          now
        );
        state.activePlan = applied.updatedPlan;
        tomorrowDiff = applied.diff;
      }

      if (markGoalDone && goalId) {
        const linked = state.goals.find((g) => g.id === goalId);
        if (linked && !linked.completed) {
          linked.completed = true;
          linked.completedDate = dateStr(now);
        }
      }

      const created: FocusSession = {
        id: newId('focus'),
        date: dateStr(now),
        timestamp: now.toISOString(),
        subject,
        taskTitle,
        goalId,
        plannedMinutes,
        actualMinutes,
        feeling,
        note,
        coachReply: aiRes.data.coachReply,
        tomorrowAdjustment: tomorrowDiff,
        bonusPoints: pointsForFocusSession(actualMinutes),
      };
      state.focusSessions.unshift(created);
      state.focusSessions = state.focusSessions.slice(0, 40);
      return created;
    });

    res.status(201).json({
      session,
      ...buildHydratedPayload(),
    });
  });

  // ---------- Feature 3: 3-Question AI Quiz From Your Plan ----------
  app.post('/api/quiz/generate', async (req, res) => {
    const current = loadState();
    const today = dateStr();
    const customTopics: string[] = Array.isArray(req.body?.topics)
      ? req.body.topics.map((t: unknown) => String(t).trim()).filter(Boolean)
      : [];

    const completedToday = current.goals
      .filter((g) => g.createdDate === today && g.completed)
      .map((g) => g.task);
    const allToday = current.goals.filter((g) => g.createdDate === today).map((g) => g.task);
    const planToday =
      current.activePlan?.days.find((d) => d.date === today)?.tasks.map((t) => t.text) || [];

    let sourceTopics = Array.from(
      new Set(
        customTopics.length > 0
          ? customTopics
          : completedToday.length > 0
            ? [...completedToday, ...planToday.slice(0, 2)]
            : [...allToday, ...planToday]
      )
    ).slice(0, 5);
    if (sourceTopics.length === 0) {
      // No goals or plan tasks dated today (e.g. the plan has ended).
      // Fall back to the most recent study material instead of erroring:
      // the last plan day's tasks, then the newest goals, then the plan goal.
      const planDays = current.activePlan?.days || [];
      const lastPlanDay = planDays[planDays.length - 1];
      const recentGoalTasks = [...current.goals]
        .sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || '')))
        .map((g) => g.task);
      sourceTopics = Array.from(
        new Set([
          ...(lastPlanDay?.tasks.map((t) => t.text) || []),
          ...recentGoalTasks,
          ...(current.activePlan?.goal ? [current.activePlan.goal] : []),
        ])
      ).slice(0, 5);
    }

    const subject =
      String(req.body?.subject || '').trim() ||
      current.activePlan?.subject ||
      current.goals.find((g) => g.createdDate === today)?.subject ||
      'Programming';

    const aiRes = await generateDailyQuiz({
      subject,
      topics: sourceTopics,
      planGoal: current.activePlan?.goal,
    });

    if (!aiRes.ok) {
      return res.status(aiRes.status).json({ error: aiRes.error, code: aiRes.code });
    }

    const now = new Date();
    const quiz: QuizRecord = {
      id: newId('quiz'),
      date: dateStr(now),
      timestamp: now.toISOString(),
      subject,
      sourceTopics,
      questions: aiRes.questions,
      answers: [],
      score: 0,
      total: aiRes.questions.length,
      bonusPoints: 0,
      missedTopics: [],
      completed: false,
    };

    updateState((state) => {
      state.quizzes.unshift(quiz);
      state.quizzes = state.quizzes.slice(0, 25);
    });

    res.status(201).json({ quiz, ...buildHydratedPayload() });
  });

  app.post('/api/quiz/:id/submit', (req, res) => {
    const answers = Array.isArray(req.body?.answers)
      ? req.body.answers.map((a: unknown) => Number(a))
      : [];

    const { result } = updateState((state) => {
      const quiz = state.quizzes.find((q) => q.id === req.params.id);
      if (!quiz) return null;
      const scored = scoreQuizSubmission(quiz.questions, answers);
      quiz.answers = answers;
      quiz.score = scored.score;
      quiz.total = scored.total;
      quiz.bonusPoints = scored.bonusPoints;
      quiz.missedTopics = scored.missedTopics;
      quiz.completed = true;
      return { quiz, scored };
    });

    if (!result) return res.status(404).json({ error: 'Quiz not found.' });
    res.json({
      quiz: result.quiz,
      scored: result.scored,
      ...buildHydratedPayload(),
    });
  });

  // Express JSON error guard
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Server error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  // ---------- Frontend Hosting (Vite Middleware in Dev, Static Dist in Prod) ----------
  const clientDist = path.resolve(__dirname, 'client/dist');
  if (IS_PROD && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, 'client/vite.config.js'),
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`SlayYourDay running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SlayYourDay server:', err);
  process.exit(1);
});
