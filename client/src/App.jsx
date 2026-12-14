import { useCallback, useEffect, useState } from 'react';
import { studyApi, resetWorkspace } from './api';
import OverviewView from './components/OverviewView';
import AdaptiveCoachView from './components/AdaptiveCoachView';
import FocusTimerView from './components/FocusTimerView';
import DailyQuizView from './components/DailyQuizView';

const NAV_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'coach', label: 'AI Coach' },
  { id: 'focus', label: 'Focus Timer' },
  { id: 'quiz', label: 'Daily Quiz' },
];

function pointsForGoal(g) {
  return g.completed ? 10 + Math.floor((g.minutes || 0) / 10) : 0;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [goals, setGoals] = useState([]);
  const [stats, setStats] = useState(null);
  const [activePlan, setActivePlan] = useState(null);
  const [yesterdaySummary, setYesterdaySummary] = useState(null);
  const [focusSessions, setFocusSessions] = useState([]);
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [focusTarget, setFocusTarget] = useState(null);

  const flash = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3200);
  }, []);

  const applyHydrated = useCallback((data) => {
    if (!data) return;
    if (Array.isArray(data.goals)) setGoals(data.goals);
    if (data.stats) setStats(data.stats);
    if ('activePlan' in data) setActivePlan(data.activePlan);
    if ('yesterdaySummary' in data) setYesterdaySummary(data.yesterdaySummary);
    if (Array.isArray(data.focusSessions)) setFocusSessions(data.focusSessions);
    if (Array.isArray(data.quizzes)) setQuizzes(data.quizzes);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await studyApi.getState();
      applyHydrated(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load study data.');
    } finally {
      setLoading(false);
    }
  }, [applyHydrated]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleCreateGoal = async (body) => {
    await studyApi.createGoal(body);
    flash('Study goal added');
    await refresh();
  };

  const handleUpdateGoal = async (id, body) => {
    await studyApi.updateGoal(id, body);
    flash('Study goal updated');
    await refresh();
  };

  const handleToggleGoal = async (goal) => {
    const updated = await studyApi.toggleGoal(goal.id);
    if (updated.completed) {
      flash(`+${pointsForGoal(updated)} points earned`);
    }
    await refresh();
  };

  const handleDeleteGoal = async (id) => {
    await studyApi.deleteGoal(id);
    flash('Goal removed');
    await refresh();
  };

  const handleGeneratePlan = async (body) => {
    const data = await studyApi.generatePlan(body);
    applyHydrated(data);
    flash('Adaptive study plan created');
    return data;
  };

  const handleAdaptPlan = async () => {
    const data = await studyApi.adaptPlan();
    applyHydrated(data);
    flash('Plan adapted to yesterday');
    return data;
  };

  const handleTogglePlanTask = async (taskId) => {
    const data = await studyApi.togglePlanTask(taskId);
    applyHydrated(data);
  };

  const handleSyncTodayToGoals = async () => {
    const data = await studyApi.syncPlanToday();
    applyHydrated(data);
    flash(
      data.addedCount > 0
        ? `Added ${data.addedCount} plan ${data.addedCount === 1 ? 'task' : 'tasks'} to today`
        : "Today's plan tasks are already in your goals"
    );
  };

  const handleSubmitCheckin = async (body) => {
    const data = await studyApi.submitFocusCheckin(body);
    applyHydrated(data);
    flash(`+${data.session?.bonusPoints || 5} focus points · tomorrow updated`);
    return data;
  };

  const handleGenerateQuiz = async (body) => {
    const data = await studyApi.generateQuiz(body);
    applyHydrated(data);
    return data;
  };

  const handleSubmitQuiz = async (quizId, answers) => {
    const data = await studyApi.submitQuiz(quizId, answers);
    applyHydrated(data);
    flash(`Quiz scored: ${data.quiz.score}/${data.quiz.total} (+${data.quiz.bonusPoints} pts)`);
    return data;
  };

  const handleAddReviewTopic = async (body) => {
    const data = await studyApi.addReviewTask(body);
    applyHydrated(data);
    flash("Review task added to tomorrow's plan");
  };

  const handleLaunchFocus = (goalOrTask) => {
    setFocusTarget(goalOrTask);
    setActiveTab('focus');
  };

  const clearFocusTarget = useCallback(() => setFocusTarget(null), []);

  return (
    <div className="app-shell">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand-link"
            onClick={() => setActiveTab('overview')}
          >
            <span className="logo-mark" aria-hidden="true">S</span>
            <span>SlayYourDay</span>
          </button>

          <nav className="top-nav" aria-label="Primary">
            {NAV_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={activeTab === tab.id ? 'nav-link active' : 'nav-link'}
                aria-current={activeTab === tab.id ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            className="btn-primary top-cta"
            onClick={() => setActiveTab('focus')}
          >
            Start focus
          </button>
        </div>
      </header>

      <main className="page">
        {toast && (
          <div className="toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="loading-state" aria-busy="true">
            <div className="skeleton-row" />
            <div className="skeleton-grid">
              <div className="skeleton-box" />
              <div className="skeleton-box" />
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewView
                goals={goals}
                stats={stats}
                activePlan={activePlan}
                yesterdaySummary={yesterdaySummary}
                focusSessions={focusSessions}
                quizzes={quizzes}
                onCreateGoal={handleCreateGoal}
                onUpdateGoal={handleUpdateGoal}
                onToggleGoal={handleToggleGoal}
                onDeleteGoal={handleDeleteGoal}
                onNavigate={setActiveTab}
                onLaunchFocus={handleLaunchFocus}
              />
            )}

            {activeTab === 'coach' && (
              <AdaptiveCoachView
                activePlan={activePlan}
                yesterdaySummary={yesterdaySummary}
                todayDate={stats?.today || ''}
                onGeneratePlan={handleGeneratePlan}
                onAdaptPlan={handleAdaptPlan}
                onTogglePlanTask={handleTogglePlanTask}
                onSyncTodayToGoals={handleSyncTodayToGoals}
                onLaunchFocus={handleLaunchFocus}
              />
            )}

            {activeTab === 'focus' && (
              <FocusTimerView
                goals={goals}
                activePlan={activePlan}
                focusSessions={focusSessions}
                todayDate={stats?.today || ''}
                preselectedTarget={focusTarget}
                onClearPreselected={clearFocusTarget}
                onSubmitCheckin={handleSubmitCheckin}
                onNavigate={setActiveTab}
              />
            )}

            {activeTab === 'quiz' && (
              <DailyQuizView
                goals={goals}
                activePlan={activePlan}
                quizzes={quizzes}
                todayDate={stats?.today || ''}
                onGenerateQuiz={handleGenerateQuiz}
                onSubmitQuiz={handleSubmitQuiz}
                onAddReviewTopic={handleAddReviewTopic}
              />
            )}
          </>
        )}

        <footer className="footer">
          <div className="footer-main">
            <div className="footer-about">
              <p className="footer-name">
                <span className="logo-mark footer-mark" aria-hidden="true">S</span>
                SlayYourDay
              </p>
              <p className="footer-byline">Built by Zabeeh Ullah — Full Stack Software Engineer, MERN stack &amp; real-time web apps.</p>
            </div>
            <div className="footer-links">
              <a href="https://pk.linkedin.com/in/zabeeh-ullah-1b6094382" target="_blank" rel="noreferrer">LinkedIn</a>
              <a href="https://github.com/Zabeeh-Ullah-Dev" target="_blank" rel="noreferrer">GitHub</a>
              <a href="https://zabeeh-ullah.netlify.app/" target="_blank" rel="noreferrer">Portfolio</a>
            </div>
          </div>
          <p className="footer-note">
            Plan · Study with Focus Check-In · Test with Daily Quiz · Adapt to Yesterday — built for SLAY HACKS 2026 • React + Express + MongoDB • AI study plans powered by Gemini
          </p>
          <p className="footer-note">
            This is your personal workspace, saved for this browser — nobody else sees your goals or plan.{' '}
            <button
              type="button"
              className="footer-reset"
              onClick={() => {
                if (window.confirm('Start over with a fresh workspace? Your current goals and plan in this browser will be left behind.')) {
                  resetWorkspace();
                }
              }}
            >
              Reset workspace
            </button>
          </p>
        </footer>
      </main>
    </div>
  );
}
