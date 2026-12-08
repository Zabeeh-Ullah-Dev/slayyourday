import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Pause, Play, RotateCcw } from 'lucide-react';

const PRESETS = [
  { label: '15 min sprint', minutes: 15 },
  { label: '25 min focus', minutes: 25 },
  { label: '45 min deep work', minutes: 45 },
  { label: '5 min break', minutes: 5 },
];

const FEELINGS = [
  { value: 'smooth', label: 'Smooth', detail: 'Nailed it, ready to push ahead' },
  { value: 'solid', label: 'Solid', detail: 'Steady pace, right difficulty' },
  { value: 'tough', label: 'Tough', detail: 'Hit friction or got stuck' },
  { value: 'distracted', label: 'Distracted', detail: 'Low energy or interrupted' },
];

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Ignore audio restriction errors in headless/muted environments
  }
}

export default function FocusTimerView({
  goals,
  activePlan,
  focusSessions,
  todayDate,
  preselectedTarget,
  onClearPreselected,
  onSubmitCheckin,
  onNavigate,
}) {
  const todayGoals = useMemo(
    () => goals.filter((g) => g.createdDate === todayDate),
    [goals, todayDate]
  );

  const defaultGoal = preselectedTarget || todayGoals.find((g) => !g.completed) || todayGoals[0] || null;

  const [selectedGoalId, setSelectedGoalId] = useState(defaultGoal?.id || 'custom');
  const [customTask, setCustomTask] = useState(
    defaultGoal ? defaultGoal.task : activePlan?.goal || 'Focused study session'
  );
  const [subject, setSubject] = useState(defaultGoal?.subject || activePlan?.subject || 'Programming');
  const [durationMinutes, setDurationMinutes] = useState(defaultGoal?.minutes || 25);
  const [secondsLeft, setSecondsLeft] = useState((defaultGoal?.minutes || 25) * 60);
  const [running, setRunning] = useState(false);

  // Check-in workflow state
  const [showCheckin, setShowCheckin] = useState(false);
  const [feeling, setFeeling] = useState('solid');
  const [note, setNote] = useState('');
  const [markGoalDone, setMarkGoalDone] = useState(Boolean(defaultGoal?.id));
  const [submitting, setSubmitting] = useState(false);
  const [checkinError, setCheckinError] = useState('');
  const [lastResult, setLastResult] = useState(null);

  const elapsedSecondsRef = useRef(0);

  // Sync if user launched Focus from a specific goal or plan task
  useEffect(() => {
    if (!preselectedTarget) return;
    setSelectedGoalId(preselectedTarget.id || 'custom');
    setCustomTask(preselectedTarget.task);
    setSubject(preselectedTarget.subject || 'Programming');
    const mins = Math.min(90, Math.max(5, Number(preselectedTarget.minutes) || 25));
    setDurationMinutes(mins);
    setSecondsLeft(mins * 60);
    setRunning(false);
    setShowCheckin(false);
    setMarkGoalDone(Boolean(preselectedTarget.id));
    elapsedSecondsRef.current = 0;
    onClearPreselected();
  }, [preselectedTarget, onClearPreselected]);

  // Countdown tick
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => {
      elapsedSecondsRef.current += 1;
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setRunning(false);
          setShowCheckin(true);
          playGentleChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running]);

  const handleGoalSelect = (val) => {
    setSelectedGoalId(val);
    if (val === 'custom') {
      setMarkGoalDone(false);
      return;
    }
    const found = todayGoals.find((g) => g.id === val);
    if (found) {
      setCustomTask(found.task);
      setSubject(found.subject);
      setDurationMinutes(found.minutes);
      setSecondsLeft(found.minutes * 60);
      setRunning(false);
      setMarkGoalDone(!found.completed);
      elapsedSecondsRef.current = 0;
    }
  };

  const applyPreset = (mins) => {
    setRunning(false);
    setDurationMinutes(mins);
    setSecondsLeft(mins * 60);
    elapsedSecondsRef.current = 0;
  };

  const handleReset = () => {
    setRunning(false);
    setSecondsLeft(durationMinutes * 60);
    elapsedSecondsRef.current = 0;
  };

  const handleFinishEarly = () => {
    setRunning(false);
    setShowCheckin(true);
    setCheckinError('');
  };

  const handleCheckinSubmit = async (e) => {
    e.preventDefault();
    if (!customTask.trim() || submitting) return;
    setSubmitting(true);
    setCheckinError('');

    const elapsedMins = Math.round(elapsedSecondsRef.current / 60);
    const actualMinutes = elapsedMins >= 1 ? elapsedMins : durationMinutes;

    try {
      const res = await onSubmitCheckin({
        subject,
        taskTitle: customTask.trim(),
        goalId: selectedGoalId !== 'custom' ? selectedGoalId : null,
        plannedMinutes: durationMinutes,
        actualMinutes,
        feeling,
        note: note.trim(),
        markGoalDone: selectedGoalId !== 'custom' && markGoalDone,
      });
      setLastResult(res.session);
      setShowCheckin(false);
      setNote('');
      setSecondsLeft(durationMinutes * 60);
      elapsedSecondsRef.current = 0;
    } catch (err) {
      setCheckinError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const totalSeconds = Math.max(1, durationMinutes * 60);
  const progressRatio = Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds));
  const ringRadius = 92;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference * (1 - progressRatio);

  return (
    <div className="workspace-stack">
      <section className="page-intro">
        <div>
          <h1 className="page-title">Focus timer &amp; AI check-in</h1>
          <p className="page-subtitle">
            Complete a study block, reflect on how it went, and let your coach fine-tune tomorrow&apos;s plan.
          </p>
        </div>
      </section>

      <div className="focus-layout">
        {/* Left: Pomodoro Station */}
        <section className="card timer-card">
          <div className="timer-config">
            <label htmlFor="focus-goal-select">
              Studying right now
              <select
                id="focus-goal-select"
                value={selectedGoalId}
                onChange={(e) => handleGoalSelect(e.target.value)}
              >
                {todayGoals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.task} ({g.minutes} min)
                  </option>
                ))}
                <option value="custom">Custom focus block</option>
              </select>
            </label>

            {selectedGoalId === 'custom' && (
              <label htmlFor="focus-custom-task">
                Focus task title
                <input
                  id="focus-custom-task"
                  value={customTask}
                  onChange={(e) => setCustomTask(e.target.value)}
                  placeholder="What are you working on?"
                  maxLength={140}
                />
              </label>
            )}
          </div>

          <div className="preset-row" role="group" aria-label="Timer duration presets">
            {PRESETS.map((p) => (
              <button
                key={p.minutes}
                type="button"
                className={durationMinutes === p.minutes ? 'seg-btn active' : 'seg-btn'}
                onClick={() => applyPreset(p.minutes)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="clock-stage" data-testid="focus-timer-clock">
            <svg className="clock-ring" viewBox="0 0 220 220" aria-hidden="true">
              <circle className="ring-track" cx="110" cy="110" r={ringRadius} />
              <circle
                className="ring-progress"
                cx="110"
                cy="110"
                r={ringRadius}
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <div className="clock-readout">
              <span className="clock-time">{formatClock(secondsLeft)}</span>
              <span className="clock-status">
                {running ? 'In focus' : secondsLeft === 0 ? 'Session complete' : 'Ready'}
              </span>
            </div>
          </div>

          <p className="clock-task-label">{customTask}</p>

          <div className="timer-controls">
            <button
              type="button"
              className="btn-primary btn-inline"
              onClick={() => setRunning((r) => !r)}
            >
              {running ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
              <span>{running ? 'Pause' : secondsLeft < totalSeconds ? 'Resume' : 'Start focus'}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleFinishEarly}
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>Finish &amp; check in</span>
            </button>
            <button
              type="button"
              className="btn-ghost btn-icon"
              onClick={handleReset}
              aria-label="Reset timer"
            >
              <RotateCcw size={15} aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Right: Post-Session AI Check-In & Tomorrow's Adjustment */}
        <section className="card checkin-card">
          {showCheckin ? (
            <div>
              <span className="eyebrow">Post-session AI check-in</span>
              <h2>How did that session go?</h2>
              <p className="section-sub">
                Tell the coach honestly — your feedback directly reshapes tomorrow&apos;s study plan.
              </p>

              <form onSubmit={handleCheckinSubmit} className="checkin-form">
                <div className="feeling-grid" role="radiogroup" aria-label="Session difficulty">
                  {FEELINGS.map((f) => (
                    <button
                      key={f.value}
                      type="button"
                      role="radio"
                      aria-checked={feeling === f.value}
                      className={feeling === f.value ? 'feeling-option active' : 'feeling-option'}
                      onClick={() => setFeeling(f.value)}
                    >
                      <span className="feeling-label">{f.label}</span>
                      <span className="feeling-detail">{f.detail}</span>
                    </button>
                  ))}
                </div>

                <label htmlFor="checkin-note">
                  What clicked or tripped you up? (optional)
                  <textarea
                    id="checkin-note"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Got stuck tracing stale state inside setInterval, need one more concrete drill."
                    maxLength={400}
                  />
                </label>

                {selectedGoalId !== 'custom' && (
                  <label className="checkbox-row" htmlFor="checkin-mark-done">
                    <input
                      id="checkin-mark-done"
                      type="checkbox"
                      checked={markGoalDone}
                      onChange={(e) => setMarkGoalDone(e.target.checked)}
                    />
                    <span>Also mark this study goal completed</span>
                  </label>
                )}

                {checkinError && (
                  <div className="error" role="alert">
                    {checkinError}
                  </div>
                )}

                <div className="form-actions">
                  <button type="submit" className="btn-primary btn-inline" disabled={submitting}>
                    {submitting ? 'Coach is adjusting tomorrow…' : 'Submit check-in & adjust tomorrow'}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-inline"
                    onClick={() => setShowCheckin(false)}
                    disabled={submitting}
                  >
                    Back to timer
                  </button>
                </div>
              </form>
            </div>
          ) : lastResult ? (
            <div className="checkin-result" role="status">
              <span className="eyebrow">Check-in logged · +{lastResult.bonusPoints} focus pts</span>
              <h2>Coach response</h2>
              <p className="coach-reply-text">{lastResult.coachReply}</p>

              {lastResult.tomorrowAdjustment && (
                <div className="tomorrow-diff">
                  <div className="tomorrow-diff-head">
                    <strong>Tomorrow&apos;s plan updated</strong>
                    <span className="meta-inline">
                      {lastResult.tomorrowAdjustment.previousMinutes} min →{' '}
                      {lastResult.tomorrowAdjustment.newMinutes} min
                    </span>
                  </div>
                  <p className="diff-title">{lastResult.tomorrowAdjustment.newTitle}</p>
                  <p className="diff-rationale">{lastResult.tomorrowAdjustment.rationale}</p>
                  <ul className="changes-list">
                    {lastResult.tomorrowAdjustment.newTasks.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onNavigate('coach')}
                  >
                    View updated schedule in AI Coach
                  </button>
                </div>
              )}

              <button
                type="button"
                className="btn-ghost btn-inline"
                onClick={() => setLastResult(null)}
              >
                Start another session
              </button>
            </div>
          ) : (
            <div>
              <span className="eyebrow">Recent focus check-ins</span>
              <h2>Session journal</h2>
              <p className="section-sub">
                Finish a focus block (or click &ldquo;Finish &amp; check in&rdquo;) to get coach feedback and tune tomorrow&apos;s schedule.
              </p>

              {focusSessions.length === 0 ? (
                <p className="muted-sm">No focus check-ins recorded yet.</p>
              ) : (
                <ul className="session-list">
                  {focusSessions.slice(0, 5).map((s) => (
                    <li key={s.id} className="session-row">
                      <div className="session-top">
                        <span className="session-task">{s.taskTitle}</span>
                        <span className="pts">+{s.bonusPoints} pts</span>
                      </div>
                      <p className="meta-inline">
                        {s.date} · {s.actualMinutes} min · Felt {s.feeling}
                      </p>
                      <p className="session-reply">{s.coachReply}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
