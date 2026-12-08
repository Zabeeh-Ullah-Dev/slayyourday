import { useState } from 'react';
import { Check, Play, RefreshCw, Plus } from 'lucide-react';

const SUBJECTS = ['Math', 'Programming', 'English', 'Science', 'Other'];

const POSTURE_LABELS = {
  reinforce: 'Reinforce missed topics',
  lighten: 'Lighten load to rebuild rhythm',
  accelerate: 'Advance pace',
  steady: 'Stay on current pace',
};

export default function AdaptiveCoachView({
  activePlan,
  yesterdaySummary,
  todayDate,
  onGeneratePlan,
  onAdaptPlan,
  onTogglePlanTask,
  onSyncTodayToGoals,
  onLaunchFocus,
}) {
  const [showNewForm, setShowNewForm] = useState(!activePlan);
  const [aiSubject, setAiSubject] = useState(activePlan?.subject || 'Programming');
  const [aiGoal, setAiGoal] = useState('');
  const [aiExamDate, setAiExamDate] = useState('');
  const [aiMinutes, setAiMinutes] = useState(activePlan?.minutesPerDay || 40);
  const [generating, setGenerating] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [localError, setLocalError] = useState('');
  const [latestAdaptation, setLatestAdaptation] = useState(null);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!aiGoal.trim()) return;
    setGenerating(true);
    setLocalError('');
    try {
      await onGeneratePlan({
        subject: aiSubject,
        goal: aiGoal.trim(),
        examDate: aiExamDate,
        minutesPerDay: aiMinutes,
      });
      setShowNewForm(false);
      setAiGoal('');
      setLatestAdaptation(null);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleAdapt = async () => {
    setAdapting(true);
    setLocalError('');
    try {
      const res = await onAdaptPlan();
      if (res?.adaptation) {
        setLatestAdaptation(res.adaptation);
      }
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setAdapting(false);
    }
  };

  const handleSyncToday = async () => {
    setSyncing(true);
    setLocalError('');
    try {
      await onSyncTodayToGoals();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSyncing(false);
    }
  };

  const dayLabelFor = (date) => {
    if (date === todayDate) return 'Today';
    if (yesterdaySummary && date === yesterdaySummary.date) return 'Yesterday';
    if (date > todayDate) {
      const todayMs = new Date(`${todayDate}T00:00:00`).getTime();
      const targetMs = new Date(`${date}T00:00:00`).getTime();
      const diff = Math.round((targetMs - todayMs) / 86400000);
      if (diff === 1) return 'Tomorrow';
      return date;
    }
    return date;
  };

  const recentRecord = latestAdaptation || activePlan?.adaptationHistory?.[0] || null;

  return (
    <div className="workspace-stack">
      <section className="page-intro row-between">
        <div>
          <h1 className="page-title">Adaptive AI study coach</h1>
          <p className="page-subtitle">
            Your schedule adjusts to what you actually completed or missed yesterday — not a static template.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setShowNewForm((prev) => !prev)}
        >
          <Plus size={15} aria-hidden="true" />
          <span>{showNewForm ? 'Close plan builder' : 'New study plan'}</span>
        </button>
      </section>

      {localError && (
        <div className="error" role="alert">
          {localError}
        </div>
      )}

      {/* Yesterday's Performance + Live Adaptation Engine */}
      {activePlan && (
        <section className="card coach-brief-card" aria-label="Yesterday performance review">
          <div className="coach-brief-head">
            <div>
              <span className="eyebrow">Yesterday&apos;s follow-through · {yesterdaySummary?.date || 'Recent'}</span>
              <h2>{activePlan.goal}</h2>
              <p className="meta-inline">
                {activePlan.subject} · {activePlan.minutesPerDay} min/day target
                {activePlan.examDate ? ` · Exam ${activePlan.examDate}` : ''} · Recommended:{' '}
                <strong>{POSTURE_LABELS[yesterdaySummary?.recommendedPosture || 'steady']}</strong>
              </p>
            </div>
            <button
              type="button"
              className="btn-primary btn-inline"
              onClick={handleAdapt}
              disabled={adapting}
            >
              <RefreshCw size={15} className={adapting ? 'spin' : ''} aria-hidden="true" />
              <span>{adapting ? 'Adapting schedule…' : 'Adapt plan to yesterday'}</span>
            </button>
          </div>

          <div className="yesterday-split">
            <div className="yesterday-col">
              <h3>
                Completed yesterday ({yesterdaySummary?.completedTasks?.length || 0})
              </h3>
              {yesterdaySummary?.completedTasks?.length ? (
                <ul className="plain-list">
                  {yesterdaySummary.completedTasks.map((item, idx) => (
                    <li key={idx} className="done-item">
                      <Check size={14} aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted-sm">No completed tasks recorded yesterday yet.</p>
              )}
            </div>

            <div className="yesterday-col">
              <h3>
                Missed or carried over ({yesterdaySummary?.missedTasks?.length || 0})
              </h3>
              {yesterdaySummary?.missedTasks?.length ? (
                <ul className="plain-list">
                  {yesterdaySummary.missedTasks.map((item, idx) => (
                    <li key={idx} className="missed-item">
                      <span className="missed-dash" aria-hidden="true">—</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted-sm">Zero missed tasks yesterday — ready to advance smoothly.</p>
              )}
            </div>
          </div>

          {recentRecord ? (
            <div className="coach-note-box" role="status">
              <div className="coach-note-header">
                <strong>Coach adjustment</strong>
                <span className="meta-inline">
                  Posture: {POSTURE_LABELS[recentRecord.adjustmentType] || recentRecord.adjustmentType}
                </span>
              </div>
              <p>{recentRecord.coachSummary || recentRecord.summary}</p>
              {Array.isArray(recentRecord.changes) && recentRecord.changes.length > 0 && (
                <ul className="changes-list">
                  {recentRecord.changes.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            activePlan.coachNote && (
              <div className="coach-note-box">
                <strong>Coach note</strong>
                <p>{activePlan.coachNote}</p>
              </div>
            )
          )}
        </section>
      )}

      {/* Optional New Study Plan Builder */}
      {showNewForm && (
        <section className="card">
          <h2>Create a new adaptive study plan</h2>
          <p className="section-sub">
            Describe what you are preparing for and how many minutes you have each day.
          </p>
          <form onSubmit={handleGenerate}>
            <div className="ai-form">
              <label htmlFor="plan-subject">
                Subject
                <select
                  id="plan-subject"
                  value={aiSubject}
                  onChange={(e) => setAiSubject(e.target.value)}
                >
                  {SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="plan-minutes">
                Minutes per day
                <input
                  id="plan-minutes"
                  type="number"
                  min="10"
                  max="480"
                  step="5"
                  value={aiMinutes}
                  onChange={(e) => setAiMinutes(Number(e.target.value))}
                  required
                />
              </label>
              <label htmlFor="plan-goal" className="span-2">
                What do you want to master?
                <input
                  id="plan-goal"
                  value={aiGoal}
                  onChange={(e) => setAiGoal(e.target.value)}
                  placeholder="e.g. Master organic chemistry reaction mechanisms for midterm"
                  required
                  maxLength={200}
                />
              </label>
              <label htmlFor="plan-exam">
                Exam or target date (optional)
                <input
                  id="plan-exam"
                  type="date"
                  value={aiExamDate}
                  onChange={(e) => setAiExamDate(e.target.value)}
                />
              </label>
            </div>
            <div className="form-actions">
              <button className="btn-primary btn-inline" type="submit" disabled={generating}>
                {generating ? 'Building study plan…' : 'Generate adaptive plan'}
              </button>
              {activePlan && (
                <button
                  type="button"
                  className="btn-ghost btn-inline"
                  onClick={() => setShowNewForm(false)}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Living Day-by-Day Schedule */}
      {activePlan && (
        <section className="card">
          <div className="section-head">
            <div>
              <h2>Living study schedule</h2>
              <p className="section-sub">
                Check off tasks as you finish them, or push today&apos;s tasks straight into Today&apos;s Goals.
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleSyncToday}
              disabled={syncing}
            >
              {syncing ? 'Syncing…' : "Push today's tasks to goals"}
            </button>
          </div>

          <ol className="plan-timeline">
            {activePlan.days.map((d) => {
              const label = dayLabelFor(d.date);
              const isToday = d.date === todayDate;
              const isPast = d.date < todayDate;
              return (
                <li
                  key={`${d.day}-${d.date}`}
                  className={`plan-day-row ${isToday ? 'is-today' : ''} ${isPast ? 'is-past' : ''}`}
                >
                  <div className="plan-day-head">
                    <div className="plan-day-title-wrap">
                      <span className="plan-day-num">
                        Day {d.day} · {label}
                      </span>
                      <span className="plan-day-title">{d.title}</span>
                    </div>
                    <span className="plan-day-min">{d.minutes} min</span>
                  </div>

                  {d.adaptedNote && (
                    <p className="plan-adapted-note">Coach update: {d.adaptedNote}</p>
                  )}

                  <ul className="plan-task-list">
                    {d.tasks.map((t) => (
                      <li key={t.id} className={t.completed ? 'plan-task done' : 'plan-task'}>
                        <button
                          type="button"
                          className="check"
                          onClick={() => onTogglePlanTask(t.id)}
                          aria-label={t.completed ? `Mark "${t.text}" incomplete` : `Mark "${t.text}" complete`}
                          aria-pressed={t.completed}
                        >
                          <Check size={13} className="check-mark" aria-hidden="true" />
                        </button>
                        <span className="plan-task-text">{t.text}</span>
                        {!t.completed && (
                          <button
                            type="button"
                            className="action-focus"
                            onClick={() =>
                              onLaunchFocus({
                                id: null,
                                subject: activePlan.subject,
                                task: t.text,
                                minutes: Math.max(
                                  15,
                                  Math.round(d.minutes / Math.max(1, d.tasks.length))
                                ),
                              })
                            }
                            aria-label={`Start focus timer for "${t.text}"`}
                          >
                            <Play size={12} aria-hidden="true" />
                            <span>Focus</span>
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>

          {activePlan.tip && <p className="hint">Study tip: {activePlan.tip}</p>}
        </section>
      )}
    </div>
  );
}
