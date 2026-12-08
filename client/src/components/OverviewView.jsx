import { useMemo, useState } from 'react';
import { ArrowRight, Check, Play } from 'lucide-react';

const SUBJECTS = ['Math', 'Programming', 'English', 'Science', 'Other'];

function pointsForGoal(g) {
  return g.completed ? 10 + Math.floor((g.minutes || 0) / 10) : 0;
}

export default function OverviewView({
  goals,
  stats,
  activePlan,
  yesterdaySummary,
  focusSessions,
  quizzes,
  onCreateGoal,
  onUpdateGoal,
  onToggleGoal,
  onDeleteGoal,
  onNavigate,
  onLaunchFocus,
}) {
  const [subject, setSubject] = useState('Programming');
  const [task, setTask] = useState('');
  const [minutes, setMinutes] = useState(25);
  const [filter, setFilter] = useState('All');
  const [editing, setEditing] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const today = stats?.today || '';
  const todays = useMemo(() => goals.filter((g) => g.createdDate === today), [goals, today]);
  const shown = useMemo(
    () => todays.filter((g) => filter === 'All' || g.subject === filter),
    [todays, filter]
  );

  const doneToday = todays.filter((g) => g.completed).length;
  const todayProgress = todays.length ? Math.round((doneToday / todays.length) * 100) : 0;
  const minutesDone = todays.filter((g) => g.completed).reduce((s, g) => s + g.minutes, 0);
  const minutesTarget = todays.reduce((s, g) => s + g.minutes, 0);

  const hasAdaptedToday = Boolean(
    activePlan?.adaptationHistory?.some((item) => item.date === today)
  );
  const sessionsToday = focusSessions.filter((s) => s.date === today).length;
  const quizzesToday = quizzes.filter((q) => q.completed && q.date === today).length;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!task.trim() || submitting) return;
    setSubmitting(true);
    try {
      if (editing) {
        await onUpdateGoal(editing.id, { subject, task: task.trim(), minutes });
        setEditing(null);
      } else {
        await onCreateGoal({ subject, task: task.trim(), minutes });
      }
      setTask('');
      setMinutes(25);
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (g) => {
    setEditing(g);
    setSubject(g.subject);
    setTask(g.task);
    setMinutes(g.minutes);
  };

  return (
    <div className="workspace-stack">
      <section className="page-intro">
        <div>
          <h1 className="page-title">Today&apos;s study desk</h1>
          <p className="page-subtitle">
            Plan with an adaptive coach, lock in with a focus timer, and close the loop with a 3-question quiz.
          </p>
        </div>
      </section>

      {stats && (
        <section className="stats-grid" aria-label="Study metrics">
          <div className="stat-card">
            <span className="stat-label">Total points</span>
            <span className="stat-value">{stats.totalPoints}</span>
            <span className="stat-sub">
              {stats.completedCount} {stats.completedCount === 1 ? 'goal' : 'goals'} ·{' '}
              {stats.focusSessionsCount} {stats.focusSessionsCount === 1 ? 'focus log' : 'focus logs'} ·{' '}
              {stats.quizzesCompleted} {stats.quizzesCompleted === 1 ? 'quiz' : 'quizzes'}
            </span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Current streak</span>
            <span className="stat-value accent">
              {stats.streak} {stats.streak === 1 ? 'day' : 'days'}
            </span>
            <span className="stat-sub">Finish a goal or focus block daily to keep it alive</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Today&apos;s completion</span>
            <span className="stat-value">
              {doneToday}/{todays.length} done
            </span>
            <span className="stat-sub">
              {minutesDone} of {minutesTarget} min · {todayProgress}% complete
            </span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Focus &amp; recall</span>
            <span className="stat-value">{stats.focusMinutesToday} min</span>
            <span className="stat-sub">
              {stats.quizzesCompleted > 0
                ? `Quiz avg ${stats.averageQuizScore}% across ${stats.quizzesCompleted} tests`
                : 'No quiz scored yet today'}
            </span>
          </div>
        </section>
      )}

      {/* Connected 3-Step Learning Loop Strip */}
      <section className="card loop-card" aria-label="Daily learning loop">
        <div className="section-head">
          <div>
            <h2>Your daily learning loop</h2>
            <p className="section-sub">Each step feeds real progress directly into the next.</p>
          </div>
        </div>
        <div className="loop-steps">
          <div className="loop-step">
            <div className="loop-step-top">
              <span className="step-index">01</span>
              <span className="step-status">
                {hasAdaptedToday
                  ? 'Adapted today'
                  : yesterdaySummary?.missedTasks?.length
                    ? `${yesterdaySummary.missedTasks.length} missed yesterday`
                    : 'Plan ready'}
              </span>
            </div>
            <h3>Adapt to yesterday</h3>
            <p className="loop-desc">
              {yesterdaySummary?.missedTasks?.length
                ? `Yesterday: ${yesterdaySummary.completedTasks.length} done, ${yesterdaySummary.missedTasks.length} missed. Let the coach reshape today.`
                : activePlan
                  ? `Active plan: ${activePlan.subject} (${activePlan.minutesPerDay} min/day).`
                  : 'Create an adaptive study plan tailored to your daily budget.'}
            </p>
            <button
              type="button"
              className="btn-link"
              onClick={() => onNavigate('coach')}
            >
              <span>{hasAdaptedToday ? 'Review adapted plan' : 'Open AI Coach'}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="loop-step">
            <div className="loop-step-top">
              <span className="step-index">02</span>
              <span className="step-status">
                {sessionsToday > 0 ? `${sessionsToday} check-in logged` : 'Ready to focus'}
              </span>
            </div>
            <h3>Focus timer + check-in</h3>
            <p className="loop-desc">
              Run a Pomodoro sprint on any task, tell the coach how it went, and automatically adjust tomorrow&apos;s plan.
            </p>
            <button
              type="button"
              className="btn-link"
              onClick={() => onNavigate('focus')}
            >
              <span>Launch focus timer</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="loop-step">
            <div className="loop-step-top">
              <span className="step-index">03</span>
              <span className="step-status">
                {quizzesToday > 0 ? `${quizzesToday} quiz completed` : '3 quick questions'}
              </span>
            </div>
            <h3>Test what you studied</h3>
            <p className="loop-desc">
              Generate 3 conceptual questions straight from today&apos;s tasks and feed weak spots back into tomorrow&apos;s review.
            </p>
            <button
              type="button"
              className="btn-link"
              onClick={() => onNavigate('quiz')}
            >
              <span>Take daily quiz</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      <div className="overview-grid">
        <section className="card form-card">
          <h2>{editing ? 'Edit study goal' : 'Add a study goal'}</h2>
          <p className="section-sub">Small blocks win streaks — aim for 20 to 35 minutes.</p>
          <form onSubmit={handleSubmit}>
            <label htmlFor="goal-subject">
              Subject
              <select
                id="goal-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              >
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label htmlFor="goal-task">
              What will you study?
              <input
                id="goal-task"
                value={task}
                onChange={(e) => setTask(e.target.value)}
                placeholder="e.g. Practice React useEffect cleanups"
                required
                maxLength={140}
              />
            </label>
            <label htmlFor="goal-minutes">
              Minutes target
              <input
                id="goal-minutes"
                type="number"
                min="5"
                max="480"
                step="5"
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
                required
              />
            </label>
            <button className="btn-primary" type="submit" disabled={submitting}>
              {editing ? 'Save changes' : 'Add goal'}
            </button>
            {editing && (
              <button
                className="btn-ghost"
                type="button"
                onClick={() => {
                  setEditing(null);
                  setTask('');
                }}
              >
                Cancel edit
              </button>
            )}
          </form>
        </section>

        <section className="card goals-card">
          <div className="goals-head">
            <div>
              <h2>Today&apos;s goals</h2>
              <p className="section-sub compact">
                Check off completed goals or jump straight into a Pomodoro focus block.
              </p>
            </div>
            <div className="filter-group" role="group" aria-label="Filter goals by subject">
              {['All', ...SUBJECTS].map((s) => (
                <button
                  key={s}
                  type="button"
                  className={filter === s ? 'seg-btn active' : 'seg-btn'}
                  onClick={() => setFilter(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="empty-state">
              <p>
                {filter === 'All'
                  ? 'No study goals yet for today. Add one on the left or sync today from your AI Coach plan.'
                  : `No ${filter} goals scheduled for today.`}
              </p>
              {activePlan && filter === 'All' && (
                <button type="button" className="btn-secondary" onClick={() => onNavigate('coach')}>
                  Open AI Coach plan
                </button>
              )}
            </div>
          ) : (
            <ul className="goal-list">
              {shown.map((g) => (
                <li key={g.id} className={g.completed ? 'goal done' : 'goal'}>
                  <button
                    type="button"
                    className="check"
                    onClick={() => onToggleGoal(g)}
                    aria-label={g.completed ? `Mark "${g.task}" as not done` : `Mark "${g.task}" as done`}
                    aria-pressed={g.completed}
                  >
                    <Check size={13} className="check-mark" aria-hidden="true" />
                  </button>
                  <div className="goal-body">
                    <span className="goal-task">{g.task}</span>
                    <span className="goal-meta">
                      {g.subject} · {g.minutes} min ·{' '}
                      <span className="pts">
                        {g.completed
                          ? `+${pointsForGoal(g)} pts earned`
                          : `${pointsForGoal({ ...g, completed: true })} pts when done`}
                      </span>
                    </span>
                  </div>
                  <div className="goal-actions">
                    {!g.completed && (
                      <button
                        type="button"
                        className="action-focus"
                        onClick={() => onLaunchFocus(g)}
                        aria-label={`Focus on "${g.task}"`}
                      >
                        <Play size={12} aria-hidden="true" />
                        <span>Focus</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEdit(g)}
                      aria-label={`Edit "${g.task}"`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="action-delete"
                      onClick={() => onDeleteGoal(g.id)}
                      aria-label={`Delete "${g.task}"`}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Signature Weekly Points Chart */}
      <section className="card chart-card">
        <div className="section-head">
          <div>
            <h2>This week</h2>
            <p className="section-sub">
              Daily points earned from completed goals, focus check-ins, and quizzes.
            </p>
          </div>
          <span className="meta-inline">
            Today: {stats?.weekly?.[stats.weekly.length - 1]?.points || 0} pts
          </span>
        </div>
        <div className="chart">
          {stats?.weekly.map((d) => (
            <div key={d.date} className={'bar-col' + (d.date === stats.today ? ' today' : '')}>
              <span className="bar-value">{d.points}</span>
              <div className="bar-track">
                <div
                  className="bar-fill"
                  style={{
                    height: `${Math.max(d.points ? 10 : 3, (d.points / (stats.maxPoints || 10)) * 100)}%`,
                  }}
                  title={`${d.date}: ${d.points} points`}
                />
              </div>
              <span className="bar-label">{d.label}</span>
            </div>
          ))}
        </div>
        <p className="hint">
          Streak rule: complete at least one goal or focus block on consecutive days. Bonus points stack from focus check-ins (+5 to +14) and daily quizzes (+5 per correct answer).
        </p>
      </section>
    </div>
  );
}
