import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AdjustmentType,
  CheckinFeeling,
  FocusSession,
  PlanDay,
  QuizQuestion,
  QuizRecord,
  StudyPlan,
  YesterdaySummary,
} from './study-logic';
import { newId } from './study-logic';

const MODEL_NAME = 'gemini-3.5-flash-lite';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function getClient(): { ai: GoogleGenAI | null; error?: { status: number; code: string; error: string } } {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      ai: null,
      error: {
        status: 503,
        code: 'NO_AI_KEY',
        error: 'Gemini API key is not configured in Settings > Secrets. Add GEMINI_API_KEY to enable the AI study coach.',
      },
    };
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai };
}

function parseJsonSafe<T>(rawText: string | undefined): T {
  const cleaned = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
  if (!cleaned) {
    throw new Error('Gemini returned an empty response.');
  }
  return JSON.parse(cleaned) as T;
}

async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
}): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string; code?: string }> {
  const { ai, error } = getClient();
  if (!ai || error) {
    return { ok: false, status: error?.status || 503, error: error?.error || 'AI unavailable.', code: error?.code };
  }

  const backoffs = [0, 1200, 2500];
  let lastMessage = 'Unexpected error contacting Gemini.';
  let lastStatus = 502;

  for (let i = 0; i < backoffs.length; i++) {
    if (backoffs[i] > 0) await sleep(backoffs[i]);
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.schema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const parsed = parseJsonSafe<T>(response.text);
      return { ok: true, data: parsed };
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      lastStatus = typeof e?.status === 'number' ? e.status : 502;
      lastMessage = e?.message ? String(e.message).slice(0, 260) : lastMessage;

      if (lastStatus === 400 || lastStatus === 403) {
        return {
          ok: false,
          status: lastStatus,
          error: `Gemini API request failed (${lastStatus}). Please check your API key in Settings > Secrets.`,
        };
      }
      if (lastStatus !== 429 && lastStatus !== 503 && lastStatus !== 500) {
        break;
      }
    }
  }

  return {
    ok: false,
    status: lastStatus,
    error: `AI coach temporarily unavailable (${lastStatus}): ${lastMessage}`,
  };
}

// ---------------------------------------------------------------------------
// 1. Generate Initial Study Plan
// ---------------------------------------------------------------------------
export interface GeneratedPlanResult {
  not_a_study_topic: boolean;
  plan: Array<{ day: number; title: string; tasks: string[]; minutes: number }>;
  tip: string;
  coachNote: string;
}

export async function generateStudyPlan(input: {
  subject: string;
  goal: string;
  examDate?: string;
  minutesPerDay?: number;
  days?: number;
}): Promise<{ ok: true; data: GeneratedPlanResult } | { ok: false; status: number; error: string; code?: string }> {
  const subject = String(input.subject || '').trim();
  const goal = String(input.goal || '').trim();
  if (!subject) return { ok: false, status: 400, error: 'Subject is required.' };
  if (!goal) return { ok: false, status: 400, error: 'What you want to learn is required.' };

  const minutesPerDay = Math.min(480, Math.max(10, Number(input.minutesPerDay) || 35));
  let days = Number(input.days) || 0;
  if (!days || days < 1) {
    if (input.examDate) {
      const exam = new Date(`${input.examDate}T00:00:00`);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const diff = Math.ceil((exam.getTime() - today.getTime()) / 86400000);
      days = Number.isFinite(diff) && diff >= 1 ? Math.min(10, diff) : 5;
    } else {
      days = 5;
    }
  }
  days = Math.min(14, Math.max(2, Math.round(days)));

  const prompt = [
    `Subject: ${subject}`,
    `Learning goal: ${goal}`,
    input.examDate ? `Target exam date: ${input.examDate}` : 'No exam date specified.',
    `Daily budget: ${minutesPerDay} minutes per day for ${days} days.`,
    'First verify that the goal is a real study or skill-learning topic.',
    'If it is NOT a study topic (e.g. random gibberish, a random noun, or unrelated to learning), set not_a_study_topic=true and return an empty plan array.',
    `Otherwise set not_a_study_topic=false and build a concrete ${days}-day study plan where each day has 2 to 4 actionable, specific tasks that fit within ${minutesPerDay} minutes.`,
  ].join('\n');

  const res = await generateStructuredJson<GeneratedPlanResult>({
    systemInstruction:
      'You are a pragmatic, encouraging personal study coach. Give concrete, bite-sized study tasks instead of vague advice. Keep all prose crisp and direct.',
    prompt,
    schema: {
      type: Type.OBJECT,
      properties: {
        not_a_study_topic: { type: Type.BOOLEAN },
        tip: { type: Type.STRING },
        coachNote: { type: Type.STRING },
        plan: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              day: { type: Type.INTEGER },
              title: { type: Type.STRING },
              minutes: { type: Type.INTEGER },
              tasks: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['day', 'title', 'minutes', 'tasks'],
          },
        },
      },
      required: ['not_a_study_topic', 'plan', 'tip', 'coachNote'],
    },
  });

  if (!res.ok) return res;
  if (res.data.not_a_study_topic) {
    return {
      ok: false,
      status: 400,
      error: 'That does not look like a study topic. Try something specific you want to learn, such as React hooks or Linear Algebra.',
    };
  }
  if (!Array.isArray(res.data.plan) || res.data.plan.length === 0) {
    return { ok: false, status: 502, error: 'AI returned an empty study plan. Please try again.' };
  }
  return res;
}

// ---------------------------------------------------------------------------
// 2. Adaptive AI Coach — Adapt Plan to Yesterday's Reality
// ---------------------------------------------------------------------------
export interface AdaptedPlanResult {
  coachSummary: string;
  adjustmentType: AdjustmentType;
  changes: string[];
  updatedDays: Array<{
    day: number;
    title: string;
    minutes: number;
    tasks: string[];
    adaptedNote: string;
  }>;
}

export async function adaptStudyPlan(input: {
  plan: StudyPlan;
  yesterdaySummary: YesterdaySummary;
  recentSessions: FocusSession[];
  recentQuizzes: QuizRecord[];
  todayDate: string;
}): Promise<{ ok: true; data: AdaptedPlanResult } | { ok: false; status: number; error: string; code?: string }> {
  const upcomingDays = input.plan.days.filter((d) => d.date >= input.todayDate);
  const daysCount = Math.max(2, Math.min(6, upcomingDays.length || 3));

  const recentMissedTopics = input.recentQuizzes
    .slice(0, 3)
    .flatMap((q) => q.missedTopics || []);

  const prompt = [
    `Active study plan goal: ${input.plan.goal} (${input.plan.subject}, target ${input.plan.minutesPerDay} min/day).`,
    `Yesterday (${input.yesterdaySummary.date}) performance:`,
    `- Completed tasks (${input.yesterdaySummary.completedTasks.length}): ${input.yesterdaySummary.completedTasks.join('; ') || 'None'}`,
    `- Missed tasks (${input.yesterdaySummary.missedTasks.length}): ${input.yesterdaySummary.missedTasks.join('; ') || 'None'}`,
    `- Completion rate: ${input.yesterdaySummary.completionRate}%`,
    `- Recommended coaching posture: ${input.yesterdaySummary.recommendedPosture}`,
    input.yesterdaySummary.recentToughSessions.length > 0
      ? `- Recent tough/distracted focus sessions: ${input.yesterdaySummary.recentToughSessions.join('; ')}`
      : '- No tough focus sessions logged recently.',
    recentMissedTopics.length > 0
      ? `- Recent missed quiz topics to reinforce: ${recentMissedTopics.join(', ')}`
      : '- No missed quiz topics logged.',
    'Current upcoming schedule (starting today):',
    JSON.stringify(
      upcomingDays.map((d) => ({
        day: d.day,
        date: d.date,
        title: d.title,
        minutes: d.minutes,
        tasks: d.tasks.map((t) => t.text),
      }))
    ),
    `Task: Rewrite the next ${daysCount} upcoming days starting today so the plan genuinely adapts to what happened yesterday.`,
    '- If tasks were missed, carry over the highest-leverage missed concept into today as a focused warm-up and rebalance load so today stays realistic (do not just pile everything on!).',
    '- If yesterday was 100% completed smoothly, slightly advance depth or add a synthesis mini-project.',
    '- Return coachSummary (2 crisp sentences referencing specific tasks), adjustmentType (one of: lighten, reinforce, accelerate, steady), 2 to 4 concrete bullet changes explaining what moved and why, and updatedDays.',
  ].join('\n');

  const res = await generateStructuredJson<AdaptedPlanResult>({
    systemInstruction:
      'You are an adaptive study coach who adjusts plans based on real student follow-through. Never shame missed tasks; reshape the schedule intelligently so momentum survives.',
    prompt,
    schema: {
      type: Type.OBJECT,
      properties: {
        coachSummary: { type: Type.STRING },
        adjustmentType: {
          type: Type.STRING,
          enum: ['lighten', 'reinforce', 'accelerate', 'steady'],
        },
        changes: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        updatedDays: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              day: { type: Type.INTEGER },
              title: { type: Type.STRING },
              minutes: { type: Type.INTEGER },
              tasks: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              adaptedNote: { type: Type.STRING },
            },
            required: ['day', 'title', 'minutes', 'tasks', 'adaptedNote'],
          },
        },
      },
      required: ['coachSummary', 'adjustmentType', 'changes', 'updatedDays'],
    },
  });

  if (!res.ok) return res;
  if (!Array.isArray(res.data.updatedDays) || res.data.updatedDays.length === 0) {
    return { ok: false, status: 502, error: 'AI coach could not generate adapted days. Please try again.' };
  }
  return res;
}

// ---------------------------------------------------------------------------
// 3. Focus Timer AI Check-In (adjusts tomorrow's plan!)
// ---------------------------------------------------------------------------
export interface FocusCheckinAiResult {
  coachReply: string;
  shouldAdjustTomorrow: boolean;
  tomorrowTitle: string;
  tomorrowMinutes: number;
  tomorrowTasks: string[];
  rationale: string;
}

export async function processFocusCheckin(input: {
  subject: string;
  taskTitle: string;
  plannedMinutes: number;
  actualMinutes: number;
  feeling: CheckinFeeling;
  note: string;
  activePlan: StudyPlan | null;
  tomorrowDay: PlanDay | null;
}): Promise<{ ok: true; data: FocusCheckinAiResult } | { ok: false; status: number; error: string; code?: string }> {
  const feelingDescriptions: Record<CheckinFeeling, string> = {
    smooth: 'Smooth — nailed it and felt confident',
    solid: 'Solid — steady progress, right level of challenge',
    tough: 'Tough — hit friction or got stuck on concepts',
    distracted: 'Distracted — low energy or interrupted focus',
  };

  const prompt = [
    `The student just finished a focus session.`,
    `- Subject: ${input.subject}`,
    `- Task studied: ${input.taskTitle}`,
    `- Duration: ${input.actualMinutes} minutes completed (planned ${input.plannedMinutes} minutes)`,
    `- Student check-in feeling: ${feelingDescriptions[input.feeling]}`,
    `- Student reflection note: ${input.note || 'No extra note provided.'}`,
    input.activePlan
      ? `- Active study plan goal: ${input.activePlan.goal} (${input.activePlan.minutesPerDay} min/day)`
      : '- No active multi-day plan yet.',
    input.tomorrowDay
      ? `- Current plan for tomorrow (${input.tomorrowDay.date}): "${input.tomorrowDay.title}" (${input.tomorrowDay.minutes} min), tasks: ${input.tomorrowDay.tasks.map((t) => t.text).join('; ')}`
      : '- Tomorrow currently has no scheduled plan day.',
    'Instructions:',
    '1. Write a warm, sharp 2-sentence coachReply directly referencing what they studied and how it felt.',
    '2. Decide how tomorrow should adapt based on this check-in (set shouldAdjustTomorrow=true whenever an active plan exists so tomorrow stays tuned to their energy and blockers).',
    '   - If tough: insert a short targeted review/scaffold task addressing their blocker and trim overload.',
    '   - If distracted: shorten tomorrow into tighter 15-20 min sprints with a very easy first win.',
    '   - If smooth: keep pace crisp and add one slightly deeper application prompt.',
    '   - If solid: refine tomorrow cleanly to build directly on today.',
    '3. Provide tomorrowTitle, tomorrowMinutes, tomorrowTasks (2 to 4 concrete tasks), and a 1-sentence rationale explaining the change.',
  ].join('\n');

  return generateStructuredJson<FocusCheckinAiResult>({
    systemInstruction:
      'You are a concise, perceptive study coach responding immediately after a Pomodoro focus block. Keep feedback grounded, practical, and specific.',
    prompt,
    schema: {
      type: Type.OBJECT,
      properties: {
        coachReply: { type: Type.STRING },
        shouldAdjustTomorrow: { type: Type.BOOLEAN },
        tomorrowTitle: { type: Type.STRING },
        tomorrowMinutes: { type: Type.INTEGER },
        tomorrowTasks: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        rationale: { type: Type.STRING },
      },
      required: ['coachReply', 'shouldAdjustTomorrow', 'tomorrowTitle', 'tomorrowMinutes', 'tomorrowTasks', 'rationale'],
    },
  });
}

// ---------------------------------------------------------------------------
// 4. 3-Question AI Quiz From Your Plan / Today's Tasks
// ---------------------------------------------------------------------------
export interface QuizAiResult {
  questions: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    topic: string;
  }>;
}

export async function generateDailyQuiz(input: {
  subject: string;
  topics: string[];
  planGoal?: string;
}): Promise<{ ok: true; questions: QuizQuestion[] } | { ok: false; status: number; error: string; code?: string }> {
  const cleanTopics = input.topics.map((t) => t.trim()).filter(Boolean).slice(0, 6);
  if (cleanTopics.length === 0) {
    return { ok: false, status: 400, error: 'Add or complete at least one study goal or plan task before generating a quiz.' };
  }

  const prompt = [
    `Subject: ${input.subject}`,
    input.planGoal ? `Overall learning goal: ${input.planGoal}` : '',
    `Topics studied today: ${cleanTopics.join('; ')}`,
    'Generate exactly 3 quick, high-signal conceptual multiple-choice questions that test real understanding (not trivial definitions) of the studied topics.',
    'Rules:',
    '- Exactly 3 questions.',
    '- Each question must have exactly 4 concise options (options[0..3]).',
    '- correctIndex must be an integer 0, 1, 2, or 3.',
    '- explanation must be 1 to 2 crisp sentences explaining why the answer is right.',
    '- topic must be a short 2 to 5 word topic label from the studied material.',
  ]
    .filter(Boolean)
    .join('\n');

  const res = await generateStructuredJson<QuizAiResult>({
    systemInstruction:
      'You are an active-recall quiz designer. Write crisp, unambiguous conceptual questions that genuinely check whether a student retained what they just studied.',
    prompt,
    schema: {
      type: Type.OBJECT,
      properties: {
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correctIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
              topic: { type: Type.STRING },
            },
            required: ['question', 'options', 'correctIndex', 'explanation', 'topic'],
          },
        },
      },
      required: ['questions'],
    },
  });

  if (!res.ok) return res;
  const rawQuestions = Array.isArray(res.data.questions) ? res.data.questions.slice(0, 3) : [];
  if (rawQuestions.length === 0) {
    return { ok: false, status: 502, error: 'AI returned no quiz questions. Please try again.' };
  }

  const questions: QuizQuestion[] = rawQuestions.map((q, idx) => {
    const opts = Array.isArray(q.options) ? q.options.slice(0, 4).map((o) => String(o).trim()) : [];
    while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
    const safeIdx = Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < opts.length ? q.correctIndex : 0;
    return {
      id: newId(`q${idx + 1}`),
      question: String(q.question || `Question ${idx + 1}`).trim(),
      options: opts,
      correctIndex: safeIdx,
      explanation: String(q.explanation || 'Review this concept in your notes.').trim(),
      topic: String(q.topic || cleanTopics[idx % cleanTopics.length] || input.subject).slice(0, 80),
    };
  });

  return { ok: true, questions };
}
